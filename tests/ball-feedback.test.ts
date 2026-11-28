import {expect,it} from 'vitest';
import * as THREE from 'three';
import type {SimEvent,SimState} from '@infini-golf/shared';
import {BALL_FEEDBACK_CAPACITY,createBallFeedback} from '../apps/web/src/ball-feedback';
import legacySolutions from '../packages/content/src/legacy-solutions.json';

const state=(patch:Partial<SimState>={}):SimState=>({tick:0,position:{x:2,y:3},velocity:{x:0,y:0},elevation:0,strokes:0,penalties:0,status:'ready',events:[],switches:[],...patch});
const options={reducedMotion:false,position:{x:2,y:.19,z:3},groundY:0};
const meshes=(root:THREE.Group)=>root.children as THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>[];
const visible=(root:THREE.Group)=>meshes(root).filter(mesh=>mesh.visible);
const normal={ballScale:{x:1,y:1,z:1},sinkOffsetY:0};

it('starts restored events quietly and settles a restored cup without replaying its celebration',()=>{
 const events:SimEvent[]=[{tick:1,type:'shot'},{tick:22,type:'rail'},{tick:55,type:'cup'}];
 const restored=state({tick:55,strokes:1,status:'holed',events}),feedback=createBallFeedback(restored),copy=structuredClone(restored);
 feedback.observe(restored,10);expect(feedback.update(10,options)).toEqual({ballScale:{x:.3,y:.3,z:.3},sinkOffsetY:-.16});expect(visible(feedback.group)).toHaveLength(1);expect(restored).toEqual(copy);feedback.dispose();
});

it('launches once, leaves bounded motes and returns to no effects after decay',()=>{
 const feedback=createBallFeedback(state()),shot=state({tick:1,strokes:1,status:'rolling',velocity:{x:5,y:0},events:[{tick:1,type:'shot'}]});
 const copy=structuredClone(shot);feedback.observe(shot,0);feedback.update(0,options);expect(visible(feedback.group).length).toBeGreaterThan(4);
 const before=visible(feedback.group).map(mesh=>mesh.uuid);feedback.observe(shot,0);feedback.update(0,options);expect(visible(feedback.group).map(mesh=>mesh.uuid)).toEqual(before);
 feedback.observe({...shot,tick:100,status:'ready',velocity:{x:0,y:0}},2);expect(feedback.update(2,options)).toEqual(normal);expect(visible(feedback.group)).toHaveLength(0);expect(shot).toEqual(copy);feedback.dispose();
});

it('anchors the launch ring at the preceding real ball position and uses owned cosmetic colors',()=>{
 const feedback=createBallFeedback(state()),other=createBallFeedback(state());feedback.setColors({trailColor:'#aabbcc',effectColor:'#cc9966'});
 const shot=state({tick:12,strokes:1,status:'rolling',position:{x:3,y:3},velocity:{x:8,y:0},events:[{tick:0,type:'shot'}]});feedback.observe(shot,1);feedback.update(1,{...options,position:{x:3,y:.19,z:3}});
 const launch=visible(feedback.group).find(mesh=>mesh.userData.courseRole==='feedback-ring')!;expect(launch.position.x).toBe(2);expect(launch.material.color.getHexString()).toBe('aabbcc');
 feedback.observe({...shot,tick:50,status:'holed',events:[...shot.events,{tick:50,type:'cup'}]},2);feedback.update(2,options);expect(visible(feedback.group).some(mesh=>mesh.material.color.getHexString()==='cc9966')).toBe(true);
 expect(meshes(other.group).some(mesh=>['aabbcc','cc9966'].includes(mesh.material.color.getHexString()))).toBe(false);feedback.dispose();other.dispose();
});

it.each(['rail','bumper','land','windmill'] as const)('a real %s event compresses gently, expands a ring, then decays',type=>{
 const feedback=createBallFeedback(state()),hit=state({tick:5,strokes:1,events:[{tick:5,type}]});feedback.observe(hit,1);
 const start=feedback.update(1,options),ring=visible(feedback.group)[0],radius=ring.scale.x;expect(start).toEqual(normal);
 const peak=feedback.update(1.08,options);expect(peak.ballScale.y).toBeLessThan(1);expect(peak.ballScale.y).toBeGreaterThan(.8);expect(ring.scale.x).toBeGreaterThan(radius);
 expect(feedback.update(2,options)).toEqual(normal);expect(visible(feedback.group)).toHaveLength(0);feedback.dispose();
});

