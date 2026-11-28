import {LEGACY_PHYSICS_VERSION,type HoleSnapshot,type SimState} from '@infini-golf/shared';
import {floorAt} from '@infini-golf/sim';

/** Presentation only: observes immutable simulation snapshots, never changes them. */
export type CupSkip={tick:number;stroke:number;x:number;y:number;elevation:number;radius:number;speed:number;hopTicks:number};
export type CupSkipFrame={hop:number;rimScale:number;rimOpacity:number;message:boolean};
const discontinuities=new Set(['portal','reset','penalty','water','fall','loop','land','cat']);
const ZERO:CupSkipFrame=Object.freeze({hop:0,rimScale:1,rimOpacity:0,message:false});

export function createCupSkipFeedback(hole:HoleSnapshot){
 const cup=hole.objects.find(part=>part.partId==='cup'),legacy=hole.physicsVersion===LEGACY_PHYSICS_VERSION;
 // Visible opening and capture speeds belong to the two published versions.
 // The extra margin keeps ordinary slow rim assistance visually calm.
 const radius=legacy?.24:.36,minSpeed=(legacy?1.85:2.8)+.45;
 const elevation=cup?(legacy?0:cup.elevation??floorAt(hole,cup.x,cup.y)?.elevation??0):0;
 let active:CupSkip|undefined,lastSkip=-Infinity;
 const supported=(state:SimState)=>legacy?state.grounded!==false:state.grounded===true;
 const level=(state:SimState)=>Math.abs((state.elevation??0)-elevation)<.08&&Math.abs(state.verticalVelocity??0)<.15;
 const continuous=(before:SimState,after:SimState)=>{
  if(after.tick!==before.tick+1||before.status!=='rolling'||after.status!=='rolling'||before.strokes!==after.strokes||before.penalties!==after.penalties||!supported(before)||!supported(after)||!level(before)||!level(after)||after.events.length<before.events.length)return false;
  for(let index=before.events.length;index<after.events.length;index++)if(discontinuities.has(after.events[index].type))return false;
  return true;
 };
 return {
  observe(before:SimState,after:SimState):CupSkip|undefined{
   if(!cup)return;
   if(!continuous(before,after)){active=undefined;lastSkip=-Infinity;return;}
   if(active?.stroke!==after.strokes)active=undefined;
   const dx=after.position.x-before.position.x,dy=after.position.y-before.position.y,length2=dx*dx+dy*dy;
   // A single legal120Hz step cannot cross more than this distance. Do not
   // turn a teleport/recovery or a batched state update into a cup collision.
   if(length2<1e-12||length2>(13/120+.025)**2){active=undefined;return;}
   const speed=Math.min(Math.hypot(before.velocity.x,before.velocity.y),Math.hypot(after.velocity.x,after.velocity.y));
   if(speed<=minSpeed||after.tick-lastSkip<60)return;
   const ox=before.position.x-cup.x,oy=before.position.y-cup.y,c=ox*ox+oy*oy-radius*radius;
   if(c<=0)return; // Once per entry, not once for every tick over the opening.
   const b=2*(ox*dx+oy*dy),discriminant=b*b-4*length2*c;
   if(discriminant<=0)return;
   const entry=(-b-Math.sqrt(discriminant))/(2*length2);
   if(entry<0||entry>1)return;
   active={tick:before.tick+entry,stroke:after.strokes,x:cup.x,y:cup.y,elevation,radius,speed,hopTicks:120*Math.max(.16,Math.min(.28,2*radius/speed+.09))};lastSkip=after.tick;
   return active;
  },
  get active(){return active;},
  clear(){active=undefined;lastSkip=-Infinity;},
 };
}

/** Tick-based timing freezes with pause/background and works at any render rate. */
export function sampleCupSkip(skip:CupSkip|undefined,tick:number,reducedMotion=false):CupSkipFrame{
 if(!skip)return ZERO;const elapsed=tick-skip.tick;if(elapsed<0||elapsed>=216-1e-8)return ZERO;
 const hopProgress=elapsed/skip.hopTicks,rimProgress=elapsed/54;
 return {hop:!reducedMotion&&hopProgress<1?.21*Math.sin(hopProgress*Math.PI):0,rimScale:reducedMotion?1:1+Math.min(1,rimProgress)*.65,rimOpacity:rimProgress<1?.78*(1-rimProgress):0,message:true};
}
