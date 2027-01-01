import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { onRequest as intake } from "../functions/api/intake.js";
import { requestNeeds, makerCanMake, PRINTERS } from "../functions/_shared/printers.js";
import { priceEstimate } from "../functions/_shared/estimate.js";
import { sqliteDb } from "./sqlite-helper.mjs";
function cube(x=40,y=30,z=20) {
 const v=[[0,0,0],[x,0,0],[x,y,0],[0,y,0],[0,0,z],[x,0,z],[x,y,z],[0,y,z]];
 const f=[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
 return f.map(t=>t.map(i=>v[i]));
}
function binary(tris) {
 const b=new ArrayBuffer(84+tris.length*50), d=new DataView(b);
 new Uint8Array(b).set(new TextEncoder().encode("solid binary header"));
 d.setUint32(80,tris.length,true);
 tris.forEach((t,i)=>t.forEach((p,j)=>p.forEach((c,k)=>d.setFloat32(84+i*50+12+j*12+k*4,c,true))));
 return new Uint8Array(b);
}
function ascii(tris) {
 return new TextEncoder().encode("solid test\n"+tris.map(t=>"facet normal 0 0 0\nouter loop\n"+t.map(p=>"vertex "+p.join(" ")+"\n").join("")+"endloop\nendfacet\n").join("")+"endsolid test\n");
}

function checker() {
  const calls = [];
  const window = {};
  vm.runInNewContext(readFileSync(new URL("../intake-file-check.js", import.meta.url), "utf8"), {
    window, TextDecoder, DataView, Uint8Array, ArrayBuffer, Map, Number, Math, Promise,
    fetch: async (...args) => { calls.push(args); throw new Error("Inspection must not use the network"); }
  });
  return { api: window.EmitRunIntakeFileCheck, calls };
}
const file=(name,bytes)=>new File([bytes],name);

test("browser check reads binary and ASCII STL locally and measures size, volume and PLA weight",async()=>{
  const {api,calls}=checker();
  const b=await api.inspect(file("box.stl",binary(cube())));
  const a=await api.inspect(file("box.stl",ascii(cube())));
  for(const r of [b,a]){
    assert.equal(r.checked,true);
    assert.deepEqual(Array.from(r.bounding_box_mm),[40,30,20]);
    assert.equal(r.watertight,true);
    assert.ok(Math.abs(r.mesh.volume_cm3-24)<1e-6);
    const shell=5200*0.8;
    assert.equal(r.mesh.grams,Math.round((shell+0.15*(24000-shell))/1000*1.24*100)/100);
  }
  assert.equal(calls.length,0);
  const g=b.mesh.grams;
  const expected=priceEstimate({meshGrams:g});
  assert.equal(api.meshPrice(g).low,expected.low);
  assert.equal(api.meshPrice(g).high,expected.high);
  assert.equal(priceEstimate({meshGrams:g,quantity:3}).grams,g*3);
  assert.ok(api.printerFit([40,30,20],PRINTERS).length>0);
  assert.equal(api.printerFit([2000,300,20],PRINTERS).length,0);

  const open=await api.inspect(file("open.stl",binary(cube().slice(1))));
  assert.equal(open.watertight,false);
  const broken=await api.inspect(file("broken.stl",binary(cube()).slice(0,140)));
  assert.ok(broken.broken || broken.blocking);
  assert.equal(api.measurements(broken),null);
});

test("submitted mesh measurements drive maker matching and the stored price estimate",async()=>{
  const {api}=checker();
  const r=await api.inspect(file("long.stl",binary(cube(300,100,20))));
  const mesh=JSON.parse(JSON.stringify(api.measurements(r)));
  const DB=sqliteDb({fileColumns:true});
  const send=(m)=>intake({request:new Request("https://emitrun.com/api/intake",{
    method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({role:"buyer",contact:"buyer@example.com",pilot_terms_accepted:true,
      data:{project:"Bracket 10 x 10 x 10 mm",region:"Area 1234",needed_within:"24h",quantity:2,mesh:m}})
  }),env:{DB}});
  const res=await send(mesh);
  const body=await res.json();
  assert.equal(res.status,201,JSON.stringify(body));
  const payload=DB.rows[0].payload;
  assert.deepEqual(payload.mesh.size_mm,[300,100,20]);
  const needs=requestNeeds(payload);
  assert.equal(needs.meshGrams,mesh.grams);
  assert.equal(makerCanMake({printers:["bambu-a1-mini"]},needs),false);
  assert.equal(makerCanMake({printers:["creality-k2-plus"]},needs),true);
  assert.equal(body.estimate.grams,mesh.grams*2);
  const bad=await send({...mesh,grams:-1});
  assert.equal(bad.status,400);
});
