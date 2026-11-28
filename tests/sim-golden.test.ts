import {expect,it} from 'vitest';
import {verifyReplay} from '@infini-golf/sim';
import type {HoleSnapshot,Replay,SimState} from '@infini-golf/shared';
import data from '../packages/sim/fixtures/golden.json';
import currentData from '../packages/sim/fixtures/golden-v2.json';
it('the six committed Node traces retain their full events, state, phases and scores',async()=>{
 for(const test of data as Array<{id:string;hole:HoleSnapshot;replay:Replay;state:SimState}>){
  const result=await verifyReplay(test.hole,test.replay);
  expect(result.valid,test.id).toBe(true);
  expect(result.state,test.id).toEqual(test.state);
 }
});
it('eleven ig2 traces retain elevation, airborne state, cat behavior, windmill gates and full replay state',async()=>{
 for(const test of currentData as unknown as Array<{id:string;hole:HoleSnapshot;replay:Replay;state:SimState;checkpoints?:SimState[]}>){const result=await verifyReplay(test.hole,test.replay);expect(result.valid,test.id).toBe(true);expect(result.state,test.id).toEqual(test.state);for(const checkpoint of test.checkpoints??[]){const partial={...test.replay,endTick:checkpoint.tick,commands:test.replay.commands.filter(c=>c.tick<=checkpoint.tick)},r=await verifyReplay(test.hole,partial);expect(r.valid,`${test.id} @${checkpoint.tick}`).toBe(true);expect(r.state,`${test.id} @${checkpoint.tick}`).toEqual(checkpoint);}}
});
