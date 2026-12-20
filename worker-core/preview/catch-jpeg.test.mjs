import assert from "node:assert/strict";
import {test} from "node:test";
import {parseChart} from "./chart.mjs";
import {sample} from "./fixtures/catch-jpeg.mjs";
import {buildCatchScene,renderCatchJpeg} from "./catch-jpeg.mjs";

test("Catch expands spinner, fruit, slider droplets, and reproducibly seeded tiny droplets",()=>{
 const scene=buildCatchScene(parseChart(sample));
 const bananas=scene.items.filter(item=>item.kind==="banana");
 assert.deepEqual(bananas.map(note=>note.time),[1000,1100,1200,1300,1400]);
 assert.deepEqual(bananas.slice(0,3).map(note=>note.x),[65.55122375488281,482.8815612792969,164.77008056640625]);
 const droplets=scene.items.filter(item=>item.kind==="droplet");
 assert.deepEqual(droplets.map(({time,x})=>[time,x]),[[2500,200],[3000,300]]);
 assert(scene.items.some(item=>item.kind==="tiny" && item.time===2062.5));
 assert(scene.items.some(item=>item.kind==="fruit" && item.time===3500 && item.x===400));
 assert.deepEqual(scene,buildCatchScene(parseChart(sample)));
});
test("Catch rejects unsupported timing, curved slider, and modifiers",()=>{
 const opts={speedRate:1,modCodes:["HR"]};
 for(const chart of [sample.replace("L|400:192","B|400:192"),sample.replace("[HitObjects]","500,450,4,2,0,50,1,0\n[HitObjects]")]){
  assert.throws(()=>renderCatchJpeg({chart}),{code:"UNSUPPORTED_CHART"});
 }
 assert.throws(()=>renderCatchJpeg({chart:sample,options:opts}),{code:"UNSUPPORTED_CHART"});
});
test("Catch emits deterministic JPEG, not PNG in disguise",()=>{
 const out=renderCatchJpeg({chart:sample});
 assert.equal(out.mime,"image/jpeg");
 assert.deepEqual([...out.body.slice(0,2)],[0xff,0xd8]);
 assert.deepEqual([...out.body.slice(-2)],[0xff,0xd9]);
 assert.deepEqual(out.body,renderCatchJpeg({chart:sample}).body);
});
