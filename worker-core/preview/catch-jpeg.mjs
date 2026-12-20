import { parseChart } from "./chart.mjs";
import { Raster } from "./png.mjs";
import { sliderGeometry, sliderPosition } from "./slider-path.mjs";
import { encodeJpeg } from "./vendor/jpeg-encoder.mjs";

const PALETTE = ["#101018", "#323345", "#dce3ff", "#ff80a8", "#79c8ff", "#ffe476", "#252032"];
const RGB = PALETTE.map(hex => [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)));
const COLUMN_TIME = 12000, COLUMN_WIDTH = 148;
const IMAGE_HEIGHT = 900, GUTTER = 20, PLOT_WIDTH = 108;
const MAX_COLUMNS = 6, MAX_ITEMS = 3500;
const scopeError = () => Object.assign(new Error("Unsupported Catch chart or modifiers."), {code:"UNSUPPORTED_CHART"});
const limitError = () => Object.assign(new Error("Catch preview exceeds render limits."), {code:"CHART_LIMIT"});

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

// The seed and stream are needed for visual compatibility, not security.
function legacyRandom() {
  let x=1337,y=842502087,z=3579807591,w=273326509;
  return () => {
    const shift=x^(x<<11);
    x=y; y=z; z=w;
    w=w^(w>>>19)^shift^(shift>>>8);
    return (w&0x7fffffff)/2147483648;
  };
}

function bananaTimes(note) {
  const start=Math.trunc(note.time), end=Math.trunc(note.endTime);
  let spacing=Math.fround(note.endTime-note.time);
  if(spacing<=0)return [];
  while(spacing>100)spacing/=2;
  if(!Number.isFinite(spacing) || spacing<1)throw scopeError();
  const times=[];
  for(let time=start;time<=end;time=Math.fround(time+spacing)){
    if(times.length===MAX_ITEMS)throw limitError();
    times.push(time);
  }
  return times;
}

function sliderEvents(note, beatLength, tickRate) {
  const duration=note.endTime-note.time, spanCount=note.slider.repeats;
  if(duration<=0 || note.slider.length<=0)throw scopeError();
  const geometry=sliderGeometry(note);
  if(geometry.path.length<2)throw scopeError();
  const spanDuration=duration/spanCount, tickInterval=beatLength/tickRate;
  const events=[{time:note.time, kind:"fruit"}];
  let work=1;
  for(let span=0;span<spanCount;span++){
    const start=note.time+span*spanDuration;
    const ticks=[];
    for(let dt=tickInterval;dt<spanDuration-10;dt+=tickInterval){
      if(++work>MAX_ITEMS)throw limitError();
      const offset=span%2===0 ? dt : spanDuration-dt;
      ticks.push({time:start+offset,kind:"droplet"});
    }
    if(span%2)ticks.reverse();
    events.push(...ticks);
    if(span<spanCount-1)events.push({time:start+spanDuration,kind:"fruit"});
  }
  events.push({time:Math.max(note.time+duration/2,note.endTime-36),kind:null});
  events.push({time:note.endTime,kind:"fruit"});

  const position = time => sliderPosition(note,geometry,time).x;
  const items=[];
  let previousTime=note.time;
  for(const event of events){
    const gap=Math.trunc(event.time)-Math.trunc(previousTime);
    if(gap>80){
      let spacing=gap;
      while(spacing>100)spacing/=2;
      for(let offset=spacing;offset<gap;offset+=spacing){
        if(items.length>=MAX_ITEMS)throw limitError();
        const time=previousTime+offset;
        items.push({time,x:position(time),kind:"tiny"});
      }
    }
    if(event.kind)items.push({time:event.time,x:position(event.time),kind:event.kind});
    previousTime=event.time;
  }
  return items;
}

export function buildCatchScene(chart) {
  const tempos=chart.timingPoints.filter(point=>!point.inherited);
  if(chart.mode!==2 || chart.formatVersion<8 || !tempos.length || tempos[0].time>chart.hitObjects[0].time ||
      chart.timingPoints.some(point=>point.inherited && !point.generateTicks) ||
      !Number.isFinite(chart.sliderTickRate) || chart.sliderTickRate<0.25 || chart.sliderTickRate>4 ||
      chart.hitObjects.some(note=>note.kind==="hold"))throw scopeError();
  const random=legacyRandom();
  const items=[];
  let tempoIndex=0;
  for(const note of chart.hitObjects){
    while(tempoIndex+1<tempos.length && tempos[tempoIndex+1].time<=note.time)tempoIndex++;
    if(note.kind==="spinner"){
      for(const time of bananaTimes(note)){
        const x=Math.fround(512*random());
        for(let skip=0;skip<3;skip++)random();
        items.push({time,x,kind:"banana"});
      }
    } else if(note.slider) {
      for(const item of sliderEvents(note,tempos[tempoIndex].beatLength,chart.sliderTickRate)){
        if(item.kind==="tiny")item.x+=Math.trunc(-20+40*random());
        if(item.kind==="droplet")random();
        item.x=clamp(item.x,0,512);
        items.push(item);
      }
    } else {
      items.push({time:note.time,x:clamp(note.x,0,512),kind:"fruit"});
    }
    if(items.length>MAX_ITEMS)throw limitError();
  }
  if(!items.length)throw scopeError();
  const first=chart.hitObjects[0].time, last=chart.duration;
  return {items, tempos, first, last, kiai:kiaiSpans(chart.timingPoints, first, last)};
}

