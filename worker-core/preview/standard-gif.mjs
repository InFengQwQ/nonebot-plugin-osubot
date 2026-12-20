import { parseChart } from "./chart.mjs";
import { Raster } from "./png.mjs";
import { encodeGif } from "./gif.mjs";
import { sliderGeometry, sliderPosition } from "./slider-path.mjs";

const WIDTH = 320, HEIGHT = 240, FRAME_MS = 50, CLIP_MS = 10000;
const PALETTE = ["#0c1020","#293044","#98a8bd","#f3f6ff","#87ccff","#ff99c0","#ffc367","#d3b9ff"];
const RGB = PALETTE.flatMap(color => [1,3,5].map(i => parseInt(color.slice(i, i + 2), 16)));
const TAU = Math.PI*2;
const unsupportedChart = () => Object.assign(new Error("Not an osu! Standard chart."), { code:"UNSUPPORTED_CHART" });
const limit = () => Object.assign(new Error("Animated preview exceeds render limits."), { code:"CHART_LIMIT" });

export function standardFrames(chart) {
  const earliest=Math.max(0,chart.hitObjects[0].time-1000);
  const last=chart.hitObjects.at(-1).endTime;
  const declared=chart.previewTime>0?chart.previewTime:-1;
  const start=declared+CLIP_MS<=last?declared:earliest;
  const finish=Math.min(start+CLIP_MS,last);
  const count=Math.min(201,Math.max(1,Math.ceil((finish-start)/FRAME_MS)+1));
  return Array.from({length:count},(_,i)=>Math.min(last,Math.max(earliest,start+i*FRAME_MS)));
}

function ring(raster, x,y,r,width,color) {
  const steps=Math.max(10,Math.min(48,Math.ceil(r*1.3)));
  let ax=x+r,ay=y;
  for(let i=1;i<=steps;i++){
    const angle=TAU*i/steps,bx=x+r*Math.cos(angle),by=y+r*Math.sin(angle);
    raster.line(ax,ay,bx,by,color,width);ax=bx;ay=by;
  }
}

export function renderStandardGif({chart:text}) {
  if (typeof text!=="string" || text.length>128*1024) throw limit();
  const chart=parseChart(text);
  if(chart.mode!==0 || chart.hitObjects.some(n=>n.kind==="hold")) throw unsupportedChart();
  const times=standardFrames(chart);
  const ar=Math.min(10,chart.approachRate), appearance=ar<=5?1800-120*ar:1200-150*(ar-5);
  const radius=Math.max(3,(54.4-4.48*Math.min(10,chart.circleSize))/2);
  const x=v=>32+v/2,y=v=>24+v/2;
  const lower=times[0]-100, upper=times.at(-1)+appearance;
  const visible=chart.hitObjects.filter(n=>n.endTime>=lower && n.time<=upper);
  if(visible.length>280)throw limit();
  let allPoints=0;
  const objects=visible.map((note,i)=>{
    const shape=note.slider?sliderGeometry(note):null;
    allPoints+=shape?.path.length??0;
    if(allPoints>1800)throw limit();
    return {note,shape,color:4+i%4};
  });
  function* frames(){
    for(const time of times) {
      const frame=new Raster(WIDTH,HEIGHT,PALETTE);
      frame.rect(31,23,258,194,1);
      frame.rect(32,24,256,192,0);
      for(let i=objects.length-1;i>=0;i--){
        const {note,shape,color}=objects[i];
        if(time<note.time-appearance || time>note.endTime+100)continue;
        if(note.kind==="spinner"){
          ring(frame,160,120,55,4,color);
          if(time>=note.time)ring(frame,160,120,5+42*Math.min(1,(time-note.time)/Math.max(1,note.endTime-note.time)),2,3);
          continue;
        }
        if(shape){
          const path=shape.path;
          for(let j=1;j<path.length;j++)frame.line(x(path[j-1].x),y(path[j-1].y),x(path[j].x),y(path[j].y),2,Math.max(2,Math.floor(radius)));
          if(time>=note.time){
            const ball=sliderPosition(note,shape,time);
            frame.circle(x(ball.x),y(ball.y),radius*0.62,3);
            continue;
          }
        }
        frame.circle(x(note.x),y(note.y),radius,3);
        frame.circle(x(note.x),y(note.y),Math.max(1,radius-2),color);
        if(time<note.time)ring(frame,x(note.x),y(note.y),radius*(1+1.6*(note.time-time)/appearance),1,color);
      }
      yield frame.copyIndices();
    }
  }
  return {body:encodeGif(WIDTH,HEIGHT,RGB,frames(),FRAME_MS/10),mime:"image/gif"};
}
