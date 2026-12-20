import assert from "node:assert/strict";
import {test} from "node:test";
import {parseChart} from "./chart.mjs";
import {renderStandardGif,standardFrames} from "./standard-gif.mjs";
import {sliderGeometry,sliderPosition} from "./slider-path.mjs";

import { sample } from "./fixtures/standard-gif.mjs";
test("PreviewTime yields a 201-frame 50 ms preview; a preview too late falls back to one-second lead",()=>{
 const frames=standardFrames(parseChart(sample));
 assert.equal(frames.length,201);
 assert.deepEqual(frames.slice(0,3),[1000,1050,1100]);
 assert.equal(frames.at(-1),11000);
 assert.equal(standardFrames(parseChart(sample.replace("PreviewTime: 1000","PreviewTime: 5000")))[0],0);
 const short=parseChart(sample.replace("128,80,12000,1,0","128,80,5031,1,0"));
 assert.equal(standardFrames(short).at(-1),5031);
});
test("linear path with inherited timing reaches turnaround at 1750 then returns after 500ms",()=>{
 const notes=parseChart(sample).hitObjects;
 const a=notes[1],line=sliderGeometry(a);
 assert.equal(a.endTime,2000);
 for(const [time,x] of [[1500,100],[1625,150],[1750,200],[1875,150],[2000,100]]) {
  assert.deepEqual(sliderPosition(a,line,time),{x,y:100});
 }
 assert.equal(notes[3].endTime,5000);
});
test("Bezier curves are not straight and perfect arcs follow the intermediate waypoint",()=>{
 const notes=parseChart(sample).hitObjects;
 const curve=sliderGeometry(notes[2]);
 assert(curve.path.some(p=>p.y<90));
 const arc={x:50,y:100,slider:{curve:"P",points:[{x:100,y:50,curve:"P"},{x:150,y:100}],length:Math.PI*50}};
 assert(sliderGeometry(arc).path.some(p=>p.y<51));
});
test("emits an actual GIF89a canvas with one 5cs control block per frame",()=>{
 const {body,mime}=renderStandardGif({chart:sample});
 assert.equal(mime,"image/gif");
 assert.equal(new TextDecoder().decode(body.slice(0,6)),"GIF89a");
 const view=new DataView(body.buffer);
 assert.equal(view.getUint16(6,true),320);
 assert.equal(view.getUint16(8,true),240);
 let frames=0;
 for(let i=13+24;i<body.length;){
  const block=body[i++];
  if(block===0x3b)break;
  if(block===0x21){
   const label=body[i++];
   if(label===0xf9){assert.equal(view.getUint16(i+2,true),5);frames++;}
  }else{
   assert.equal(block,0x2c);i+=10;
  }
  while(body[i])i+=1+body[i];
  i++;
 }
 assert.equal(frames,201);
});