function kiaiSpans(points, first, last) {
  const spans=[];
  let start=null;
  for (const {time, effects} of points) {
    if (time>last) break;
    if (effects&1) {
      start ??= Math.max(first,time);
    } else if (start!==null) {
      if (time>start) spans.push([start,time]);
      start=null;
    }
  }
  if (start!==null && last>start) spans.push([start,last]);
  return spans;
}

export function catchBarLines(scene, speedRate) {
  const bars=[];
  for(let i=0;i<scene.tempos.length;i++){
    const timing=scene.tempos[i], step=timing.beatLength*timing.meter;
    const last=Math.min(scene.last+1,scene.tempos[i+1]?.time??Infinity);
    const first=timing.time+Math.max(0,Math.ceil((scene.first-timing.time)/step))*step;
    if(step<=0 || (last-first)/step>600)throw limitError();
    for(let time=first;time<last && time<=scene.last;time+=step){
      if(bars.length>=600)throw limitError();
      bars.push({time, label:(time/speedRate/1000).toFixed(1)});
    }
  }
  return bars;
}

function normalizedSpeed(options) {
  if(!options)return 1;
  const {modCodes=[],speedRate,odFlag,cvtFlag}=options;
  if(odFlag!=null || cvtFlag!=null || modCodes.length>1)throw scopeError();
  const allowed=modCodes[0]==="DT"?1.5:modCodes[0]==="HT"?0.75:modCodes.length===0?1:null;
  if(allowed===null || speedRate!==allowed)throw scopeError();
  return allowed;
}

function drawCatch(scene, speedRate) {
  const columns=1+Math.floor((scene.last-scene.first)/COLUMN_TIME);
  if(columns>MAX_COLUMNS)throw limitError();
  const image=new Raster(columns*COLUMN_WIDTH+GUTTER,IMAGE_HEIGHT,PALETTE);
  const bottom=IMAGE_HEIGHT-GUTTER;
  const yAt = offset => bottom-offset*(IMAGE_HEIGHT-2*GUTTER)/COLUMN_TIME;
  const rowAt = time => {
    const elapsed=time-scene.first;
    const column=Math.floor(elapsed/COLUMN_TIME);
    const y=yAt(elapsed-column*COLUMN_TIME);
    return { x:GUTTER+column*COLUMN_WIDTH,y};
  };
  for(let column=0;column<columns;column++){
    const x=GUTTER+column*COLUMN_WIDTH;
    const begin=scene.first+column*COLUMN_TIME, end=begin+COLUMN_TIME;
    for (const [start, finish] of scene.kiai) {
      if (finish<=begin) continue;
      if (start>=end) break;
      const y=yAt(Math.min(finish,end)-begin);
      const top=yAt(Math.max(start,begin)-begin);
      image.rect(x,y,PLOT_WIDTH,top-y,6);
    }
    image.line(x,GUTTER,x,bottom,1);
    image.line(x+PLOT_WIDTH,GUTTER,x+PLOT_WIDTH,bottom,1);
  }
  for(const {time,label} of catchBarLines(scene,speedRate)){
    const {x,y}=rowAt(time);
    image.line(x,y,x+PLOT_WIDTH,y,1);
    image.text(x+PLOT_WIDTH+3,y-4,label,2);
  }
  const style={fruit:[5,3],droplet:[3,4],tiny:[1,4],banana:[4,5]};
  for(const item of scene.items){
    const {x,y}=rowAt(item.time),[radius,color]=style[item.kind];
    image.circle(x+item.x*PLOT_WIDTH/512,y,radius,color);
  }
  return image;
}

function toRgba(image) {
  const indices=image.copyIndices(), rgba=new Uint8Array(indices.length*4);
  for(let i=0;i<indices.length;i++){
    const [r,g,b]=RGB[indices[i]], offset=4*i;
    rgba[offset]=r; rgba[offset+1]=g; rgba[offset+2]=b; rgba[offset+3]=255;
  }
  return {width:image.width,height:image.height,data:rgba};
}

export function renderCatchJpeg({chart:text, options}) {
  const image=drawCatch(buildCatchScene(parseChart(text)),normalizedSpeed(options));
  return {body:encodeJpeg(toRgba(image),60).data,mime:"image/jpeg"};
}
