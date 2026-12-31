import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PRINTERS } from "../functions/_shared/printers.js";
import { buildVergeProfiles } from "../scripts/build-verge-profiles.mjs";

const read=(p)=>JSON.parse(readFileSync(new URL("../data/machine-profiles/verge/"+p,import.meta.url),"utf8"));
test("verge profiles cover every printer and preserve verification status",()=>{
  const generated=buildVergeProfiles();
  assert.equal(generated.length,PRINTERS.length);
  assert.equal(read("index.json").count,PRINTERS.length);
  for(let i=0;i<PRINTERS.length;i++){
    const p=PRINTERS[i], saved=read(p.id+".json");
    assert.deepEqual(saved,generated[i]);
    if(p.build){
      assert.deepEqual(saved.bed_size,p.build.slice(0,2));
      assert.equal(saved.printable_height,p.build[2]);
    }
    assert.equal(saved.emitrun.build_dimensions_verified,Boolean(p.build&&p.verified));
    assert.equal(saved.emitrun.verge_supported,p.kind==="fdm"&&Boolean(p.build));
    assert.equal(saved.emitrun.ready_for_green_light,false);
  }
});
