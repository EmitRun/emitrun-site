import { test } from "node:test";
import assert from "node:assert";
import { readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
test("browser scripts parse", () => {
  for (const f of readdirSync(".").filter((n) => n.endsWith(".js"))) {
    assert.doesNotThrow(() => execFileSync(process.execPath, ["--check", f], { stdio: "pipe" }), f);
  }
});
