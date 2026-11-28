import {beforeAll,expect,it} from 'vitest';
import * as THREE from 'three';
import {ARCHIVED_HOLES,ARCHIVED_SOLUTIONS as SOLUTIONS,LEGACY_HOLES} from '@infini-golf/content';
import {createSimulation,initSim} from '@infini-golf/sim';
import type {HoleSnapshot,SimEvent,SimState} from '@infini-golf/shared';
import {createCupSkipFeedback,sampleCupSkip} from '../apps/web/src/cup-skip';
import {createCourseRenderer} from '../apps/web/src/course-renderer';
import legacySolutions from '../packages/content/src/legacy-solutions.json';

beforeAll(initSim);
const getHole=(id:string)=>ARCHIVED_HOLES.find(hole=>hole.id===id);
const lane=()=>{const h=structuredClone(getHole('hello-cup')!);Object.assign(h.objects.find(p=>p.partId==='cup')!,{x:4,y:5});return h;};
const state=(overrides:Partial<SimState>={}):SimState=>({tick:100,position:{x:3.6,y:5},velocity:{x:12,y:0},elevation:0,verticalVelocity:0,grounded:true,strokes:1,penalties:0,status:'rolling',events:[],switches:[],...overrides});
const pair=()=>[state(),state({tick:101,position:{x:3.7,y:5}})] as const;

it('observes an actual fast modern and legacy cup pass without changing simulation or replay',()=>{
 for(const hole of [getHole('hello-cup')!,LEGACY_HOLES.find(h=>h.id==='hello-cup')!]){
  const observed=createSimulation(hole),baseline=createSimulation(hole),feedback=createCupSkipFeedback(hole),skips=[];
  expect(observed.shoot(0,-750)).toBe(true);expect(baseline.shoot(0,-750)).toBe(true);
  for(let tick=0;tick<2400&&observed.state().status==='rolling';tick++){
   const before=observed.state(),after=observed.step(),unchanged=structuredClone(after),skip=feedback.observe(before,after);baseline.step();
   expect(after).toEqual(unchanged);if(skip){skips.push(skip);expect(skip.tick).toBeGreaterThanOrEqual(before.tick);expect(skip.tick).toBeLessThanOrEqual(after.tick);expect(after.status).toBe('rolling');}
  }
  expect(skips.length,hole.physicsVersion).toBeGreaterThan(0);expect(observed.state()).toEqual(baseline.state());expect(observed.replay()).toEqual(baseline.replay());observed.dispose();baseline.dispose();
 }
});

it('leaves both authored gentle cup captures quiet',()=>{
 for(const hole of [getHole('hello-cup')!,LEGACY_HOLES.find(h=>h.id==='hello-cup')!]){
  const replay=hole.version===2?SOLUTIONS[hole.id]:(legacySolutions as Record<string,typeof SOLUTIONS[string]>)[hole.id],sim=createSimulation(hole),feedback=createCupSkipFeedback(hole),skips=[];
  for(const command of replay.commands){sim.step(command.tick-sim.state().tick);if(command.type==='shot')sim.shoot(command.x,command.y);}
  while(sim.state().tick<replay.endTick&&sim.state().status==='rolling'){const before=sim.state(),after=sim.step();if(feedback.observe(before,after))skips.push(after.tick);}
  expect(sim.state().status).toBe('holed');expect(skips).toEqual([]);sim.dispose();
 }
});

it('starts on swept opening entry, including a grazing chord whose endpoints are outside',()=>{
 const feedback=createCupSkipFeedback(lane()),[before,after]=pair(),skip=feedback.observe(before,after)!;
 expect(skip.tick).toBeCloseTo(100.4,7);expect(skip).toMatchObject({x:4,y:5,elevation:0,radius:.36});
 expect(feedback.observe(after,state({tick:102,position:{x:3.8,y:5}}))).toBeUndefined();
 const graze=createCupSkipFeedback(lane());expect(graze.observe(state({position:{x:3.95,y:5.359}}),state({tick:101,position:{x:4.05,y:5.359}}))).toBeDefined();
 const miss=createCupSkipFeedback(lane());expect(miss.observe(state({position:{x:3.95,y:5.37}}),state({tick:101,position:{x:4.05,y:5.37}}))).toBeUndefined();
});

it('does not react to slow cup assistance, a captured ball, or a ball already inside the opening',()=>{
 const [before,after]=pair();
 for(const [a,b] of [[{...before,velocity:{x:3,y:0}},{...after,velocity:{x:3,y:0}}],[before,{...after,status:'holed' as const}],[{...before,position:{x:3.7,y:5}},{...after,position:{x:3.8,y:5}}]])expect(createCupSkipFeedback(lane()).observe(a,b)).toBeUndefined();
});

