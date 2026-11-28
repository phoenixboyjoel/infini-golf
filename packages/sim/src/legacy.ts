import RAPIER from '@dimforge/rapier2d-deterministic-compat';
import {point, replaySchema, validateHole, type HoleSnapshot, type PlacedPart, type Replay, type SimEvent, type SimOptions, type SimState, type Simulation, type Vec2} from '@infini-golf/shared';
// Frozen cg1 engine: do not retune. Published version-one replays depend on it.
const PHYSICS_VERSION='rapier-deterministic-0.20.0-cg1',CATALOG_VERSION='cg1';

/** Every change to these values requires a new physics version and new golden replays. */
export const TUNING=Object.freeze({tickRate:120,dt:1/120,ballRadius:.14,maxShotSpeed:10,maxSpeed:13,cupRadius:.27,cupCaptureRadius:.23,cupCaptureSpeed:1.85,railHalfWidth:.11,settleSpeed:.065,settleTicks:24,maxStrokes:12,portalCooldownTicks:90,forceTimeoutTicks:1800,maxReplayTicks:120*1800});
let initialized=false;
let initialization:Promise<void>|undefined;
export async function initSim():Promise<void>{initialization??=RAPIER.init().then(()=>{initialized=true;});return initialization;}
// Polynomial trig uses only IEEE arithmetic, with no platform-dependent transcendental functions.
export function deterministicSin(radians:number):number {const pi=3.141592653589793;let x=((radians+pi)%(2*pi)+2*pi)%(2*pi)-pi;if(x>pi/2)x=pi-x;if(x< -pi/2)x=-pi-x;const q=x*x;return x*(1+q*(-1/6+q*(1/120+q*(-1/5040+q*(1/362880+q*(-1/39916800+q/6227020800))))));}
export function direction(degrees:number):Vec2{const a=degrees*3.141592653589793/180;return {x:deterministicSin(a+3.141592653589793/2),y:deterministicSin(a)};}
export function movingTransform(p:PlacedPart,tick:number):{x:number;y:number;rotation:number}{const speed={slow:24,medium:42,fast:66}[p.config.speed??'slow'];const rotation=p.partId==='spinner'?p.rotation+tick/120*speed:p.rotation+65*deterministicSin(tick/120*speed/38);return {x:p.x,y:p.y,rotation};}
const length=(v:Vec2)=>Math.sqrt(v.x*v.x+v.y*v.y);
const distance=(a:Vec2,b:Vec2)=>length({x:a.x-b.x,y:a.y-b.y});
const angle=(degrees:number)=>degrees*3.141592653589793/180;
export type ShotPreview={segments:Array<{start:Vec2;end:Vec2;uncertain:boolean}>};
const previewQueries=new WeakMap<Simulation,{shot:(x:number,y:number,range:number)=>ShotPreview;phases:(ticks:number)=>Record<string,{x:number;y:number;rotation:number}>}>();
/** Presentation-only casts against the actual Rapier shapes; never advances or changes a world. */
export function previewShot(simulation:Simulation,x:number,y:number,range=4):ShotPreview{return previewQueries.get(simulation)?.shot(x,y,range)??{segments:[]};}
export function previewPhases(simulation:Simulation,ticksAhead=120){return previewQueries.get(simulation)?.phases(ticksAhead)??{};}

