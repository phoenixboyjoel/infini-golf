import {beforeAll,describe,expect,it} from 'vitest';
import {createSimulation,initSim} from '@infini-golf/sim';
import {getHole,LEGACY_HOLES} from '@infini-golf/content';
import {type Replay,type Simulation} from '@infini-golf/shared';
import {SOLUTIONS} from '../packages/content/src/solutions';
import {restoreSceneReplay} from '../apps/web/src/CourseScene';

beforeAll(initSim);
const settle=(sim:Simulation)=>{for(let i=0;i<3000&&sim.state().status==='rolling';i++)sim.step();};

describe('server checkpoint reconstruction in the course scene',()=>{
 it('restores a rolling checkpoint exactly, then follows the same remaining trajectory',()=>{
  const hole=getHole('spin-class')!,source=createSimulation(hole,{seed:28}),restored=createSimulation(hole,{seed:28});
  try{
   source.step(31);expect(source.shoot(110,-300)).toBe(true);source.step(29);
   expect(source.state().status).toBe('rolling');const checkpoint=source.replay();
   expect(restoreSceneReplay(restored,hole,checkpoint)).toEqual(source.state());expect(restored.replay()).toEqual(checkpoint);
   source.step(90);restored.step(90);expect(restored.state()).toEqual(source.state());expect(restored.replay()).toEqual(source.replay());
  }finally{source.dispose();restored.dispose();}
 });

 it('restores settled positions, reset penalties and same-tick commands without another free shot',()=>{
  const hole=getHole('hello-cup')!,source=createSimulation(hole),restored=createSimulation(hole);
  try{
   source.shoot(150,0);settle(source);const firstLanding=source.state().position;
   source.step(40);source.shoot(0,-200);source.step(17);source.reset();source.step(8);
   expect(source.state()).toMatchObject({status:'ready',strokes:3,penalties:1,position:firstLanding});
   expect(restoreSceneReplay(restored,hole,source.replay())).toEqual(source.state());expect(restored.replay()).toEqual(source.replay());
   expect(restored.shoot(0,-150)).toBe(true);expect(restored.state().strokes).toBe(4);
  }finally{source.dispose();restored.dispose();}
 });

 it('keeps a completed checkpoint completed for the scene completion callback',()=>{
  const hole=getHole('hello-cup')!,sim=createSimulation(hole);
  try{
   const checkpoint=SOLUTIONS[hole.id],state=restoreSceneReplay(sim,hole,checkpoint);
   expect(state.status).toBe('holed');expect(state.strokes).toBe(checkpoint.commands.filter(command=>command.type==='shot').length);expect(state.tick).toBe(checkpoint.endTick);
   expect(sim.shoot(0,-420)).toBe(false);expect(sim.replay()).toEqual(checkpoint);
  }finally{sim.dispose();}
 });

 it('restores preserved legacy physics and legitimate mulligans through simulation commands',()=>{
  const hole=LEGACY_HOLES.find(h=>h.id==='hello-cup')!,source=createSimulation(hole,{perks:['mulligan']}),restored=createSimulation(hole,{perks:['mulligan']});
  try{
   source.step(3);source.shoot(150,0);source.step(10);source.reset();
   expect(source.mulligan?.()).toBe(true);source.step(8);
   expect(restoreSceneReplay(restored,hole,source.replay())).toEqual(source.state());expect(restored.replay()).toEqual(source.replay());
  }finally{source.dispose();restored.dispose();}
 });

 it('rejects malformed, out-of-order, foreign-seed and post-completion checkpoints visibly',()=>{
  const hole=getHole('hello-cup')!,legal=SOLUTIONS[hole.id];
  const invalid:Replay[]=[
   {...legal,seed:99},
   {...legal,physicsVersion:'unknown' as Replay['physicsVersion']},
   {...legal,endTick:legal.endTick+1},
   {...legal,commands:[{type:'reset',tick:10,x:0,y:0},{type:'reset',tick:9,x:0,y:0}]},
   {...legal,commands:[legal.commands[0],{type:'shot',tick:1,x:0,y:-420}]},
   {...legal,commands:[{type:'reset',tick:0,x:1,y:0}]},
  ];
  for(const checkpoint of invalid){const sim=createSimulation(hole);try{expect(()=>restoreSceneReplay(sim,hole,checkpoint)).toThrow('Your saved round could not be restored.');}finally{sim.dispose();}}
 });
});