it('rejects raised, airborne, landing and steep vertical travel instead of faking a rim hit',()=>{
 for(const patch of [{elevation:2},{grounded:false},{verticalVelocity:1.2}]){const [before,after]=pair();expect(createCupSkipFeedback(lane()).observe({...before,...patch},{...after,...patch})).toBeUndefined();}
 const [before,after]=pair();expect(createCupSkipFeedback(lane()).observe({...before,grounded:false},after)).toBeUndefined();
 const high=lane();high.surfaces=high.surfaces.map(cell=>({...cell,elevation:2}));const event=createCupSkipFeedback(high).observe({...before,elevation:2},{...after,elevation:2});expect(event?.elevation).toBe(2);
 high.objects.find(p=>p.partId==='cup')!.elevation=3;expect(createCupSkipFeedback(high).observe({...before,elevation:2},{...after,elevation:2})).toBeUndefined();
});

it.each(['portal','reset','penalty','water','fall','loop','land','cat'] as SimEvent['type'][])('rejects a %s transition and clears any unfinished visual reaction',type=>{
 const feedback=createCupSkipFeedback(lane()),[before,after]=pair();expect(feedback.observe(before,after)).toBeDefined();
 expect(feedback.observe({...before,tick:101},{...after,tick:102,events:[{tick:102,type}]})).toBeUndefined();expect(feedback.active).toBeUndefined();
});

it('rejects discontinuous ticks, implausible jumps, changed strokes and recovery penalties',()=>{
 const [before,after]=pair();for(const modified of [{...after,tick:103},{...after,tick:100},{...after,position:{x:4.5,y:5}},{...after,strokes:2},{...after,penalties:1}])expect(createCupSkipFeedback(lane()).observe(before,modified)).toBeUndefined();
 const feedback=createCupSkipFeedback(lane());feedback.observe(before,after);feedback.clear();expect(feedback.active).toBeUndefined();
});

it('bounds repeated edge reactions without blocking a later separate pass',()=>{
 const feedback=createCupSkipFeedback(lane()),[before,after]=pair();expect(feedback.observe(before,after)).toBeDefined();expect(feedback.observe({...before,tick:110},{...after,tick:111})).toBeUndefined();expect(feedback.observe({...before,tick:161},{...after,tick:162})).toBeDefined();
});

it('samples a small hop and fading rim on the paused simulation clock, with stationary reduced-motion feedback',()=>{
 const [before,after]=pair(),feedback=createCupSkipFeedback(lane()),skip=feedback.observe(before,after)!;
 expect(sampleCupSkip(skip,skip.tick).hop).toBe(0);const peak=sampleCupSkip(skip,skip.tick+skip.hopTicks/2);expect(peak.hop).toBeCloseTo(.21);expect(peak.rimOpacity).toBeGreaterThan(0);expect(peak.rimScale).toBeGreaterThan(1);expect(peak.message).toBe(true);
 expect(sampleCupSkip(skip,skip.tick+skip.hopTicks/2)).toEqual(peak);expect(sampleCupSkip(skip,skip.tick+skip.hopTicks/2,true)).toMatchObject({hop:0,rimScale:1,message:true});
 expect(sampleCupSkip(skip,skip.tick+55)).toMatchObject({hop:0,rimOpacity:0,message:true});expect(sampleCupSkip(skip,skip.tick+216)).toEqual({hop:0,rimScale:1,rimOpacity:0,message:false});
 expect(sampleCupSkip(skip,skip.tick-1).message).toBe(false);expect(sampleCupSkip(undefined,0).message).toBe(false);
});

it('draws the same semantic fading rim through Canvas fallback and removes it when hidden',()=>{
 const strokes:{color:string;alpha:number;points:number[][]}[]=[],points:number[][]=[];
 const context={fillStyle:'',strokeStyle:'',globalAlpha:1,lineWidth:1,lineJoin:'',lineCap:'',setLineDash:()=>{},setTransform:()=>{},clearRect:()=>{},fillRect:()=>{},beginPath:()=>{points.length=0;},closePath:()=>{},moveTo:(x:number,y:number)=>points.push([x,y]),lineTo:(x:number,y:number)=>points.push([x,y]),fill:()=>{},stroke:()=>strokes.push({color:String(context.strokeStyle),alpha:context.globalAlpha,points:structuredClone(points)})};
 const canvas={style:{},width:0,height:0,remove:()=>{},getContext:(type:string)=>type==='2d'?context:null} as unknown as HTMLCanvasElement;
 const renderer=createCourseRenderer(lane(),{forceCanvas:true,createCanvas:()=>canvas}),scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-8,8,6,-6,.1,100);renderer.setSize(800,600);camera.position.set(4,20,15);camera.lookAt(4,0,5);
 const rim=new THREE.Mesh(new THREE.TorusGeometry(1,.055,6,32),new THREE.MeshBasicMaterial({color:'#ebc765',transparent:true,opacity:.6}));rim.userData.courseRole='cup-skip';rim.rotation.x=-Math.PI/2;rim.position.set(4,.05,5);rim.scale.setScalar(.5);scene.add(rim);renderer.render(scene,camera);
 const cue=strokes.find(draw=>draw.color==='rgb(235,199,101)');expect(cue).toBeDefined();expect(cue!.alpha).toBe(.6);expect(cue!.points).toHaveLength(32);
 strokes.length=0;rim.visible=false;renderer.render(scene,camera);expect(strokes.some(draw=>draw.color==='rgb(235,199,101)')).toBe(false);rim.geometry.dispose();rim.material.dispose();renderer.dispose();
});