it('sinks only a real capture from zero, settles in .35 seconds, and clears on a new shot',()=>{
 const feedback=createBallFeedback(state()),captured=state({tick:10,strokes:1,status:'holed',events:[{tick:10,type:'cup'}]});feedback.observe(captured,1);
 expect(feedback.update(1,options)).toEqual(normal);const midway=feedback.update(1.175,options);expect(midway.sinkOffsetY).toBeLessThan(0);expect(midway.sinkOffsetY).toBeGreaterThan(-.16);expect(midway.ballScale.x).toBeLessThan(1);
 const end=feedback.update(1.35,options);expect(end.sinkOffsetY).toBeCloseTo(-.16);expect(end.ballScale.x).toBeCloseTo(.3);feedback.update(3,options);expect(visible(feedback.group)).toHaveLength(1);
 feedback.observe(state({tick:11,strokes:2,status:'rolling',events:[...captured.events,{tick:11,type:'shot'}]}),4);expect(feedback.update(4,options)).toEqual(normal);expect(visible(feedback.group).filter(mesh=>mesh.userData.courseRole==='feedback-ring')).toHaveLength(1);feedback.dispose();
});

it('does not invent cup-skip or impact feedback from proximity, speed or a rolling cup event',()=>{
 const feedback=createBallFeedback(state());feedback.observe(state({tick:1,strokes:1,status:'rolling',events:[{tick:1,type:'cup'}]}),0);
 expect(feedback.update(0,options)).toEqual(normal);expect(visible(feedback.group)).toHaveLength(0);feedback.dispose();
});

it('reduced motion stays stationary and switching it off never replays old bursts',()=>{
 const feedback=createBallFeedback(state()),captured=state({tick:10,strokes:1,status:'holed',events:[{tick:10,type:'cup'}]});feedback.observe(captured,1);
 const a=feedback.update(1,{...options,reducedMotion:true}),poses=visible(feedback.group).map(mesh=>mesh.position.toArray());const b=feedback.update(2,{...options,reducedMotion:true});expect(a).toEqual(b);expect(visible(feedback.group).map(mesh=>mesh.position.toArray())).toEqual(poses);expect(visible(feedback.group)).toHaveLength(1);
 feedback.update(2.1,options);expect(visible(feedback.group)).toHaveLength(1);feedback.dispose();
});

it('does not emit a fresh trail when reduced motion is switched off on a paused rolling frame',()=>{
 const rolling=state({tick:10,strokes:1,status:'rolling',velocity:{x:5,y:0},events:[{tick:0,type:'shot'}]}),feedback=createBallFeedback(rolling);
 feedback.observe(rolling,1);feedback.update(1,options);expect(visible(feedback.group)).toHaveLength(1);
 feedback.update(1,{...options,reducedMotion:true});expect(visible(feedback.group)).toHaveLength(0);
 feedback.update(1,options);expect(visible(feedback.group)).toHaveLength(0);
 for(let i=0;i<5;i++){feedback.observe(rolling,1);feedback.update(1,options);expect(visible(feedback.group)).toHaveLength(0);}
 feedback.observe({...rolling,tick:18,position:{x:2.3,y:3}},1.067);feedback.update(1.067,{...options,position:{x:2.3,y:.19,z:3}});expect(visible(feedback.group)).toHaveLength(1);feedback.dispose();
});

it('frozen clocks preserve the exact frame and resume without frame-rate-dependent sink integration',()=>{
 const a=createBallFeedback(state()),b=createBallFeedback(state()),capture=state({tick:5,strokes:1,status:'holed',events:[{tick:5,type:'cup'}]});a.observe(capture,1);b.observe(capture,1);
 const frame=a.update(1.1,options),poses=visible(a.group).map(mesh=>({p:mesh.position.toArray(),s:mesh.scale.toArray(),a:mesh.material.opacity}));
 for(let i=0;i<8;i++){a.observe(capture,1.1);expect(a.update(1.1,options)).toEqual(frame);expect(visible(a.group).map(mesh=>({p:mesh.position.toArray(),s:mesh.scale.toArray(),a:mesh.material.opacity}))).toEqual(poses);}
 a.update(1.2,options);expect(a.update(1.3,options)).toEqual(b.update(1.3,options));a.dispose();b.dispose();
});

