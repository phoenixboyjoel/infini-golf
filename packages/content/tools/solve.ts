/** Offline authoring assistant. Committed replays, not this search, are the content proofs. */
import {writeFileSync,readFileSync} from 'node:fs';
import {HOLES} from '../src/index.ts';
import {createSimulation,initSim,verifyReplay} from '@infini-golf/sim';
import {point,type AttemptCommand,type Replay,type Vec2} from '@infini-golf/shared';
await initSim();
const waypoints:Record<string,Vec2[]>={
 'bank-on-it':[{x:2,y:2.5}],
 'waterline':[{x:2,y:3}],
 'second-opinion':[{x:2,y:2.5}],
 'the-long-way-round':[{x:2.5,y:2},{x:7,y:2}],
 'the-quiet-path':[{x:2,y:2.5}],
 'box-of-tricks':[{x:3,y:5.9}],
 'two-ways-home':[{x:2.5,y:5.5}],
 'timing-is-everything':[{x:1.8,y:6.8},{x:1.8,y:2}],
 'opening-time':[{x:2,y:7.4},{x:2,y:2.5}],
 'skybridge':[{x:7,y:5}],
 'catnap-meadows':[{x:6,y:3.5},{x:22,y:3.5}],
};
const selected=process.argv.slice(2),solutions:Record<string,Replay>=selected.length?JSON.parse(readFileSync(new URL('../src/solutions.json',import.meta.url),'utf8')):{};
const dist=(a:Vec2,b:Vec2)=>Math.hypot(a.x-b.x,a.y-b.y);
for(const h of HOLES){
 if(selected.length&&!selected.includes(h.id))continue;
 const committed:AttemptCommand[]=[];const targets=[...(waypoints[h.id]??[]),point(h,'cup')];let endTick=0,complete=false;
 const restore=()=>{const sim=createSimulation(h);for(const c of committed){sim.step(c.tick-sim.state().tick);sim.shoot(c.x,c.y);}sim.step(endTick-sim.state().tick);return sim;};
 for(let stroke=0;stroke<Math.min(h.par+1,7)&&!complete;stroke++){
  const current=restore(),start=current.state();current.dispose();let target=targets[0];if(targets.length>1&&dist(start.position,target)<.7){targets.shift();target=targets[0];}
  const dx=target.x-start.position.x,dy=target.y-start.position.y,d=Math.hypot(dx,dy),theta=Math.atan2(dy,dx),base=Math.sqrt(3.4*d)*100;
  let best:{score:number;x:number;y:number;endTick:number;complete:boolean;position:Vec2}|undefined;
  for(const offset of [0,-.035,.035,-.1,.1,-.23,.23,-.45,.45]){
   for(const factor of h.packId==='up-and-away'?Array.from({length:34},(_,i)=>.5+i*.05):[.55,.7,.85,.93,1,1.07,1.18,1.35,1.55,1.8,2.1]){
    const strength=Math.min(995,base*factor),x=Math.round(Math.cos(theta+offset)*strength),y=Math.round(Math.sin(theta+offset)*strength);if(x*x+y*y>1000000)continue;
    const sim=restore();if(!sim.shoot(x,y)){sim.dispose();continue;}
    for(let t=0;t<3000&&sim.state().status==='rolling';t++)sim.step();const s=sim.state();
    const score=s.status==='holed'?-1000:dist(s.position,target)+(s.penalties-start.penalties)*50+(s.status==='rolling'?30:0);
    if(!best||score<best.score)best={score,x,y,endTick:s.tick,complete:s.status==='holed',position:s.position};sim.dispose();if(best.complete)break;
   }
   if(best?.complete)break;
  }
  if(!best)throw Error(`No legal shot for ${h.id}`);
  committed.push({type:'shot',tick:endTick,x:best.x,y:best.y});endTick=best.endTick;complete=best.complete;
  if(!complete&&targets.length>1&&dist(best.position,targets[0])<.7)targets.shift();
  console.log(h.id,'shot',stroke+1,best.x,best.y,'end',best.position,'score',best.score.toFixed(3));
 }
 const replay:Replay={physicsVersion:h.physicsVersion,catalogVersion:h.catalogVersion,seed:1,commands:committed,endTick};
 const verified=await verifyReplay(h,replay);if(!verified.valid||!verified.completed)throw Error(`${h.id} not solved: ${JSON.stringify(verified)}`);
 solutions[h.id]=replay;console.log(`PROVED ${h.id} ${verified.strokes}/${h.par} @${endTick}`);
 writeFileSync(new URL('../src/solutions.json',import.meta.url),JSON.stringify(solutions,null,2)+'\n');
}
