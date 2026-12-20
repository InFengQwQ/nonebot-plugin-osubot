import assert from "node:assert/strict";
import {test} from "node:test";
import {parseChart} from "./chart.mjs";
import {sample} from "./fixtures/catch-jpeg.mjs";
import {buildCatchScene,catchBarLines,renderCatchJpeg} from "./catch-jpeg.mjs";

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
test("Catch derives curved slider shape and takes BPM and velocity at its head",()=>{
 const chart=sample.replace("[HitObjects]","2000,400,4,2,0,50,1,0\n2000,-50,4,2,0,50,0,0\n2200,700,4,2,0,50,1,0\n[HitObjects]");
 const parsed=parseChart(chart);
 const slider=parsed.hitObjects.find(note=>note.slider);
 assert.equal(slider.endTime,2600);
 const scene=buildCatchScene(parsed);
 assert.deepEqual(scene.items.filter(note=>note.kind==="droplet"),[{time:2400,x:300,kind:"droplet"}]);
 const curvedChart=chart.replace("L|400:192","B|140:64|145:192");
 const curved=buildCatchScene(parseChart(curvedChart)).items.find(note=>note.kind==="droplet");
 assert.notEqual(curved.x,300);
 assert.equal(curved.time,2400);
});
test("Catch DT/HT change labels without changing object geometry",()=>{
 const scene=buildCatchScene(parseChart(sample));
 assert.deepEqual(catchBarLines(scene,1).map(x=>x.label),["2.0","4.0"]);
 assert.deepEqual(catchBarLines(scene,1.5).map(x=>x.label),["1.3","2.7"]);
 assert.deepEqual(catchBarLines(scene,0.75).map(x=>x.label),["2.7","5.3"]);
 for(const [mod,speedRate] of [["DT",1.5],["HT",0.75]]){
  assert.equal(renderCatchJpeg({chart:sample,options:{modCodes:[mod],speedRate}}).mime,"image/jpeg");
 }
});
test("Catch explicitly rejects unsupported mods, tick suppression, and contradictory speeds",()=>{
 for(const options of [{speedRate:1,modCodes:["HR"]},{speedRate:1,modCodes:["DT"]},
    {speedRate:1.125,modCodes:["DT","HT"]}]){
  assert.throws(()=>renderCatchJpeg({chart:sample,options}),{code:"UNSUPPORTED_CHART"});
 }
 const suppressed=sample.replace("[HitObjects]","2000,NaN,4,2,0,50,0,0\n[HitObjects]");
 assert.throws(()=>renderCatchJpeg({chart:suppressed}),{code:"UNSUPPORTED_CHART"});
});
test("Catch emits deterministic JPEG, not PNG in disguise",()=>{
 const out=renderCatchJpeg({chart:sample});
 assert.equal(out.mime,"image/jpeg");
 assert.deepEqual([...out.body.slice(0,2)],[0xff,0xd8]);
 assert.deepEqual([...out.body.slice(-2)],[0xff,0xd9]);
 assert.deepEqual(out.body,renderCatchJpeg({chart:sample}).body);
});

test("Kiai only shades the background and does not change Catch objects",()=>{
 const chart=sample.replace("[HitObjects]","1200,-100,4,2,0,50,0,1\n2700,-100,4,2,0,50,0,0\n[HitObjects]");
 const plain=buildCatchScene(parseChart(sample));
 const shaded=buildCatchScene(parseChart(chart));
 assert.deepEqual(shaded.kiai,[[1200,2700]]);
 assert.deepEqual(shaded.items,plain.items);
 assert.notDeepEqual(renderCatchJpeg({chart}).body,renderCatchJpeg({chart:sample}).body);
 const open=chart.replace("2700,-100,4,2,0,50,0,0\n","");
 const ending=buildCatchScene(parseChart(open));
 assert.deepEqual(ending.kiai,[[1200,ending.last]]);
});
