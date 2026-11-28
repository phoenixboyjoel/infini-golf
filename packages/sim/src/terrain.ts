import type {HoleSnapshot,PlacedPart,SurfaceKind,Vec2} from '@infini-golf/shared';

/** Deterministic polynomial trig, shared by physics and presentation. */
export function deterministicSin(radians:number):number{const pi=3.141592653589793;let x=((radians+pi)%(2*pi)+2*pi)%(2*pi)-pi;if(x>pi/2)x=pi-x;if(x< -pi/2)x=-pi-x;const q=x*x;return x*(1+q*(-1/6+q*(1/120+q*(-1/5040+q*(1/362880+q*(-1/39916800+q/6227020800))))));}
export function direction(degrees:number):Vec2{const a=degrees*3.141592653589793/180;return {x:deterministicSin(a+3.141592653589793/2),y:deterministicSin(a)};}
export type Floor={kind:SurfaceKind;elevation:number;slopeX:number;slopeY:number;rampId?:string};
type Terrain={cells:Map<string,HoleSnapshot['surfaces'][number]>;ramps:PlacedPart[]};
const terrainCache=new WeakMap<HoleSnapshot,Terrain>();
function terrain(hole:HoleSnapshot){let t=terrainCache.get(hole);if(!t){t={cells:new Map(hole.surfaces.map(s=>[`${s.x},${s.y}`,s])),ramps:hole.objects.filter(p=>p.partId==='ramp').sort((a,b)=>a.id<b.id?-1:1)};terrainCache.set(hole,t);}return t;}
/** Ball-bottom height. Ramp local +X climbs from base to base+rise. */
export function floorAt(hole:HoleSnapshot,x:number,y:number):Floor|undefined{
 const t=terrain(hole),cell=t.cells.get(`${Math.floor(x)},${Math.floor(y)}`);let floor:Floor|undefined=cell?{kind:cell.kind,elevation:cell.elevation??0,slopeX:0,slopeY:0}:undefined;
 for(const p of t.ramps){const d=direction(p.rotation),dx=x-p.x,dy=y-p.y,u=dx*d.x+dy*d.y,v=-dx*d.y+dy*d.x,l=p.config.length??3,w=p.config.width??1.8;
  if(Math.abs(u)>l/2+.00001||Math.abs(v)>w/2)continue;
  const base=p.elevation??t.cells.get(`${Math.floor(p.x)},${Math.floor(p.y)}`)?.elevation??0,rise=p.config.rise??1,elevation=base+Math.max(0,Math.min(1,u/l+.5))*rise;
  // A ramp can bridge absent/water tiles; the slope is its supporting surface.
  if(!floor||elevation>=floor.elevation-.02)floor={kind:'fairway',elevation,slopeX:d.x*rise/l,slopeY:d.y*rise/l,rampId:p.id};
 }
 return floor;
}
export function partElevation(hole:HoleSnapshot,p:PlacedPart){return p.elevation??floorAt(hole,p.x,p.y)?.elevation??0;}
export function movingTransform(p:PlacedPart,tick:number):{x:number;y:number;rotation:number;open?:boolean}{
 const speed={slow:24,medium:42,fast:66}[p.config.speed??'slow'];
 if(p.partId==='windmill'){const phase=tick/120*({slow:45,medium:70,fast:100}[p.config.speed??'slow']);return {x:p.x,y:p.y,rotation:phase,open:Math.abs(deterministicSin(phase*Math.PI/90))<.48};}
 const rotation=p.partId==='spinner'?p.rotation+tick/120*speed:p.rotation+65*deterministicSin(tick/120*speed/38);return {x:p.x,y:p.y,rotation};
}
