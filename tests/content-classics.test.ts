import {beforeAll,expect,it} from 'vitest';
import {ARCHIVED_HOLES,ARCHIVED_SOLUTIONS,HOLES,PACKS,PARTS} from '@infini-golf/content';
import {createSimulation,initSim,verifyReplay} from '@infini-golf/sim';
import {quantizeShot,type HoleSnapshot,type Replay} from '@infini-golf/shared';
import {SOLUTIONS} from '../packages/content/src/solutions';
import safeData from '../packages/content/src/classic-safe-solutions.json';

beforeAll(initSim);
const safe=safeData as Record<string,Replay>;
function directClears(h:HoleSnapshot){const tee=h.objects.find(p=>p.partId==='tee')!,cup=h.objects.find(p=>p.partId==='cup')!,angle=Math.atan2(cup.y-tee.y,cup.x-tee.x),powers:number[]=[];for(let power=20;power<=100;power+=2){const s=createSimulation(h),q=quantizeShot(Math.cos(angle)*power*10,Math.sin(angle)*power*10);s.shoot(q.x,q.y);for(let t=0;t<3000&&s.state().status==='rolling';t++)s.step();if(s.state().status==='holed'&&!s.state().penalties)powers.push(power);s.dispose();}return powers;}

it('publishes six new revisions without losing any previous ig2 snapshot or proof',async()=>{
 expect(HOLES).toHaveLength(35);expect(ARCHIVED_HOLES).toHaveLength(33);expect(PARTS).toHaveLength(25);
 const adjusted=new Set(['skybridge','crooked-mill','cascade-crossing','waterfall-finale','windmill-welcome']);
 for(const [i,archived] of ARCHIVED_HOLES.entries()){const current=HOLES.find(h=>h.id===archived.id)!;if(i<6){expect(current.version).toBe(archived.version+1);expect(current.surfaces).not.toEqual(archived.surfaces);}else if(adjusted.has(archived.id)){expect(current.version).toBe(archived.version+1);}else expect(current).toEqual(archived);const proof=await verifyReplay(archived,ARCHIVED_SOLUTIONS[archived.id]);expect(proof.valid,archived.id).toBe(true);expect(proof.completed,archived.id).toBe(true);expect(proof.penalties).toBe(0);}
});
it('removes the old wide direct-shot windows with route decisions, retaining the same cup tuning',()=>{
 const before=ARCHIVED_HOLES.slice(0,6).reduce((n,h)=>n+directClears(h).length,0);expect(before).toBe(51);
 for(const h of [...HOLES.slice(0,6),...HOLES.filter(h=>h.packId==='classic-gardens')])expect(directClears(h),h.id).toEqual([]);
});
it('graduates through real mechanics to a four-shot finale, then continues into Boardwalk',async()=>{
 expect(PACKS.filter(p=>!p.sampleBrand).slice(0,3).map(p=>p.id)).toEqual(['green-room','classic-gardens','boardwalk']);
 const expected:{id:string;strokes:number;event:string}[]=[{id:'windmill-welcome',strokes:2,event:'windmill'},{id:'waterfall-walk',strokes:2,event:'waterfall'},{id:'crooked-mill',strokes:2,event:'bumper'},{id:'cascade-crossing',strokes:2,event:'waterfall'},{id:'millpond-steps',strokes:3,event:'ramp'},{id:'waterfall-finale',strokes:4,event:'waterfall'}];
 for(const {id,strokes,event} of expected){const h=HOLES.find(h=>h.id===id)!,result=await verifyReplay(h,SOLUTIONS[id]);expect(result.valid,id).toBe(true);expect(result.completed,id).toBe(true);expect(result.strokes,id).toBe(strokes);expect(result.strokes).toBeLessThanOrEqual(h.par);expect(result.penalties).toBe(0);expect(result.state.events.some(e=>e.type===event),id).toBe(true);}
 expect(PARTS.find(p=>p.id==='windmill')!.sourceHoleId).toBe('windmill-welcome');expect(PARTS.find(p=>p.id==='waterfall')!.sourceHoleId).toBe('waterfall-walk');
 expect(HOLES.find(h=>h.id==='windmill-welcome')!.rewardPartIds).toContain('windmill');expect(HOLES.find(h=>h.id==='waterfall-walk')!.rewardPartIds).toContain('waterfall');expect(HOLES.find(h=>h.id==='uphill-garden')!.rewardPartIds).toContain('windmill');
});
it('both waterfall lessons offer legal dry alternatives without current or water penalties',async()=>{
 for(const [id,strokes] of [['waterfall-walk',3],['cascade-crossing',4]] as const){const h=HOLES.find(h=>h.id===id)!,result=await verifyReplay(h,safe[id]);expect(result.valid,id).toBe(true);expect(result.completed,id).toBe(true);expect(result.strokes).toBe(strokes);expect(result.penalties).toBe(0);expect(result.state.events.some(e=>e.type==='waterfall'||e.type==='water')).toBe(false);expect(safe[id].commands.every(c=>Math.hypot(c.x,c.y)<=650)).toBe(true);}
});
it('the finale actually crosses both currents and the open final mill instead of bypassing the mechanics',()=>{
 const h=HOLES.find(h=>h.id==='waterfall-finale')!,r=SOLUTIONS[h.id],s=createSimulation(h),mill=h.objects.find(p=>p.partId==='windmill')!,crossings:boolean[]=[];
 // This authored mill is rotated 90 degrees: its collision plane is world Y.
 const step=()=>{const before=s.state(),after=s.step();if((before.position.y-mill.y)*(after.position.y-mill.y)<=0&&before.position.y!==after.position.y&&Math.abs(after.position.x-mill.x)<mill.config.width!/2)crossings.push(after.movingObjects![mill.id].open!);};
 for(const c of r.commands){while(s.state().tick<c.tick)step();expect(s.shoot(c.x,c.y)).toBe(true);}while(s.state().tick<r.endTick)step();
 expect(s.state().status).toBe('holed');expect(new Set(s.state().events.filter(e=>e.type==='waterfall').map(e=>e.objectId))).toEqual(new Set(['upstream-falls','downstream-falls']));expect(crossings).toEqual([true]);s.dispose();
});