export function createSimulation(hole:HoleSnapshot,options:SimOptions={}):Simulation {
 if(!initialized)throw Error('Call initSim before creating a simulation.');
 const validation=validateHole(hole);if(validation.errors.length)throw Error(validation.errors.join(' '));
 let world=new RAPIER.World({x:0,y:0});world.timestep=TUNING.dt;world.numSolverIterations=8;world.integrationParameters.maxCcdSubsteps=4;
 const queue=new RAPIER.EventQueue(true),parts=[...hole.objects].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const cells=new Map(hole.surfaces.map(s=>[`${s.x},${s.y}`,s.kind]));
 const colliders=new Map<number,PlacedPart>(),gates=new Map<string,InstanceType<typeof RAPIER.Collider>>(),movers=new Map<string,InstanceType<typeof RAPIER.RigidBody>>();
 const surfaces=(p:Vec2)=>cells.get(`${Math.floor(p.x)},${Math.floor(p.y)}`);
 const perks=new Set(options.perks??[]);
 const solid=(p:PlacedPart,desc:ReturnType<typeof RAPIER.ColliderDesc.cuboid>,body?:InstanceType<typeof RAPIER.RigidBody>)=>{desc.setFriction(0).setRestitution(p.partId==='bumper'||p.partId==='wedge'?1.04:.76).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);const c=world.createCollider(desc,body);colliders.set(c.handle,p);return c;};
 for(const p of parts){
  const barLength=p.config.length??(['spinner','swing'].includes(p.partId)?2.4:1);
  if(['rail','diagonal','gate'].includes(p.partId)){
   const c=solid(p,RAPIER.ColliderDesc.roundCuboid(barLength/2-.045,TUNING.railHalfWidth-.045,.045).setTranslation(p.x,p.y).setRotation(angle(p.rotation)));
   if(p.partId==='gate')gates.set(p.id,c);
  }else if(p.partId==='bumper')solid(p,RAPIER.ColliderDesc.ball(.43).setTranslation(p.x,p.y));
  else if(p.partId==='wedge'){const desc=RAPIER.ColliderDesc.convexHull(new Float32Array([-.55,-.42,.55,-.42,0,.55]));if(desc)solid(p,desc.setTranslation(p.x,p.y).setRotation(angle(p.rotation)));}
  else if(p.partId==='corner'){
   // A rounded L is two substantial rails; outside reverses the concave turn.
   const sign=p.config.variant==='outside'?-1:1;
   for(const segment of [{x:-.22,y:0,r:0},{x:0,y:sign*.22,r:90}]){const d=direction(p.rotation),x=p.x+segment.x*d.x-segment.y*d.y,y=p.y+segment.x*d.y+segment.y*d.x;solid(p,RAPIER.ColliderDesc.roundCuboid(.33,.065,.045).setTranslation(x,y).setRotation(angle(p.rotation+segment.r)));}
  }else if(p.partId==='spinner'||p.partId==='swing'){
   const body=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x,p.y).setRotation(angle(p.rotation)));
   solid(p,RAPIER.ColliderDesc.roundCuboid(barLength/2-.04,.07,.04),body);movers.set(p.id,body);
  }
 }
 const tee=point(hole,'tee'),cup=point(hole,'cup');
 const intersectsSolid=(pos:Vec2)=>[...colliders.keys()].some(handle=>world.getCollider(handle).intersectsShape(new RAPIER.Ball(TUNING.ballRadius+.025),pos,0));
 for(const p of [tee,cup])if(intersectsSolid(p)){queue.free();world.free();throw Error(`Move the ${p.partId} out of the obstacle.`);}
 for(const p of parts.filter(p=>p.partId==='portal')){const d=direction(p.rotation),exit={x:p.x+d.x*.6,y:p.y+d.y*.6};if(!surfaces(exit)||surfaces(exit)==='water'||intersectsSolid(exit)){queue.free();world.free();throw Error('Move the portal exit onto clear, dry floor.');}}
 let ball=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(tee.x,tee.y).setCcdEnabled(true).setCanSleep(false).lockRotations());
 let ballCollider=world.createCollider(RAPIER.ColliderDesc.ball(TUNING.ballRadius).setDensity(1).setFriction(0).setRestitution(.76).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),ball);
 let tick=0,phaseOffset=0,strokes=0,penalties=0,status:SimState['status']='ready',settled=0,shotTick=0,portalUntil=0,shieldUsed=false,mulliganUsed=false,disposed=false;
 let origin:Vec2={x:tee.x,y:tee.y},previousScore={strokes:0,penalties:0};
 let previousSurface=surfaces(tee);
 let preShot:{world:Uint8Array;phaseTick:number;switches:string[];shieldUsed:boolean;portalRemaining:number;events:SimEvent[]}|undefined;
 const switches=new Set<string>(),events:SimEvent[]=[],commands:Replay['commands']=[],boosts=new Set<string>();
 const emit=(type:SimEvent['type'],objectId?:string)=>{if(events.length<2048||type==='cup')events.push({tick,type,...(objectId?{objectId}:{})});};
 const stop=()=>{ball.setLinvel({x:0,y:0},true);settled=0;status=strokes>=TUNING.maxStrokes?'dnf':'ready';};
 const recover=(cause:'water'|'reset',cost=true)=>{ball.setTranslation(origin,true);ball.setLinvel({x:0,y:0},true);previousSurface=surfaces(origin);if(cost){strokes++;penalties++;emit('penalty');}portalUntil=tick+TUNING.portalCooldownTicks;emit(cause);stop();};
 const snapshot=():SimState=>({tick,position:{...ball.translation()},velocity:{...ball.linvel()},strokes,penalties,status,events:[...events],switches:[...switches].sort(),consumedPerks:[...(shieldUsed?['shield' as const]:[]),...(mulliganUsed?['mulligan' as const]:[])],movingObjects:Object.fromEntries(parts.filter(p=>movers.has(p.id)).map(p=>[p.id,movingTransform(p,tick-phaseOffset)]))});
 const inside=(p:PlacedPart,pos:Vec2,width=1,height=1)=>{const d=direction(p.config.direction??p.rotation),dx=pos.x-p.x,dy=pos.y-p.y;return Math.abs(dx*d.x+dy*d.y)<width/2&&Math.abs(-dx*d.y+dy*d.x)<height/2;};
 const exitClear=(p:Vec2)=>{if(!surfaces(p)||surfaces(p)==='water')return false;let clear=true;world.intersectionsWithShape(p,0,new RAPIER.Ball(TUNING.ballRadius+.025),c=>{if(c.handle!==ballCollider.handle&&!c.isSensor())clear=false;return clear;});return clear;};
 const advance=()=>{
  if(disposed)throw Error('Simulation disposed.');if(status==='holed'||status==='dnf')return;
  tick++;
  for(const p of parts){const body=movers.get(p.id);if(body)body.setNextKinematicRotation(angle(movingTransform(p,tick-phaseOffset).rotation));}
  let v=ball.linvel(),pos=ball.translation();
  if(status==='rolling'){
   const surface=surfaces(pos),drag={fairway:1.7,sand:5.8,rough:3.45,ice:.38,water:1.7}[surface??'fairway'];
   let actualDrag=drag;if(surface==='sand'&&perks.has('sand-saver'))actualDrag=2.2;if(surface==='ice'&&perks.has('ice-brake'))actualDrag=1.4;
   const speed=length(v),scale=Math.max(0,speed-actualDrag*TUNING.dt)/(speed||1);v={x:v.x*scale,y:v.y*scale};
   if(tick-shotTick<TUNING.forceTimeoutTicks){
    for(const p of parts){const d=direction(p.config.direction??p.rotation);
     if(p.partId==='conveyor'&&inside(p,pos)){v.x+=d.x*2.25*TUNING.dt;v.y+=d.y*2.25*TUNING.dt;}
     if(p.partId==='fan'&&inside(p,pos,2.5,2)){v.x+=d.x*2.6*TUNING.dt;v.y+=d.y*2.6*TUNING.dt;}
     if(p.partId==='boost'&&inside(p,pos)&&!boosts.has(p.id)){v.x+=d.x*3.5;v.y+=d.y*3.5;boosts.add(p.id);emit('bumper',p.id);}
    }
   }
   const speedAfter=length(v);if(speedAfter>TUNING.maxSpeed){v.x*=TUNING.maxSpeed/speedAfter;v.y*=TUNING.maxSpeed/speedAfter;}ball.setLinvel(v,true);
  }
  world.step(queue);
  // The first tee is an aim position, not a free moving-hazard completion.
  if(strokes===0&&status==='ready'){ball.setTranslation(origin,true);ball.setLinvel({x:0,y:0},true);queue.drainCollisionEvents(()=>{});return;}
  queue.drainCollisionEvents((a,b,started)=>{if(!started)return;const p=colliders.get(a===ballCollider.handle?b:b===ballCollider.handle?a:-1);if(p)emit(p.partId==='bumper'||p.partId==='wedge'?'bumper':'rail',p.id);});
  const postCollision=ball.linvel(),postSpeed=length(postCollision);if(postSpeed>TUNING.maxSpeed)ball.setLinvel({x:postCollision.x*TUNING.maxSpeed/postSpeed,y:postCollision.y*TUNING.maxSpeed/postSpeed},true);
  pos=ball.translation();v=ball.linvel();const speed=length(v);
  if(status==='ready'&&speed>TUNING.settleSpeed){status='rolling';shotTick=tick;}
  if(status!=='rolling')return;
  const floor=surfaces(pos);
  if(!floor||floor==='water'){
   const free=perks.has('shield')&&!shieldUsed;if(free)shieldUsed=true;recover('water',!free);return;
  }
  if(floor==='sand'&&previousSurface!=='sand')emit('sand');previousSurface=floor;
  for(const p of parts){
   if(p.partId==='switch'&&distance(pos,p)<.42&&!switches.has(p.id)){switches.add(p.id);emit('switch',p.id);for(const gate of parts)if(gate.partId==='gate'&&gate.config.linkId===p.id)gates.get(gate.id)?.setEnabled(false);}
   if(p.partId==='portal'&&tick>=portalUntil&&distance(pos,p)<.34){const exit=parts.find(q=>q.id===p.config.linkId&&q.partId==='portal');if(!exit)continue;const d=direction(exit.rotation),target={x:exit.x+d.x*.6,y:exit.y+d.y*.6};if(!exitClear(target))continue;const turn=direction(exit.rotation-p.rotation),newVel={x:v.x*turn.x-v.y*turn.y,y:v.x*turn.y+v.y*turn.x};ball.setTranslation(target,true);ball.setLinvel(newVel,true);portalUntil=tick+TUNING.portalCooldownTicks;emit('portal',p.id);pos=target;break;}
  }
  if(distance(pos,cup)<=TUNING.cupCaptureRadius&&speed<=TUNING.cupCaptureSpeed){ball.setTranslation({x:cup.x,y:cup.y},true);ball.setLinvel({x:0,y:0},true);status='holed';emit('cup',cup.id);return;}
  if(speed<TUNING.settleSpeed)settled++;else settled=0;
  if(settled>=TUNING.settleTicks)stop();
 };
 const shoot=(x:number,y:number)=>{
  if(disposed||status!=='ready'||strokes>=12||!Number.isInteger(x)||!Number.isInteger(y)||x*x+y*y>1000000||x*x+y*y<225)return false;
  previousScore={strokes,penalties};origin={...ball.translation()};preShot={world:world.takeSnapshot(),phaseTick:tick-phaseOffset,switches:[...switches],shieldUsed,portalRemaining:Math.max(0,portalUntil-tick),events:[...events]};commands.push({type:'shot',tick,x,y});strokes++;status='rolling';settled=0;shotTick=tick;boosts.clear();const power=perks.has('power')?1.15:1;
  ball.setLinvel({x:x/1000*TUNING.maxShotSpeed*power,y:y/1000*TUNING.maxShotSpeed*power},true);emit('shot');return true;
 };
 const reset=()=>{if(status==='holed'||status==='dnf'||disposed)return;commands.push({type:'reset',tick,x:0,y:0});recover('reset');};
 const mulligan=()=>{if(!perks.has('mulligan')||mulliganUsed||!preShot||status==='holed'||status==='dnf')return false;mulliganUsed=true;commands.push({type:'mulligan',tick,x:0,y:0});const ballHandle=ball.handle,colliderHandle=ballCollider.handle,gateHandles=[...gates].map(([id,c])=>[id,c.handle] as const),moverHandles=[...movers].map(([id,b])=>[id,b.handle] as const);world.free();world=RAPIER.World.restoreSnapshot(preShot.world);ball=world.getRigidBody(ballHandle);ballCollider=world.getCollider(colliderHandle);for(const [id,handle] of gateHandles)gates.set(id,world.getCollider(handle));for(const [id,handle] of moverHandles)movers.set(id,world.getRigidBody(handle));phaseOffset=tick-preShot.phaseTick;switches.clear();for(const id of preShot.switches)switches.add(id);shieldUsed=preShot.shieldUsed;portalUntil=tick+preShot.portalRemaining;events.splice(0,events.length,...preShot.events);strokes=previousScore.strokes;penalties=previousScore.penalties;boosts.clear();stop();emit('reset');return true;};
 const simulation:Simulation={step(ticks=1){if(!Number.isInteger(ticks)||ticks<0||ticks>216000)throw Error('Invalid simulation tick count.');for(let i=0;i<ticks;i++)advance();return snapshot();},shoot,reset,mulligan,state:snapshot,replay:()=>({physicsVersion:PHYSICS_VERSION,catalogVersion:CATALOG_VERSION,seed:options.seed??1,commands:commands.map(c=>({...c})),endTick:tick}),dispose(){if(!disposed){disposed=true;previewQueries.delete(simulation);queue.free();world.free();}}};
 previewQueries.set(simulation,{phases(ticks){return Object.fromEntries(parts.filter(p=>movers.has(p.id)).map(p=>[p.id,movingTransform(p,tick-phaseOffset+Math.max(0,Math.min(360,Math.round(ticks))))]));},shot(x,y,range){
  const magnitude=Math.hypot(x,y);if(disposed||status!=='ready'||!Number.isFinite(magnitude)||magnitude<15)return {segments:[]};
  const initialSpeed=Math.min(1000,magnitude)/1000*TUNING.maxShotSpeed*(perks.has('power')?1.15:1),firstSurface=surfaces(ball.translation());
  const drag=firstSurface==='sand'?(perks.has('sand-saver')?2.2:5.8):firstSurface==='rough'?3.45:firstSurface==='ice'?(perks.has('ice-brake')?1.4:.38):1.7;
  let remaining=Math.min(Math.max(.1,Math.min(8,range)),initialSpeed*initialSpeed/(2*drag)),start={...ball.translation()},travel={x:x/magnitude,y:y/magnitude};
  const segments:ShotPreview['segments']=[],shape=new RAPIER.Ball(TUNING.ballRadius);
  for(let leg=0;leg<2&&remaining>.02;leg++){
   let closest:ReturnType<InstanceType<typeof RAPIER.Collider>['castShape']>|null=null;
   for(const [handle,p] of colliders){if(movers.has(p.id))continue;const collider=world.getCollider(handle);if(!collider.isEnabled())continue;const hit=collider.castShape({x:0,y:0},shape,start,0,travel,0,remaining,false);if(hit&&hit.time_of_impact>.001&&(!closest||hit.time_of_impact<closest.time_of_impact))closest=hit;}
   const dist=closest?.time_of_impact??remaining,end={x:start.x+travel.x*dist,y:start.y+travel.y*dist};
   let uncertainAt=Infinity;for(let d=0;d<=dist;d+=.12){const p={x:start.x+travel.x*d,y:start.y+travel.y*d},floor=surfaces(p);if(floor!==firstSurface||floor==='water'||!floor){uncertainAt=d;break;}if(parts.some(o=>['fan','conveyor','boost','portal','switch','spinner','swing'].includes(o.partId)&&distance(p,o)<(o.partId==='fan'?1.6:movers.has(o.id)?(o.config.length??2.4)/2+.3:.65))){uncertainAt=d;break;}}
   if(uncertainAt<dist){const split={x:start.x+travel.x*uncertainAt,y:start.y+travel.y*uncertainAt};if(uncertainAt>.02)segments.push({start:{...start},end:split,uncertain:false});segments.push({start:split,end,uncertain:true});break;}
   segments.push({start:{...start},end,uncertain:false});if(!closest)break;
   const normal=closest.normal2,dot=travel.x*normal.x+travel.y*normal.y;travel={x:travel.x-2*dot*normal.x,y:travel.y-2*dot*normal.y};remaining=(remaining-dist)*.76;start={x:end.x+travel.x*.004,y:end.y+travel.y*.004};
  }
  return {segments};
 }});
 return simulation;
}

