import {beforeAll,describe,expect,it} from 'vitest';
import {ARCHIVED_HOLES,HOLES,object} from '@infini-golf/content';
import {createSimulation,initSim,previewShot,TUNING,verifyReplay} from '@infini-golf/sim';
import type {HoleSnapshot,PlacedPart,Replay,Simulation} from '@infini-golf/shared';
import {SOLUTIONS} from '../packages/content/src/solutions';

beforeAll(initSim);
function lane(config:PlacedPart['config']={},rotation=0):HoleSnapshot{
 const h=structuredClone(ARCHIVED_HOLES[0]);
 return {...h,id:'waterfall-physics-test',width:20,height:14,surfaces:Array.from({length:18*12},(_,i)=>({x:1+i%18,y:1+Math.floor(i/18),kind:'fairway' as const})),objects:[object('tee','tee',5,7),object('cup','cup',17,11),object('falls','waterfall',6,7,rotation,{length:8,width:4,...config})]};
}
function untilRest(sim:Simulation){for(let i=0;i<4000&&sim.state().status==='rolling';i++)sim.step();return sim.state();}
function replayInChunks(h:HoleSnapshot,r:Replay,chunk:number){const s=createSimulation(h);const advance=(n:number)=>{for(let i=0;i<n;i+=chunk)s.step(Math.min(chunk,n-i));};for(const c of r.commands){advance(c.tick-s.state().tick);expect(s.shoot(c.x,c.y)).toBe(true);}advance(r.endTick-s.state().tick);const state=s.state();s.dispose();return state;}

describe('shallow waterfall current',()=>{
 it('does not move the resting tee, and undefined speed is exactly medium',()=>{
  const a=createSimulation(lane()),b=createSimulation(lane({speed:'medium'}));
  a.step(240);b.step(240);expect(a.state().position).toEqual({x:5,y:7});expect(a.state().events).toEqual([]);
  a.shoot(0,-500);b.shoot(0,-500);a.step(70);b.step(70);expect(a.state()).toEqual(b.state());a.dispose();b.dispose();
 });
 it('uses local +X rotation, ignores unrelated direction config, and adds drag transverse to the flow',()=>{
  const states=[];for(const rotation of [0,90,180]){const s=createSimulation(lane({direction:270},rotation));s.shoot(0,-500);s.step(40);states.push(s.state());s.dispose();}
  const dry=lane();dry.objects=dry.objects.filter(p=>p.partId!=='waterfall');const s=createSimulation(dry);s.shoot(0,-500);s.step(40);
  expect(states[0].velocity.x).toBeGreaterThan(.8);expect(states[2].velocity.x).toBeLessThan(-.8);expect(Math.abs(states[1].velocity.x)).toBeLessThan(.001);
  expect(Math.abs(states[0].velocity.y)).toBeLessThan(Math.abs(s.state().velocity.y));expect(states[1].velocity.y).toBeGreaterThan(states[0].velocity.y);
  expect(states.every(v=>v.events.filter(e=>e.type==='waterfall').length===1)).toBe(true);s.dispose();
 });
 it('has distinct bounded speeds, no solid curtain, and no automatic penalty',()=>{
  const speeds=[];for(const speed of ['slow','medium','fast'] as const){const s=createSimulation(lane({speed}));s.shoot(500,0);s.step(60);speeds.push(s.state().velocity.x);expect(s.state().position.x).toBeGreaterThan(7);expect(s.state().penalties).toBe(0);let maximum=0;for(let t=0;t<3000&&s.state().status==='rolling';t++){const state=s.step();maximum=Math.max(maximum,Math.hypot(state.velocity.x,state.velocity.y));}expect(maximum).toBeLessThanOrEqual(TUNING.maxSpeed+.001);expect(s.state().status).not.toBe('rolling');s.dispose();}
  expect(speeds[0]).toBeLessThan(speeds[1]);expect(speeds[1]).toBeLessThan(speeds[2]);
 });
 it('uses the rotated rectangular footprint and never affects a different height',()=>{
  for(const mode of ['outside','above'] as const){const h=lane();if(mode==='outside')Object.assign(h.objects.at(-1)!,{y:11,config:{length:8,width:.5}});else h.objects.at(-1)!.elevation=2;
   const baseline=structuredClone(h);baseline.objects.pop();const a=createSimulation(h),b=createSimulation(baseline);a.shoot(500,0);b.shoot(500,0);a.step(100);b.step(100);expect(a.state()).toEqual(b.state());a.dispose();b.dispose();}
 });
 it('ignores an airborne ball even at the curtain height',()=>{
  const h=structuredClone(ARCHIVED_HOLES.find(x=>x.id==='skybridge')!),baseline=createSimulation(h);baseline.shoot(825,0);while(baseline.state().grounded)baseline.step();baseline.step(8);const airborne=baseline.state();expect(airborne.grounded).toBe(false);
  h.objects.push({...object('airborne-falls','waterfall',airborne.position.x,airborne.position.y,90,{length:.5,width:.5,speed:'fast'}),elevation:airborne.elevation});
  const current=createSimulation(h);current.shoot(825,0);current.step(airborne.tick);expect(current.state()).toEqual(airborne);baseline.step(5);current.step(5);expect(current.state()).toEqual(baseline.state());baseline.dispose();current.dispose();
 });
 it('keeps deep water a hazard and records shield use exactly once',async()=>{
  const h=lane();h.surfaces=h.surfaces.map(c=>c.x===8?{...c,kind:'water'}:c);const s=createSimulation(h,{perks:['shield']});
  for(let i=0;i<2;i++){expect(s.shoot(500,0)).toBe(true);untilRest(s);expect(s.state().penalties).toBe(i);expect(s.state().position).toEqual({x:5,y:7});}
  expect(s.state().consumedPerks).toEqual(['shield']);expect(s.state().events.filter(e=>e.type==='waterfall')).toHaveLength(2);expect((await verifyReplay(h,s.replay(),{perks:['shield']})).state).toEqual(s.state());s.dispose();
 });
 it('restores an interrupted current with mulligan and resets the per-shot event',async()=>{
  const h=lane(),s=createSimulation(h,{perks:['mulligan']});s.shoot(0,-500);s.step(40);expect(s.state().events.some(e=>e.type==='waterfall')).toBe(true);expect(s.mulligan!()).toBe(true);expect(s.state().position).toEqual({x:5,y:7});expect(s.state().events.some(e=>e.type==='waterfall')).toBe(false);s.shoot(0,-500);s.step(40);expect(s.state().events.filter(e=>e.type==='waterfall')).toHaveLength(1);expect((await verifyReplay(h,s.replay(),{perks:['mulligan']})).state).toEqual(s.state());s.dispose();
 });
 it('marks the real stream uncertain in aiming and reproduces its authored clear for different tick batches',async()=>{
  const h=HOLES.find(h=>h.id==='waterfall-walk')!,r=SOLUTIONS[h.id],a=createSimulation(lane());expect(previewShot(a,500,0).segments.some(s=>s.uncertain)).toBe(true);a.dispose();
  const normal=replayInChunks(h,r,1);expect(normal.status).toBe('holed');expect(normal.events.some(e=>e.type==='waterfall')).toBe(true);expect(replayInChunks(h,r,7)).toEqual(normal);expect(replayInChunks(h,r,19)).toEqual(normal);expect((await verifyReplay(h,r)).state).toEqual(normal);
 });
});