it('mulligan history replacement clears pending effects and does not replay old events',()=>{
 const old=state({tick:4,strokes:1,events:[{tick:1,type:'shot'}]}),feedback=createBallFeedback(old);
 feedback.observe({...old,tick:8,events:[...old.events,{tick:8,type:'land'}]},1);feedback.update(1.06,options);expect(visible(feedback.group).length).toBeGreaterThan(0);
 const restored=state({tick:9,events:[{tick:9,type:'reset'}]});feedback.observe(restored,1.1);expect(feedback.update(1.1,options)).toEqual(normal);expect(visible(feedback.group)).toHaveLength(0);
 feedback.observe({...restored,tick:10,strokes:1,events:[...restored.events,{tick:10,type:'shot'}]},1.2);feedback.update(1.2,options);expect(visible(feedback.group).length).toBeGreaterThan(0);feedback.dispose();
});

it('never allocates more effect meshes or materials under an event flood and disposes each resource once',()=>{
 const feedback=createBallFeedback(state()),scene=new THREE.Scene().add(feedback.group),original=meshes(feedback.group).map(mesh=>({id:mesh.uuid,material:mesh.material.uuid}));
 const events:SimEvent[]=Array.from({length:2048},(_,i)=>({tick:i,type:i%2?'bumper':'rail'}));feedback.observe(state({tick:2048,events}),1);feedback.update(1.1,options);
 expect(feedback.group.children).toHaveLength(BALL_FEEDBACK_CAPACITY.rings+BALL_FEEDBACK_CAPACITY.motes+1);expect(meshes(feedback.group).map(mesh=>({id:mesh.uuid,material:mesh.material.uuid}))).toEqual(original);
 const resources=new Set<THREE.BufferGeometry|THREE.Material>();for(const mesh of meshes(feedback.group)){resources.add(mesh.geometry);resources.add(mesh.material);}const counts=new Map<unknown,number>();for(const resource of resources)resource.addEventListener('dispose',()=>counts.set(resource,(counts.get(resource)??0)+1));
 feedback.dispose();feedback.dispose();expect(scene.children).toHaveLength(0);expect(counts.size).toBe(resources.size);expect([...counts.values()].every(count=>count===1)).toBe(true);expect(feedback.update(2,options)).toEqual(normal);
});

it('keeps sampled frames finite for invalid clock/position values and never rewinds expired effects',()=>{
 const feedback=createBallFeedback(state());feedback.observe(state({tick:1,events:[{tick:1,type:'land'}]}),NaN);feedback.update(10,options);
 const frame=feedback.update(-1,{reducedMotion:false,position:{x:NaN,y:Infinity,z:-Infinity},groundY:NaN});expect(frame).toEqual(normal);expect(visible(feedback.group)).toHaveLength(0);
 for(const mesh of meshes(feedback.group))expect([...mesh.position.toArray(),...mesh.scale.toArray(),mesh.material.opacity].every(Number.isFinite)).toBe(true);feedback.dispose();
});

it('observes a real authored launch and cup while preserving every simulation state and replay command',async()=>{
 const {LEGACY_HOLES}=await import('@infini-golf/content'),{initSim,createSimulation}=await import('@infini-golf/sim');await initSim();
 const hole=LEGACY_HOLES.find(hole=>hole.id==='hello-cup')!,replay=legacySolutions['hello-cup'],sim=createSimulation(hole),baseline=createSimulation(hole),feedback=createBallFeedback(sim.state());let launch=false,capture=false;
 const sample=()=>{const current=sim.state(),unchanged=structuredClone(current),seconds=current.tick/120;feedback.observe(current,seconds);const frame=feedback.update(seconds,{...options,position:{x:current.position.x,y:(current.elevation??0)+.19,z:current.position.y},groundY:current.elevation??0});launch ||=current.events.some(event=>event.type==='shot')&&visible(feedback.group).length>0;capture ||=current.events.some(event=>event.type==='cup')&&frame.sinkOffsetY===0;expect(current).toEqual(unchanged);};
 try{for(const command of replay.commands){while(sim.state().tick<command.tick){sim.step();baseline.step();sample();}expect(command.type).toBe('shot');expect(sim.shoot(command.x,command.y)).toBe(true);baseline.shoot(command.x,command.y);sample();}while(sim.state().tick<replay.endTick&&sim.state().status==='rolling'){sim.step();baseline.step();sample();}expect(launch).toBe(true);expect(capture).toBe(true);expect(sim.state().status).toBe('holed');expect(sim.state()).toEqual(baseline.state());expect(sim.replay()).toEqual(baseline.replay());}
 finally{feedback.dispose();sim.dispose();baseline.dispose();}
});