export async function verifyReplay(hole:HoleSnapshot,input:Replay,options:SimOptions={}):Promise<{valid:boolean;completed:boolean;strokes:number;penalties:number;state:SimState;error?:string}>{
 await initSim();const sim=createSimulation(hole,options);const invalid=(error:string)=>({valid:false,completed:false,strokes:sim.state().strokes,penalties:sim.state().penalties,state:sim.state(),error});
 try{
  const parsed=replaySchema.safeParse(input);if(!parsed.success)return invalid('Malformed replay or incompatible physics/catalog version.');const replay=parsed.data;
  if(replay.seed!==(options.seed??1))return invalid('Replay seed does not match the authorized attempt.');
  let previous=-1;
  for(const command of replay.commands){
   if(command.tick<previous||command.tick>replay.endTick)return invalid('Commands are not in legal tick order.');
   const state=sim.state();if(command.tick<state.tick||state.status==='holed'||state.status==='dnf')return invalid('Commands continue after the attempt ended.');
   sim.step(command.tick-state.tick);if(sim.state().tick!==command.tick)return invalid('Command follows the end of the attempt.');
   if(command.type==='shot'){if(!sim.shoot(command.x,command.y))return invalid('Shot is too weak, too strong, or taken before settling.');}
   else if(command.type==='mulligan'){if(command.x||command.y)return invalid('Mulligan cannot contain a shot vector.');if(!sim.mulligan?.())return invalid('Mulligan is unavailable in this attempt.');}
   else {if(command.x||command.y)return invalid('Reset cannot contain a shot vector.');sim.reset();}
   previous=command.tick;
  }
  sim.step(replay.endTick-sim.state().tick);const state=sim.state();if(state.tick!==replay.endTick)return invalid('Replay contains ticks after completion.');
  return {valid:true,completed:state.status==='holed',strokes:state.strokes,penalties:state.penalties,state};
 }finally{sim.dispose();}
}
