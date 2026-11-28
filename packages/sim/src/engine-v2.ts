import RAPIER from '@dimforge/rapier2d-deterministic-compat';
import {CATALOG_VERSION,PHYSICS_VERSION,point,validateHole,type HoleSnapshot,type PlacedPart,type Replay,type SimEvent,type SimOptions,type SimState,type Simulation,type Vec2} from '@infini-golf/shared';
import {direction,deterministicSin,floorAt,partElevation,movingTransform} from './terrain.ts';
export {direction,deterministicSin,floorAt,partElevation,movingTransform} from './terrain.ts';
export const TUNING=Object.freeze({tickRate:120,dt:1/120,ballRadius:.14,maxShotSpeed:10,maxSpeed:13,cupRadius:.36,cupCaptureRadius:.31,cupCaptureSpeed:2.8,cupRimRadius:.44,gravity:12,railHalfWidth:.11,settleSpeed:.065,settleTicks:24,maxStrokes:12,portalCooldownTicks:90,forceTimeoutTicks:1800,maxReplayTicks:216000,catWakeRadius:3.3,catLeashRadius:3.4,catSpeed:2.15,catSwatSpeed:5.2});
let initialized=false,initialization:Promise<void>|undefined;
export function initSim():Promise<void>{return initialization??=RAPIER.init().then(()=>{initialized=true;});}
const length=(v:Vec2)=>Math.sqrt(v.x*v.x+v.y*v.y),distance=(a:Vec2,b:Vec2)=>length({x:a.x-b.x,y:a.y-b.y}),angle=(d:number)=>d*Math.PI/180;
const vector=(v:Vec2):Vec2=>({x:v.x||0,y:v.y||0});
const facing=(x:number,y:number)=>{let best=-Infinity,result=0;for(let a=0;a<360;a+=15){const d=direction(a),score=x*d.x+y*d.y;if(score>best){best=score;result=a;}}return result;};
type Body=InstanceType<typeof RAPIER.RigidBody>;type Collider=InstanceType<typeof RAPIER.Collider>;
type Cat={x:number;y:number;rotation:number;elevation:number;behavior:'sleeping'|'chasing'|'swatting'|'returning';until:number;cooldown:number};
type LoopTravel={id:string;theta:number;entrySpeed:number};
type Moving=NonNullable<SimState['movingObjects']>;
export type ShotPreview={segments:Array<{start:Vec2;end:Vec2;uncertain:boolean}>};
const previews=new WeakMap<Simulation,{shot:(x:number,y:number,range:number)=>ShotPreview;phases:(ticks:number)=>Moving}>();
export function previewShot(sim:Simulation,x:number,y:number,range=4):ShotPreview{return previews.get(sim)?.shot(x,y,range)??{segments:[]};}
export function previewPhases(sim:Simulation,ticks=120):Moving{return previews.get(sim)?.phases(ticks)??{};}

