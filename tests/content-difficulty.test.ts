import {createHash} from 'node:crypto';
import {beforeAll,expect,it} from 'vitest';
import {ARCHIVED_HOLES,ARCHIVED_SOLUTIONS,HOLES,PACKS} from '@infini-golf/content';
import {createSimulation,initSim,verifyReplay} from '@infini-golf/sim';
import {SOLUTIONS} from '../packages/content/src/solutions';
import beforeHashes from '../docs/evidence/difficulty-tuning-before-hashes.json';
import {measureCrookedMillTiming,measureShotRecovery,nominalStop} from './difficulty-measurements';

beforeAll(initSim);
const changed=['skybridge','crooked-mill','cascade-crossing','waterfall-finale'];
const current=(id:string)=>HOLES.find(h=>h.id===id)!;
const original=(id:string)=>ARCHIVED_HOLES.find(h=>h.id===id)!;
const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

it('preserves every pre-tuning published snapshot and command proof exactly',()=>{
 expect(ARCHIVED_HOLES).toHaveLength(33);expect(new Set(ARCHIVED_HOLES.map(h=>`${h.id}@${h.version}`)).size).toBe(33);
 for(const item of beforeHashes.holes){const latest=current(item.id),old=latest.version===item.version?latest:original(item.id),proof=latest.version===item.version?SOLUTIONS[item.id]:ARCHIVED_SOLUTIONS[item.id];expect(old.version,item.id).toBe(item.version);expect(hash(old),item.id).toBe(item.hole);expect(hash(proof),item.id).toBe(item.proof);expect(latest.version,item.id).toBe(item.version+(changed.includes(item.id)||item.id==='windmill-welcome'?1:0));}
});
it('changes only the selected constraints and preserves routes, rewards, pars, physics and pack order',async()=>{
 for(const id of changed){const old=original(id),next=current(id);expect(next.rewardPartIds).toEqual(old.rewardPartIds);expect(next.par).toBe(old.par);expect(next.packId).toBe(old.packId);expect(next.physicsVersion).toBe(old.physicsVersion);expect(next.catalogVersion).toBe(old.catalogVersion);expect(next.width).toBe(old.width);expect(next.height).toBe(old.height);expect(next.objects.filter(p=>p.partId==='tee'||p.partId==='cup')).toEqual(old.objects.filter(p=>p.partId==='tee'||p.partId==='cup'));for(const [h,r] of [[old,ARCHIVED_SOLUTIONS[id]],[next,SOLUTIONS[id]]] as const){const result=await verifyReplay(h,r);expect(result.valid,id).toBe(true);expect(result.completed,id).toBe(true);expect(result.penalties).toBe(0);expect(result.strokes).toBeLessThanOrEqual(h.par);}}
 expect(PACKS.filter(p=>!p.sampleBrand).map(p=>p.id)).toEqual(['green-room','classic-gardens','boardwalk','up-and-away','clockwork-garden']);
});
it.each([['cascade-crossing',0,11],['waterfall-finale',1,10]] as const)('%s gives an errant approach a dry recovery instead of the sampled water penalties',(id,index,oldPenalties)=>{
 const r=ARCHIVED_SOLUTIONS[id],target=nominalStop(original(id),r,index),before=measureShotRecovery(original(id),r,index,target),after=measureShotRecovery(current(id),r,index,target);
 expect(before.penalties).toBe(oldPenalties);expect(after.penalties).toBe(0);expect(after.nearby).toBeGreaterThanOrEqual(before.nearby);expect(after.ready+after.clears).toBe(25);
 expect(current(id).surfaces.some(cell=>cell.kind==='water')).toBe(true);
});
it('a terrace-height boundary catches moderate overshoots while preserving the jump',()=>{
 const id='skybridge',r=ARCHIVED_SOLUTIONS[id],target=nominalStop(original(id),r,0),before=measureShotRecovery(original(id),r,0,target),after=measureShotRecovery(current(id),r,0,target);
 expect(before.penalties).toBe(12);expect(after.penalties).toBe(5);expect(before.nearby).toBe(13);expect(after.nearby).toBe(20);
 const s=createSimulation(current(id));s.shoot(r.commands[0].x,r.commands[0].y);s.step(r.endTick);expect(s.state().events.some(e=>e.type==='fall')).toBe(true);expect(s.state().events.some(e=>e.type==='land')).toBe(true);expect(s.state().status).toBe('holed');s.dispose();
});
it('the wider slow mill offers a longer real launch window and the proof crosses its open gate cleanly',()=>{
 const id='crooked-mill',r=ARCHIVED_SOLUTIONS[id],before=measureCrookedMillTiming(original(id),r),after=measureCrookedMillTiming(current(id),r);
 expect(before).toEqual({samples:120,passed:31,clears:31,longestContiguousWindowMs:400});expect(after).toEqual({samples:120,passed:39,clears:39,longestContiguousWindowMs:650});
 const h=current(id),s=createSimulation(h);let crossed=false;for(const command of r.commands){while(s.state().tick<command.tick)s.step();s.shoot(command.x,command.y);}while(s.state().tick<r.endTick){const prev=s.state(),next=s.step();if(prev.position.x<7&&next.position.x>=7&&Math.abs(next.position.y-5.4)<.95){crossed=true;expect(next.movingObjects!['classic-mill'].open).toBe(true);}}
 expect(crossed).toBe(true);expect(s.state().status).toBe('holed');expect(s.state().events.some(e=>e.type==='windmill')).toBe(false);s.dispose();
});
