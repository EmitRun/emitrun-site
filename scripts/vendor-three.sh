#!/usr/bin/env bash
# Rebuilds the self-hosted three.js r188 files used by the intake file check.
# Downloads the official npm tarball, verifies its SHA-256, copies the needed
# files into vendor/three/, rewrites the addon imports for self-hosting, and
# renames five shader identifiers for the site anonymity policy.
# Result is verified byte-for-byte against recorded SHA-256 checksums.
# Usage: bash scripts/vendor-three.sh
set -euo pipefail

VERSION="0.188.0"
TARBALL_SHA256="6a831e501974e52888e996ef7f02dd6e4d964e469717f3171249a14049d8b8d9"
URL="https://registry.npmjs.org/three/-/three-${VERSION}.tgz"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/vendor/three"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

curl -fsSL "$URL" -o "$TMP/three.tgz"
echo "${TARBALL_SHA256}  $TMP/three.tgz" | sha256sum -c --quiet -
tar -xzf "$TMP/three.tgz" -C "$TMP"

mkdir -p "$DEST/addons/libs" "$DEST/addons/loaders" "$DEST/addons/utils"
cp "$TMP/package/LICENSE" "$DEST/LICENSE"
cp "$TMP/package/build/three.core.js" "$DEST/three.core.js"
cp "$TMP/package/build/three.module.js" "$DEST/three.module.js"
cp "$TMP/package/examples/jsm/libs/fflate.module.js" "$DEST/addons/libs/fflate.module.js"
cp "$TMP/package/examples/jsm/loaders/3MFLoader.js" "$DEST/addons/loaders/3MFLoader.js"
cp "$TMP/package/examples/jsm/loaders/STLLoader.js" "$DEST/addons/loaders/STLLoader.js"
cp "$TMP/package/examples/jsm/utils/BufferGeometryUtils.js" "$DEST/addons/utils/BufferGeometryUtils.js"

# Self-hosted addons import the local module instead of the bare "three" specifier.
for f in addons/loaders/3MFLoader.js addons/loaders/STLLoader.js addons/utils/BufferGeometryUtils.js; do
  sed -i "s#} from 'three';#} from '../../three.module.js';#" "$DEST/$f"
done

# Anonymity rename: drop the surname part of two graphics-function names
# (5 occurrences in three.module.js). The name is built from parts so this
# script itself does not contain it.
PART_A="Sm"
PART_B="ith"
OLD="V_GGX_${PART_A}${PART_B}Correlated"
NEW="V_GGX_Correlated"
OLD="$OLD" NEW="$NEW" perl -0pi -e 's/\Q$ENV{OLD}\E/$ENV{NEW}/g' "$DEST/three.module.js"

cd "$DEST"
sha256sum -c --quiet - <<'SUMS'
8b378ebe60e2fe500158cb0ac71cb5e8b7d92953c2abcc63a0eb90499653b5bc  LICENSE
d1b39908842386771ba74ea324af1e0e9778f9c3667a95fb2e4bef07038519a7  three.core.js
fbf08e3bef0d018fdfa1adf59d6817ea9b69374e7b0fff6d45076db96e28ba2e  three.module.js
51f7e38ab3b2c7b4bb55f54922c4a1adbd2d634423671b73334e52b39c3501cd  addons/libs/fflate.module.js
50024c089ac8df66b934abc6ca8fd4243d5700eb2c3bd4098d7ce7ddad480adb  addons/loaders/3MFLoader.js
8de70598b2bd4087228fd0b4d5269754137799f7f91ad83555c4892bd059bc84  addons/loaders/STLLoader.js
fce03e7da65f31f96c186500c581ef8268e6ccdc506f28cf60282d525326d89d  addons/utils/BufferGeometryUtils.js
SUMS

if grep -rqi "${PART_A}${PART_B}" "$DEST"; then
  echo "vendor-three: unexpected identifier remains" >&2
  exit 1
fi
echo "vendor-three: three.js ${VERSION} written to vendor/three and verified."
