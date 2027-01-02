// The committed test card is original EmitRun geometry with numbered pegs and circular holes.
// Rebuild with Blender when the card design changes, then convert the STL to 3MF.
// node scripts/build-fit-coupon.mjs
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const stl = join(root, "fit-coupon/emitrun-fit-coupon-v1.stl");
const three = join(root, "fit-coupon/emitrun-fit-coupon-v1.3mf");
if (!existsSync(stl) || !existsSync(three)) {
  console.error("Missing committed test card files.");
  process.exit(1);
}
console.log("EmitRun test card files are present.");