export function createSimulation(hole:HoleSnapshot,options:SimOptions={}):Simulation{
 if(!initialized)throw Error('Call initSim before creating a simulation.');const validation=validateHole(hole);if(validation.errors.length)throw Error(validation.errors.join(' '));
 let world=new RAPIER.World({x:0,y:0});world.timestep=TUNING.dt;world.numSolverIterations=8;world.integrationParameters.maxCcdSubsteps=4;
 const queue=new RAPIER.EventQueue(true),parts=[...hole.objects].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0),perks=new Set(options.perks??[]);
 const colliders=new Map<number,PlacedPart>(),terrainColliders=new Map<number,number>(),gates=new Map<string,Collider>(),movers=new Map<string,Body>(),cats=new Map<string,Cat>();
 const base=(p:PlacedPart)=>partElevation(hole,p),floor=(p:Vec2)=>floorAt(hole,p.x,p.y),surfaces=(p:Vec2)=>floor(p)?.kind;
 const solid=(p:PlacedPart,desc:ReturnType<typeof RAPIER.ColliderDesc.cuboid>,body?:Body)=>{desc.setFriction(0).setRestitution(p.partId==='bumper'||p.partId==='wedge'?1.04:.76).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);const c=world.createCollider(desc,body);colliders.set(c.handle,p);return c;};
 for(const p of parts){const l=p.config.length??(['spinner','swing'].includes(p.partId)?2.4:1);
  if(['rail','diagonal','gate'].includes(p.partId)){const c=solid(p,RAPIER.ColliderDesc.roundCuboid(l/2-.045,TUNING.railHalfWidth-.045,.045).setTranslation(p.x,p.y).setRotation(angle(p.rotation)));if(p.partId==='gate')gates.set(p.id,c);}
  else if(p.partId==='bumper')solid(p,RAPIER.ColliderDesc.ball(.43).setTranslation(p.x,p.y));
  else if(p.partId==='wedge'){const desc=RAPIER.ColliderDesc.convexHull(new Float32Array([-.55,-.42,.55,-.42,0,.55]));if(desc)solid(p,desc.setTranslation(p.x,p.y).setRotation(angle(p.rotation)));}
  else if(p.partId==='corner'){const sign=p.config.variant==='outside'?-1:1;for(const segment of [{x:-.22,y:0,r:0},{x:0,y:sign*.22,r:90}]){const d=direction(p.rotation);solid(p,RAPIER.ColliderDesc.roundCuboid(.33,.065,.045).setTranslation(p.x+segment.x*d.x-segment.y*d.y,p.y+segment.x*d.y+segment.y*d.x).setRotation(angle(p.rotation+segment.r)));}}
  else if(p.partId==='spinner'||p.partId==='swing'){const body=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x,p.y).setRotation(angle(p.rotation)));solid(p,RAPIER.ColliderDesc.roundCuboid(l/2-.04,.07,.04),body);movers.set(p.id,body);}
  else if(p.partId==='windmill'){gates.set(p.id,solid(p,RAPIER.ColliderDesc.cuboid(.075,(p.config.width??1.8)/2).setTranslation(p.x,p.y).setRotation(angle(p.rotation))));}
  else if(p.partId==='cat'){const body=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x,p.y));solid(p,RAPIER.ColliderDesc.ball(.42),body);movers.set(p.id,body);cats.set(p.id,{x:p.x,y:p.y,rotation:p.rotation,elevation:base(p),behavior:'sleeping',until:0,cooldown:0});}
 }
 // Solid raised tile sides stop ground-level balls; their tops support landing.
 for(const cell of hole.surfaces)if((cell.elevation??0)>0){const c=world.createCollider(RAPIER.ColliderDesc.cuboid(.5,.5).setTranslation(cell.x+.5,cell.y+.5).setFriction(0).setRestitution(.45));terrainColliders.set(c.handle,cell.elevation!);}
 const tee=point(hole,'tee'),cup=point(hole,'cup');let elevation=base(tee),verticalVelocity=0,grounded=true;
 const height=(p:PlacedPart)=>p.partId==='windmill'?2.5:p.partId==='cat'?.5:p.partId==='bumper'?.38:.34;
 const atHeight=(p:PlacedPart,z:number)=>z<base(p)+height(p)&&z+TUNING.ballRadius*2>base(p)+.015;
 const intersectsSolid=(pos:Vec2,z:number)=>[...colliders].some(([handle,p])=>atHeight(p,z)&&world.getCollider(handle).intersectsShape(new RAPIER.Ball(TUNING.ballRadius+.025),pos,0));
 for(const p of [tee,cup]){const f=floor(p);if(!f||f.kind==='water'||Math.abs(base(p)-f.elevation)>.08||intersectsSolid(p,base(p))){queue.free();world.free();throw Error(`Move the ${p.partId} onto clear floor at its height.`);}}
 for(const p of parts.filter(p=>p.partId==='portal')){const d=direction(p.rotation),exit={x:p.x+d.x*.6,y:p.y+d.y*.6},f=floor(exit);if(!f||f.kind==='water'||Math.abs(f.elevation-base(p))>.2||intersectsSolid(exit,base(p))){queue.free();world.free();throw Error('Move the portal exit onto clear, dry floor at its height.');}}
 let ball=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(tee.x,tee.y).setCcdEnabled(true).setCanSleep(false).lockRotations());
 let ballCollider=world.createCollider(RAPIER.ColliderDesc.ball(TUNING.ballRadius).setDensity(1).setFriction(0).setRestitution(.76).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),ball);
 let tick=0,phaseOffset=0,strokes=0,penalties=0,status:SimState['status']='ready',settled=0,shotTick=0,portalUntil=0,loopUntil=0,shieldUsed=false,mulliganUsed=false,disposed=false;
 let origin:Vec2={x:tee.x,y:tee.y},originElevation=elevation,previousScore={strokes:0,penalties:0},previousSurface=surfaces(tee),previousRamp:string|undefined,loopTravel:LoopTravel|undefined;
 const switches=new Set<string>(),events:SimEvent[]=[],commands:Replay['commands']=[],boosts=new Set<string>(),currents=new Set<string>();
 type Saved={world:Uint8Array;phaseTick:number;switches:string[];shieldUsed:boolean;portalRemaining:number;loopRemaining:number;events:SimEvent[];elevation:number;verticalVelocity:number;grounded:boolean;cats:Array<[string,Cat]>};
 let preShot:Saved|undefined;
 const emit=(type:SimEvent['type'],objectId?:string)=>{if(events.length<2048||type==='cup')events.push({tick,type,...(objectId?{objectId}:{})});};
 const stop=()=>{ball.setLinvel({x:0,y:0},true);verticalVelocity=0;settled=0;status=strokes>=TUNING.maxStrokes?'dnf':'ready';};
 const recover=(cause:'water'|'reset'|'fall',cost=true)=>{ball.setTranslation(origin,true);ball.setLinvel({x:0,y:0},true);elevation=originElevation;verticalVelocity=0;grounded=true;loopTravel=undefined;ballCollider.setEnabled(true);previousSurface=surfaces(origin);previousRamp=undefined;if(cost){strokes++;penalties++;emit('penalty');}portalUntil=tick+TUNING.portalCooldownTicks;loopUntil=tick+180;emit(cause);stop();};
 const hazard=(cause:'water'|'fall')=>{const free=perks.has('shield')&&!shieldUsed;if(free)shieldUsed=true;recover(cause,!free);};
 const movingState=(ahead=0):Moving=>Object.fromEntries(parts.filter(p=>movers.has(p.id)||p.partId==='windmill').map(p=>{const c=cats.get(p.id);return [p.id,c?{x:c.x,y:c.y,rotation:c.rotation,elevation:c.elevation,behavior:c.behavior}:{...movingTransform(p,tick-phaseOffset+ahead),elevation:base(p)}];}));
 const snapshot=():SimState=>({tick,position:vector(ball.translation()),velocity:vector(ball.linvel()),elevation:elevation||0,verticalVelocity:verticalVelocity||0,grounded,strokes,penalties,status,events:[...events],switches:[...switches].sort(),consumedPerks:[...(shieldUsed?['shield' as const]:[]),...(mulliganUsed?['mulligan' as const]:[])],movingObjects:movingState()});
 const inside=(p:PlacedPart,pos:Vec2,width=1,depth=1,rotation=p.config.direction??p.rotation)=>{const d=direction(rotation),dx=pos.x-p.x,dy=pos.y-p.y;return Math.abs(dx*d.x+dy*d.y)<width/2&&Math.abs(-dx*d.y+dy*d.x)<depth/2;};
 const syncColliders=()=>{for(const [handle,p] of colliders){let enabled=!loopTravel&&atHeight(p,elevation);if(p.partId==='gate'&&switches.has(p.config.linkId??''))enabled=false;if(p.partId==='windmill'&&movingTransform(p,tick-phaseOffset).open)enabled=false;world.getCollider(handle).setEnabled(enabled);}for(const [handle,z] of terrainColliders)world.getCollider(handle).setEnabled(!loopTravel&&elevation+TUNING.ballRadius<z-.025);};
 const updateCats=()=>{const pos=ball.translation();for(const [id,c] of cats){const p=parts.find(p=>p.id===id)!;const dBall=distance(c,pos),sameHeight=Math.abs(elevation-c.elevation)<.45;
  if(c.behavior==='sleeping'&&status==='rolling'&&!loopTravel&&sameHeight&&dBall<TUNING.catWakeRadius&&tick>=c.cooldown){c.behavior='chasing';c.until=tick+420;emit('cat',id);}
  if(c.behavior==='chasing'&&(tick>=c.until||!sameHeight||distance(p,pos)>TUNING.catLeashRadius+1)){c.behavior='returning';}
  if(c.behavior==='swatting'&&tick>=c.until)c.behavior='returning';
  if(c.behavior==='chasing'||c.behavior==='returning'){const target=c.behavior==='chasing'?pos:p,d=distance(c,target),speed=c.behavior==='chasing'?TUNING.catSpeed:1.65;
   if(d>.04){const scale=Math.min(d,speed*TUNING.dt)/d,n={x:c.x+(target.x-c.x)*scale,y:c.y+(target.y-c.y)*scale},f=floor(n);if(f&&f.kind!=='water'&&Math.abs(f.elevation-c.elevation)<.15&&distance(n,p)<TUNING.catLeashRadius){c.x=n.x;c.y=n.y;c.elevation=f.elevation;c.rotation=facing(target.x-c.x,target.y-c.y);}else c.behavior='returning';}
   if(c.behavior==='returning'&&d<.08){c.x=p.x;c.y=p.y;c.rotation=p.rotation;c.behavior='sleeping';}
  }
  if(c.behavior==='chasing'&&sameHeight&&dBall<.72&&status==='rolling'){const d=Math.max(.01,dBall),away=dBall>.01?{x:(pos.x-c.x)/d,y:(pos.y-c.y)/d}:direction(p.rotation),v=ball.linvel();ball.setLinvel({x:v.x*.45+away.x*TUNING.catSwatSpeed,y:v.y*.45+away.y*TUNING.catSwatSpeed},true);verticalVelocity=1.7;grounded=false;c.behavior='swatting';c.until=tick+42;c.cooldown=tick+540;emit('cat',id);}
  movers.get(id)!.setNextKinematicTranslation({x:c.x,y:c.y});
 }};
 const loopStep=()=>{const travel=loopTravel!,p=parts.find(p=>p.id===travel.id)!,radius=(p.config.rise??2)/2,d=direction(p.rotation);const z=radius*(1-deterministicSin(travel.theta+Math.PI/2)),speed=Math.sqrt(Math.max(2,travel.entrySpeed*travel.entrySpeed-2*TUNING.gravity*z));travel.theta+=speed/radius*TUNING.dt;
  ball.setLinvel({x:0,y:0},true);world.step(queue);queue.drainCollisionEvents(()=>{});
  if(travel.theta>=2*Math.PI){loopTravel=undefined;loopUntil=tick+180;grounded=true;elevation=base(p);verticalVelocity=0;ball.setTranslation({x:p.x+d.x*.48,y:p.y+d.y*.48},true);ball.setLinvel({x:d.x*Math.max(1,travel.entrySpeed-.7),y:d.y*Math.max(1,travel.entrySpeed-.7)},true);ballCollider.setEnabled(true);return;}
  const sine=deterministicSin(travel.theta),cosine=deterministicSin(travel.theta+Math.PI/2);ball.setTranslation({x:p.x+d.x*radius*sine,y:p.y+d.y*radius*sine},true);ball.setLinvel({x:d.x*speed*cosine,y:d.y*speed*cosine},true);elevation=base(p)+radius*(1-cosine);verticalVelocity=speed*sine;grounded=false;
 };
 const advance=()=>{
  if(disposed)throw Error('Simulation disposed.');if(status==='holed'||status==='dnf')return;tick++;
  for(const p of parts){const body=movers.get(p.id);if(body&&p.partId!=='cat')body.setNextKinematicRotation(angle(movingTransform(p,tick-phaseOffset).rotation));}
  updateCats();syncColliders();if(loopTravel){loopStep();return;}
  let pos=ball.translation(),v=ball.linvel();const beforeFloor=floor(pos),beforeElevation=elevation;
  if(status==='rolling'){
   if(grounded){const kind=beforeFloor?.kind??'fairway';let drag={fairway:1.7,sand:5.8,rough:3.45,ice:.38,water:1.7}[kind];if(kind==='sand'&&perks.has('sand-saver'))drag=2.2;if(kind==='ice'&&perks.has('ice-brake'))drag=1.4;const speed=length(v),scale=Math.max(0,speed-drag*TUNING.dt)/(speed||1);v={x:v.x*scale,y:v.y*scale};if(beforeFloor){const slope2=beforeFloor.slopeX**2+beforeFloor.slopeY**2;v.x-=TUNING.gravity*beforeFloor.slopeX/(1+slope2)*TUNING.dt;v.y-=TUNING.gravity*beforeFloor.slopeY/(1+slope2)*TUNING.dt;verticalVelocity=v.x*beforeFloor.slopeX+v.y*beforeFloor.slopeY;}}
   if(grounded&&tick-shotTick<TUNING.forceTimeoutTicks)for(const p of parts){if(Math.abs(base(p)-elevation)>.3)continue;const d=direction(p.config.direction??p.rotation);if(p.partId==='conveyor'&&inside(p,pos)){v.x+=d.x*2.25*TUNING.dt;v.y+=d.y*2.25*TUNING.dt;}if(p.partId==='fan'&&inside(p,pos,2.5,2)){v.x+=d.x*2.6*TUNING.dt;v.y+=d.y*2.6*TUNING.dt;}if(p.partId==='boost'&&inside(p,pos)&&!boosts.has(p.id)){v.x+=d.x*3.5;v.y+=d.y*3.5;boosts.add(p.id);emit('bumper',p.id);}}
   // A shallow, passable current overlays dry floor. Deep-water tiles retain
   // their normal penalty; raised and airborne balls do not receive this force.
   if(grounded&&tick-shotTick<TUNING.forceTimeoutTicks)for(const p of parts){
    if(p.partId!=='waterfall'||Math.abs(base(p)-elevation)>.12||!inside(p,pos,p.config.length??2.5,p.config.width??1.8,p.rotation))continue;
   const flow=direction(p.rotation),push={slow:3.4,medium:4.6,fast:6}[p.config.speed??'medium'],damping=1-.7*TUNING.dt;
    v={x:v.x*damping+flow.x*push*TUNING.dt,y:v.y*damping+flow.y*push*TUNING.dt};
    if(!currents.has(p.id)){currents.add(p.id);emit('waterfall',p.id);}
   }
   const cap=length(v);if(cap>TUNING.maxSpeed)v={x:v.x*TUNING.maxSpeed/cap,y:v.y*TUNING.maxSpeed/cap};ball.setLinvel(v,true);
  }
  world.step(queue);
  if(strokes===0&&status==='ready'){ball.setTranslation(origin,true);ball.setLinvel({x:0,y:0},true);queue.drainCollisionEvents(()=>{});return;}
  queue.drainCollisionEvents((a,b,started)=>{if(!started)return;const p=colliders.get(a===ballCollider.handle?b:b===ballCollider.handle?a:-1);if(p)emit(p.partId==='cat'?'cat':p.partId==='windmill'?'windmill':p.partId==='bumper'||p.partId==='wedge'?'bumper':'rail',p.id);});
  v=ball.linvel();let speed=length(v);if(speed>TUNING.maxSpeed){v={x:v.x*TUNING.maxSpeed/speed,y:v.y*TUNING.maxSpeed/speed};ball.setLinvel(v,true);speed=TUNING.maxSpeed;}pos=ball.translation();
  if(status==='ready'&&(speed>TUNING.settleSpeed||!grounded)){status='rolling';shotTick=tick;}if(status!=='rolling')return;
  const support=floor(pos);
  if(grounded){const rise=support? support.elevation-elevation:-Infinity,allowedStep=.08+Math.abs(verticalVelocity)*TUNING.dt;
   if(support&&rise>=-.075&&rise<=allowedStep){elevation=support.elevation;if(support.kind==='water'){hazard('water');return;}}
   else{grounded=false;emit('fall');}
  }
  if(!grounded){verticalVelocity-=TUNING.gravity*TUNING.dt;elevation+=verticalVelocity*TUNING.dt;if(support&&verticalVelocity<=0&&beforeElevation>=support.elevation-.08&&elevation<=support.elevation){elevation=support.elevation;verticalVelocity=0;grounded=true;emit('land');if(support.kind==='water'){hazard('water');return;}}
   if(elevation< -3||pos.x< -2||pos.y< -2||pos.x>hole.width+2||pos.y>hole.height+2){hazard('fall');return;}
  }
  if(grounded){if(support?.kind==='sand'&&previousSurface!=='sand')emit('sand');previousSurface=support?.kind;if(support?.rampId&&support.rampId!==previousRamp)emit('ramp',support.rampId);previousRamp=support?.rampId;
   for(const p of parts){if(Math.abs(base(p)-elevation)>.25)continue;
    if(p.partId==='switch'&&distance(pos,p)<.42&&!switches.has(p.id)){switches.add(p.id);emit('switch',p.id);}
    if(p.partId==='portal'&&tick>=portalUntil&&distance(pos,p)<.34){const exit=parts.find(q=>q.id===p.config.linkId&&q.partId==='portal');if(!exit)continue;const d=direction(exit.rotation),target={x:exit.x+d.x*.6,y:exit.y+d.y*.6},f=floor(target);if(!f||f.kind==='water'||intersectsSolid(target,base(exit)))continue;const turn=direction(exit.rotation-p.rotation);ball.setTranslation(target,true);ball.setLinvel({x:v.x*turn.x-v.y*turn.y,y:v.x*turn.y+v.y*turn.x},true);elevation=base(exit);verticalVelocity=0;portalUntil=tick+TUNING.portalCooldownTicks;emit('portal',p.id);pos=target;break;}
    if(p.partId==='loop'&&tick>=loopUntil&&distance(pos,p)<.34){const d=direction(p.rotation),forward=v.x*d.x+v.y*d.y,side=Math.abs(-v.x*d.y+v.y*d.x);if(forward>.2&&side<2){const required=Math.sqrt(2*TUNING.gravity*(p.config.rise??2))+.45;loopUntil=tick+180;emit('loop',p.id);if(forward>=required){loopTravel={id:p.id,theta:0,entrySpeed:forward};ballCollider.setEnabled(false);grounded=false;return;}ball.setLinvel({x:-d.x*Math.max(.9,forward*.6),y:-d.y*Math.max(.9,forward*.6)},true);}}
   }
   const cupDistance=distance(pos,cup),cupLevel=Math.abs(elevation-base(cup))<.12;
   if(cupLevel&&((cupDistance<=TUNING.cupCaptureRadius&&speed<=TUNING.cupCaptureSpeed)||(cupDistance<=TUNING.cupRimRadius&&speed<.85))){ball.setTranslation({x:cup.x,y:cup.y},true);ball.setLinvel({x:0,y:0},true);elevation=base(cup);verticalVelocity=0;status='holed';emit('cup',cup.id);return;}
   if(cupLevel&&cupDistance<.5&&speed<2.5&&cupDistance>.01){const pull=3.8*TUNING.dt/cupDistance;ball.setLinvel({x:v.x*.985+(cup.x-pos.x)*pull,y:v.y*.985+(cup.y-pos.y)*pull},true);}
  }
  if(grounded&&speed<TUNING.settleSpeed&&Math.abs(verticalVelocity)<.1)settled++;else settled=0;if(settled>=TUNING.settleTicks)stop();
 };
 const shoot=(x:number,y:number)=>{if(disposed||status!=='ready'||!grounded||strokes>=12||!Number.isInteger(x)||!Number.isInteger(y)||x*x+y*y>1000000||x*x+y*y<225)return false;
  previousScore={strokes,penalties};origin={...ball.translation()};originElevation=elevation;preShot={world:world.takeSnapshot(),phaseTick:tick-phaseOffset,switches:[...switches],shieldUsed,portalRemaining:Math.max(0,portalUntil-tick),loopRemaining:Math.max(0,loopUntil-tick),events:[...events],elevation,verticalVelocity,grounded,cats:[...cats].map(([id,c])=>[id,{...c,until:c.until-tick,cooldown:c.cooldown-tick}])};commands.push({type:'shot',tick,x,y});strokes++;status='rolling';settled=0;shotTick=tick;boosts.clear();currents.clear();const power=perks.has('power')?1.15:1;ball.setLinvel({x:x/1000*TUNING.maxShotSpeed*power,y:y/1000*TUNING.maxShotSpeed*power},true);emit('shot');return true;};
 const reset=()=>{if(status==='holed'||status==='dnf'||disposed)return;commands.push({type:'reset',tick,x:0,y:0});recover('reset');};
 const mulligan=()=>{if(!perks.has('mulligan')||mulliganUsed||!preShot||status==='holed'||status==='dnf')return false;mulliganUsed=true;commands.push({type:'mulligan',tick,x:0,y:0});const ballHandle=ball.handle,colliderHandle=ballCollider.handle,gateHandles=[...gates].map(([id,c])=>[id,c.handle] as const),moverHandles=[...movers].map(([id,b])=>[id,b.handle] as const);world.free();world=RAPIER.World.restoreSnapshot(preShot.world);ball=world.getRigidBody(ballHandle);ballCollider=world.getCollider(colliderHandle);for(const [id,h] of gateHandles)gates.set(id,world.getCollider(h));for(const [id,h] of moverHandles)movers.set(id,world.getRigidBody(h));phaseOffset=tick-preShot.phaseTick;switches.clear();for(const id of preShot.switches)switches.add(id);shieldUsed=preShot.shieldUsed;portalUntil=tick+preShot.portalRemaining;loopUntil=tick+preShot.loopRemaining;elevation=preShot.elevation;verticalVelocity=preShot.verticalVelocity;grounded=preShot.grounded;cats.clear();for(const [id,c] of preShot.cats)cats.set(id,{...c,until:c.until+tick,cooldown:c.cooldown+tick});loopTravel=undefined;events.splice(0,events.length,...preShot.events);strokes=previousScore.strokes;penalties=previousScore.penalties;previousSurface=surfaces(ball.translation());previousRamp=floor(ball.translation())?.rampId;boosts.clear();stop();emit('reset');return true;};
 const simulation:Simulation={step(ticks=1){if(!Number.isInteger(ticks)||ticks<0||ticks>216000)throw Error('Invalid simulation tick count.');for(let i=0;i<ticks;i++)advance();return snapshot();},shoot,reset,mulligan,state:snapshot,replay:()=>({physicsVersion:PHYSICS_VERSION,catalogVersion:CATALOG_VERSION,seed:options.seed??1,commands:commands.map(c=>({...c})),endTick:tick}),dispose(){if(!disposed){disposed=true;previews.delete(simulation);queue.free();world.free();}}};
 previews.set(simulation,{phases(ahead){return movingState(Math.max(0,Math.min(360,Math.round(ahead))));},shot(x,y,range){
  const magnitude=Math.hypot(x,y);if(disposed||status!=='ready'||magnitude<15||!Number.isFinite(magnitude))return {segments:[]};const startFloor=floor(ball.translation()),speed=Math.min(1000,magnitude)/1000*TUNING.maxShotSpeed*(perks.has('power')?1.15:1),drag=startFloor?.kind==='sand'?5.8:startFloor?.kind==='rough'?3.45:startFloor?.kind==='ice'?.38:1.7;
  let remaining=Math.min(Math.max(.1,Math.min(8,range)),speed*speed/(2*drag)),start={...ball.translation()},travel={x:x/magnitude,y:y/magnitude};const segments:ShotPreview['segments']=[],shape=new RAPIER.Ball(TUNING.ballRadius);
  for(let leg=0;leg<2&&remaining>.02;leg++){let closest:ReturnType<Collider['castShape']>|null=null;for(const [handle,p] of colliders){if(movers.has(p.id)||p.partId==='windmill'||!atHeight(p,elevation)||p.partId==='gate'&&switches.has(p.config.linkId??''))continue;const c=world.getCollider(handle);const hit=c.castShape({x:0,y:0},shape,start,0,travel,0,remaining,false);if(hit&&hit.time_of_impact>.001&&(!closest||hit.time_of_impact<closest.time_of_impact))closest=hit;}
   const dist=closest?.time_of_impact??remaining,end={x:start.x+travel.x*dist,y:start.y+travel.y*dist};let uncertainAt=Infinity;for(let d=0;d<=dist;d+=.12){const q={x:start.x+travel.x*d,y:start.y+travel.y*d},f=floor(q);if(!f||f.kind!==startFloor?.kind||f.kind==='water'||Math.abs(f.elevation-elevation)>.02||f.rampId||parts.some(p=>p.partId==='waterfall'?inside(p,q,p.config.length??2.5,p.config.width??1.8,p.rotation):['fan','conveyor','boost','portal','switch','spinner','swing','windmill','loop','cat'].includes(p.partId)&&distance(q,p)<(p.partId==='cat'?TUNING.catWakeRadius:p.partId==='fan'?1.6:movers.has(p.id)?(p.config.length??2.4)/2+.3:.65))){uncertainAt=d;break;}}
   if(uncertainAt<dist){const split={x:start.x+travel.x*uncertainAt,y:start.y+travel.y*uncertainAt};if(uncertainAt>.02)segments.push({start:{...start},end:split,uncertain:false});segments.push({start:split,end,uncertain:true});break;}segments.push({start:{...start},end,uncertain:false});if(!closest)break;const normal=closest.normal2,dot=travel.x*normal.x+travel.y*normal.y;travel={x:travel.x-2*dot*normal.x,y:travel.y-2*dot*normal.y};remaining=(remaining-dist)*.76;start={x:end.x+travel.x*.004,y:end.y+travel.y*.004};
  }return {segments};
 }});
 return simulation;
}
