import {createHash} from 'node:crypto';
import {beforeAll,expect,it} from 'vitest';
import {ARCHIVED_HOLES,ARCHIVED_SOLUTIONS,HOLES} from '@infini-golf/content';
import {createSimulation,initSim,verifyReplay} from '@infini-golf/sim';
import {quantizeShot,type Replay,type Simulation} from '@infini-golf/shared';
import {SOLUTIONS} from '../packages/content/src/solutions';
import safeData from '../packages/content/src/windmill-welcome-safe.json';
import before from '../docs/evidence/windmill-welcome-before-hashes.json';
const hole=HOLES.find(h=>h.id==='windmill-welcome')!,old=ARCHIVED_HOLES.find(h=>h.id===hole.id)!;
const safe=safeData as Replay,hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const settle=(s:Simulation)=>{for(let i=0;i<2600&&s.state().status==='rolling';i++)s.step();return s.state();};
beforeAll(initSim);

it('revises only Windmill Welcome and preserves every preceding snapshot and proof',()=>{
 expect(hole.version).toBe(2);expect(old.version).toBe(1);expect(ARCHIVED_HOLES).toHaveLength(33);
 for(const item of before.holes){const latest=HOLES.find(h=>h.id===item.id)!,preserved=item.id===hole.id?old:latest,proof=item.id===hole.id?ARCHIVED_SOLUTIONS[item.id]:SOLUTIONS[item.id];expect(hash(preserved),item.id).toBe(item.hole);expect(hash(proof),item.id).toBe(item.proof);expect(latest.version).toBe(item.version+(item.id===hole.id?1:0));}
 const changed=new Set(['classic-mill','mill-upper-fence','mill-lower-fence']);
 expect({...hole,version:old.version,description:old.description,tags:old.tags,objects:hole.objects.filter(p=>!changed.has(p.id))}).toEqual({...old,objects:old.objects.filter(p=>!changed.has(p.id))});
 expect(hole.objects.find(p=>p.id==='classic-mill')!.config).toEqual({width:2.4,speed:'slow'});
});

it('the relaxed three-putt route ignores varied waiting phases and the old two-putt proof remains valid',async()=>{
 for(const [h,r] of [[hole,safe],[hole,SOLUTIONS[hole.id]],[old,ARCHIVED_SOLUTIONS[hole.id]]] as const){const result=await verifyReplay(h,r);expect(result.valid).toBe(true);expect(result.completed).toBe(true);expect(result.penalties).toBe(0);expect(result.strokes).toBeLessThanOrEqual(h.par);}
 for(let sample=0;sample<120;sample++){const s=createSimulation(hole);try{
  for(const [index,command] of safe.commands.entries()){s.step((sample*[2,7,11][index])%240);expect(s.shoot(command.x,command.y)).toBe(true);settle(s);}
  expect(s.state().status,`wait combination ${sample}`).toBe('holed');expect(s.state().strokes).toBe(3);expect(s.state().penalties).toBe(0);expect(s.state().events.some(e=>e.type==='windmill'||e.type==='rail')).toBe(false);
 }finally{s.dispose();}}
});

it('both relaxed setup putts tolerate small aim and power errors without hitting the mill or rails',()=>{
 for(const index of [0,1])for(const angleError of [-2,-1,0,1,2])for(const powerError of [-40,-20,0,20,40]){
  const s=createSimulation(hole);try{for(const command of safe.commands.slice(0,index)){s.step(command.tick-s.state().tick);s.shoot(command.x,command.y);}const command=safe.commands[index];s.step(command.tick-s.state().tick);
   const angle=Math.atan2(command.y,command.x)+angleError*Math.PI/180,power=Math.hypot(command.x,command.y)+powerError,q=quantizeShot(Math.cos(angle)*power,Math.sin(angle)*power);expect(s.shoot(q.x,q.y)).toBe(true);const state=settle(s),target=index===0?{x:4.2,y:10}:{x:8.7,y:10};
   expect(state.penalties).toBe(0);expect(state.status).toBe('ready');expect(Math.hypot(state.position.x-target.x,state.position.y-target.y)).toBeLessThanOrEqual(1.25);if(index===1)expect(state.position.x).toBeGreaterThan(6.3);expect(state.events.some(e=>e.type==='rail'||e.type==='windmill')).toBe(false);
  }finally{s.dispose();}
 }
});
