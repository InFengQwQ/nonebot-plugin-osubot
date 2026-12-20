const curveError = () => Object.assign(new Error("Unsupported slider geometry."), {code:"UNSUPPORTED_CHART"});
const limit = () => Object.assign(new Error("Animated preview exceeds render limits."), {code:"CHART_LIMIT"});
const lerp = (a,b,t) => ({ x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t });
const dist = (a,b) => Math.hypot(b.x-a.x,b.y-a.y);
const same = (a,b) => a.x===b.x && a.y===b.y;
const TAU = Math.PI*2;
const phase = value => (value % TAU + TAU) % TAU;

function perfect([a,b,c]) {
  const ux=b.x-a.x, uy=b.y-a.y, vx=c.x-a.x, vy=c.y-a.y, twice=2*(ux*vy-uy*vx);
  if (Math.abs(twice)<1e-7) return [b,c];
  const ub=ux*ux+uy*uy, vb=vx*vx+vy*vy;
  const x=a.x+(ub*vy-vb*uy)/twice,y=a.y+(ux*vb-vx*ub)/twice;
  const start=Math.atan2(a.y-y,a.x-x), mid=Math.atan2(b.y-y,b.x-x), end=Math.atan2(c.y-y,c.x-x);
  const positive=phase(end-start);
  const sweep=phase(mid-start)<=positive ? positive : positive-TAU;
  const radius=Math.hypot(a.x-x,a.y-y);
  const n=Math.min(256,Math.max(2,Math.ceil(Math.abs(sweep)*radius/4)));
  return Array.from({length:n},(_,i) => {
    const theta=start+sweep*(i+1)/n;
    return i+1===n ? c : {x:x+Math.cos(theta)*radius, y:y+Math.sin(theta)*radius};
  });
}

function bezier(points,out,depth=0) {
  if (points.length === 2) { out.push(points[1]); return; }
  if (points.length > 12) throw curveError();
  let walk=0;
  for(let i=1;i<points.length;i++)walk+=dist(points[i-1],points[i]);
  const chord=dist(points[0],points.at(-1));
  if (depth===9 || walk-chord<=0.18) {
    out.push(points.at(-1));
    return;
  }
  const left=[points[0]],right=[points.at(-1)];
  let level=points;
  while(level.length>1) {
    level=level.slice(1).map((p,i)=>lerp(level[i],p,0.5));
    left.push(level[0]); right.push(level.at(-1));
  }
  bezier(left,out,depth+1);
  bezier(right.reverse(),out,depth+1);
}

function catmull(points,out) {
  for(let i=0;i+1<points.length;i++){
    const b=points[i],c=points[i+1],a=points[i-1]??b,d=points[i+2]??{x:2*c.x-b.x,y:2*c.y-b.y};
    const count=Math.min(32,Math.max(1,Math.ceil(dist(b,c)/4)));
    for(let k=1;k<=count;k++){
      const t=k/count,t2=t*t,t3=t2*t;
      const coordinateAt=p=>0.5*(2*b[p]+(-a[p]+c[p])*t+(2*a[p]-5*b[p]+4*c[p]-d[p])*t2+(-a[p]+3*b[p]-3*c[p]+d[p])*t3);
      out.push({x:coordinateAt("x"),y:coordinateAt("y")});
    }
  }
}

function appendPath(kind, points, out) {
  if (points.length<2) return;
  if (kind==="L") out.push(...points.slice(1));
  else if (kind==="P" && points.length===3) out.push(...perfect(points));
  else if (kind==="C") catmull(points,out);
  else if (kind==="B" || kind==="P") {
    let start=0;
    for(let i=1;i<points.length;i++){
      if(same(points[i-1],points[i])){
        if(i-start>=2)bezier(points.slice(start,i),out);
        start=i;
      }
    }
    if(points.length-start>=2)bezier(points.slice(start),out);
  }
  else throw curveError();
  if (out.length>1200) throw limit();
}

export function sliderGeometry(note) {
  const out = [{x:note.x,y:note.y}];
  const {curve, points, length}=note.slider;
  let kind=curve, segment=[out[0]];
  for(let i=0;i<points.length;i++) {
    const p=points[i];
    segment.push(p);
    if(i>0 && p.curve){
      appendPath(kind,segment,out);
      kind=p.curve;
      segment=[p];
    }
  }
  appendPath(kind,segment,out);
  const path=[out[0]], arc=[0]; let total=0;
  for(let i=1;i<out.length && total<length;i++){
    const span=dist(out[i-1],out[i]);
    if(span===0)continue;
    const take=Math.min(length-total,span);
    path.push(lerp(out[i-1],out[i],take/span));
    total+=take; arc.push(total);
  }
  if(total<length && path.length>1) {
    const a=path.at(-2),b=path.at(-1),d=dist(a,b);
    path.push(lerp(a,b,1+(length-total)/d)); arc.push(length);total=length;
  }
  return {path,arc,total};
}

export function sliderPosition(note, geometry, time) {
  const elapsed=note.endTime-note.time;
  if(elapsed<=0 || !geometry.total) return geometry.path[0];
  const step=Math.max(0,Math.min(note.slider.repeats,(time-note.time)/elapsed*note.slider.repeats));
  const span=Math.floor(step), percent=span%2 ? 1-step+span : step-span;
  const target=geometry.total*percent;
  let a=0,b=geometry.arc.length-1;
  while(b-a>1){const mid=(a+b)>>1;if(geometry.arc[mid]>=target)b=mid;else a=mid;}
  return lerp(geometry.path[a],geometry.path[b],(target-geometry.arc[a])/(geometry.arc[b]-geometry.arc[a]));
}

