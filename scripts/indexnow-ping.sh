#!/usr/bin/env bash
# Notify IndexNow of the public EmitRun pages after a production deployment.
set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"

dry_run=false
if (($# == 1)) && [[ "$1" == "--dry-run" ]]; then
  dry_run=true
elif (($# != 0)); then
  echo "Usage: $0 [--dry-run]" >&2
  exit 2
fi

shopt -s nullglob
key=""
for file in "$root"/*.txt; do
  name="${file##*/}"
  if [[ "$name" =~ ^[0-9a-f]{32}\.txt$ ]]; then
    if [[ -n "$key" ]]; then
      echo "More than one IndexNow key file found." >&2
      exit 1
    fi
    key="${name%.txt}"
    if [[ "$(<"$file")" != "$key" ]]; then
      echo "IndexNow key file does not contain its key." >&2
      exit 1
    fi
  fi
done
if [[ -z "$key" ]]; then
  echo "IndexNow key file not found." >&2
  exit 1
fi

payload="$(INDEXNOW_KEY="$key" node - "$root/sitemap.xml" <<'NODE'
const { readFileSync } = require("node:fs");
const xml = readFileSync(process.argv[2], "utf8");
const urlList = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)]
  .map(match => match[1].replaceAll("&amp;", "&"));
if (!urlList.length || urlList.length > 10000) throw new Error("Invalid sitemap URL count");
for (const item of urlList) {
  const u = new URL(item);
  if (u.protocol !== "https:" || u.host !== "emitrun.com" || u.username || u.password) {
    throw new Error("Unexpected sitemap URL: " + item);
  }
}
const key = process.env.INDEXNOW_KEY;
process.stdout.write(JSON.stringify({
  host: "emitrun.com",
  key,
  keyLocation: "https://emitrun.com/" + key + ".txt",
  urlList
}));
NODE
)"

if $dry_run; then
  printf '%s' "$payload" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.stringify(JSON.parse(s),null,2)));'
  exit 0
fi

# Do not submit until the public verification file is actually live.
verified=false
for attempt in 1 2 3 4 5; do
  if live="$(curl --fail --silent --show-error --max-time 15 "https://emitrun.com/${key}.txt")" && [[ "$live" == "$key" ]]; then
    verified=true
    break
  fi
  if ((attempt < 5)); then sleep 5; fi
done
if ! $verified; then
  echo "The live IndexNow key file is missing or incorrect; nothing was submitted." >&2
  exit 1
fi

status="$(curl --silent --show-error --max-time 30 \
  --request POST "https://api.indexnow.org/indexnow" \
  --header 'Content-Type: application/json; charset=utf-8' \
  --data-binary "$payload" \
  --output /dev/null --write-out '%{http_code}')"

case "$status" in
  200|202) echo "IndexNow accepted the sitemap URLs (HTTP $status)." ;;
  *) echo "IndexNow submission failed (HTTP $status)." >&2; exit 1 ;;
esac
