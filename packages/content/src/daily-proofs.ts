/** Offline/test-only actual simulation proofs. This module is not exported by the catalog. */
import {createSimulation,initSim} from '@infini-golf/sim';
import {type Replay} from '@infini-golf/shared';
import {generateDailyRecipe} from './daily.ts';

export async function generateDailySolutions(date:string):Promise<Record<string,Replay>>{
 await initSim();const {course,routes}=generateDailyRecipe(date),proofs:Record<string,Replay>={};
 for(const hole of course.holes){const sim=createSimulation(hole),cells=new Map(hole.surfaces.map(c=>[`${c.x},${c.y}`,c.kind]));try{
  for(const target of routes[hole.id].slice(1)){
   if(sim.state().status==='holed')break;
   const start=sim.state().position,dx=target.x-start.x,dy=target.y-start.y,distance=Math.hypot(dx,dy),steps=Math.ceil(distance/.005);let work=0;
   // Integrate friction along the visible route, then compensate fixed-tick integration.
   for(let i=0;i<steps;i++){const t=(i+.5)/steps,kind=cells.get(`${Math.floor(start.x+dx*t)},${Math.floor(start.y+dy*t)}`);if(!kind||kind==='water')throw Error(`${hole.id}: proof route left dry floor.`);work+=({fairway:1.7,rough:3.45,sand:5.8,ice:.38}[kind])*distance/steps;}
   const speed=Math.sqrt(2*work)+1.7/240,x=Math.round(dx/distance*speed*100),y=Math.round(dy/distance*speed*100);
   if(!sim.shoot(x,y))throw Error(`${hole.id}: proof shot was rejected (${x},${y}).`);
   // A friction-only shot is bounded by max speed / minimum friction plus settle time.
   for(let n=0;n<3200&&sim.state().status==='rolling';n++)sim.step();
   if(sim.state().status!=='holed'&&(sim.state().status!=='ready'||Math.hypot(sim.state().position.x-target.x,sim.state().position.y-target.y)>.16))throw Error(`${hole.id}: proof missed visible corner ${JSON.stringify(target)}: ${JSON.stringify(sim.state().position)}.`);
  }
  const state=sim.state();if(state.status!=='holed'||state.penalties||state.strokes>hole.par)throw Error(`${hole.id}: generated route failed real simulation proof.`);proofs[hole.id]=sim.replay();
 }finally{sim.dispose();}}
 return proofs;
}
