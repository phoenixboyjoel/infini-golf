import './camera-controls.css';
import {useEffect,useRef,useState} from 'react';
import * as THREE from 'three';
import {positionChargeBubble} from './charge-placement';
import {createCameraDrag} from './camera-drag';
import {dragPower,powerColor} from './aim';
import {RANGE_LIMITS,RANGE_TARGETS,resolveShot,sampleFlight,type RangeCommand,type RangeFlight,type RangeShot} from './range-model';
import {makeRangeWorld,disposeRangeWorld,RANGE_WORLD_BOUNDS,type RangeWorld} from './range-scene-world';
import {makeRangeRenderer,type RangeRenderer} from './range-scene-renderer';
import {easeRangeCamera,easeRangePose,rangeCameraPose,rangeBallPosition,rangeBallSpin,type RangeCameraPose} from './range-camera';
import {rangeMetersToWorld} from './range-space';
import {createSceneryAnimator} from './scenery-animation';
import {createAnimationClock} from './animation-clock';
import './range-scene.css';

export type RangeSceneProps={command:RangeCommand;aiming:boolean;flight:RangeShot|null;frame:RangeFlight|null;scores:RangeShot[];blocked:boolean;complete:boolean;cameraRotation:number;onCameraRotation:(degrees:number)=>void;topDown:boolean;zoom:number;centerToken:number;cancelToken:number;reducedMotion:boolean;quality?:string;onAim:(command:RangeCommand)=>void;onShoot:(command:RangeCommand)=>void;onCancel:()=>void;onTarget:(id:string)=>void};
type Gesture={kind:'aim'|'pan';id:number;startX:number;startY:number;lastX:number;lastY:number;moved:boolean;command:RangeCommand;valid:boolean};
type Live={update:()=>void;fit:()=>void;cancel:(notify:boolean)=>void;center:()=>void;prepareAim:()=>void};
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));

export default function RangeScene(props:RangeSceneProps){
 const host=useRef<HTMLDivElement>(null),bubble=useRef<HTMLDivElement>(null),bubbleValue=useRef<HTMLElement>(null),cameraCue=useRef<HTMLDivElement>(null),labels=useRef(new Map<string,HTMLButtonElement>()),latest=useRef(props);latest.current=props;
 const live=useRef<Live|null>(null),centerSeen=useRef(props.centerToken),[notice,setNotice]=useState(''),[error,setError]=useState('');
 useEffect(()=>{
  const element=host.current!;let world:RangeWorld,renderer:RangeRenderer,disposed=false,raf=0,width=1,height=1,localZoom=1,rotation=latest.current.cameraRotation,gesture:Gesture|null=null,shotLatch=false,pinching=false,pinchDistance=0,pinchZoom=1;
  const pointers=new Map<number,{x:number;y:number}>(),pan=new THREE.Vector3(),target=new THREE.Vector3(0,0,(RANGE_WORLD_BOUNDS.minZ+RANGE_WORLD_BOUNDS.maxZ)/2),overview=new THREE.OrthographicCamera(-35,35,25,-25,.1,300),perspective=new THREE.PerspectiveCamera(58,1,.08,300),raycaster=new THREE.Raycaster(),ground=new THREE.Plane(new THREE.Vector3(0,1,0),-.1);
  let camera:THREE.PerspectiveCamera|THREE.OrthographicCamera=perspective,pose:RangeCameraPose=rangeCameraPose(0,1,pan),previousTime=0,lastFlight:RangeShot|null=null,landing:RangeShot|null=null,landingTime=0,landingCommand:RangeCommand|null=null,lastScoreCount=latest.current.scores.length,cameraPhase:'tee'|'following'|'landing'|'returning'|'overview'='tee';
  const cleanups:(()=>void)[]=[],animationClock=createAnimationClock();let scenery:ReturnType<typeof createSceneryAnimator>|undefined;
  let cameraToolsBounds:{left:number;right:number;top:number;bottom:number}|null=null;
  const behindCameraTools=(x:number,y:number,w:number,h:number)=>!!cameraToolsBounds&&x+w/2>cameraToolsBounds.left-3&&x-w/2<cameraToolsBounds.right+3&&y>cameraToolsBounds.top-3&&y-h<cameraToolsBounds.bottom+3;
  const listen=(node:EventTarget,name:string,callback:EventListener,options?:AddEventListenerOptions)=>{node.addEventListener(name,callback,options);cleanups.push(()=>node.removeEventListener(name,callback,options));};
  const ballPosition=()=>{const p=latest.current,f=p.flight?(p.frame??sampleFlight(p.flight,0)):landing?sampleFlight(landing,landing.duration):null;return rangeBallPosition(f);};
  const project=(point:THREE.Vector3)=>{const value=point.clone().project(camera);return {x:(value.x+1)*width/2,y:(1-value.y)*height/2,visible:value.z>=-1&&value.z<=1};};
  const worldPoint=(clientX:number,clientY:number)=>{const rect=element.getBoundingClientRect();raycaster.setFromCamera(new THREE.Vector2((clientX-rect.left)/Math.max(1,rect.width)*2-1,-(clientY-rect.top)/Math.max(1,rect.height)*2+1),camera);return raycaster.ray.intersectPlane(ground,new THREE.Vector3());};
  function invalidate(){if(!disposed&&!raf&&!document.hidden)raf=requestAnimationFrame(draw);}
  function resetFollow(){landing=null;landingTime=0;cameraPhase=latest.current.topDown?'overview':'tee';pose=rangeCameraPose(rotation,(latest.current.zoom||1)*localZoom,pan);}
  function updateCamera(dt:number,snap=false){
   const p=latest.current,yaw=rotation*Math.PI/180;
   if(p.flight){if(p.flight!==lastFlight&&!p.topDown&&!p.reducedMotion){pan.set(0,0,0);pose=rangeCameraPose(rotation,(p.zoom||1)*localZoom,pan);}lastFlight=p.flight;landing=null;landingTime=0;}
   else if(lastFlight){if(p.scores.length>lastScoreCount&&!p.reducedMotion&&!p.topDown){landing=lastFlight;landingTime=0;landingCommand={...p.command};}lastFlight=null;}
   lastScoreCount=p.scores.length;
   const freshAim=!!landing&&p.aiming&&!!landingCommand&&(p.command.angle!==landingCommand.angle||p.command.power!==landingCommand.power);
   if(p.reducedMotion||p.topDown||freshAim||gesture?.kind==='aim'||!p.scores.length)landing=null;
   if(p.topDown){camera=overview;cameraPhase='overview';const center=target.clone().add(pan);overview.up.set(-Math.sin(yaw),0,-Math.cos(yaw));overview.position.copy(center).add(new THREE.Vector3(0,55,0));overview.lookAt(center);}
   else {
    camera=perspective;perspective.up.set(0,1,0);
    if(landing&&!p.blocked){landingTime+=dt;if(landingTime>=1.65)landing=null;}
    cameraPhase=p.flight&&!p.reducedMotion?'following':landing?(landingTime<.65?'landing':'returning'):'tee';
    const shot=p.reducedMotion?null:p.flight??landing,frame=shot?(p.flight?(p.frame??sampleFlight(shot,0)):sampleFlight(shot,shot.duration)):null,weight=landing?1-easeRangeCamera((landingTime-.65)/1):1;
    const desired=rangeCameraPose(rotation,(p.zoom||1)*localZoom,pan,shot,frame,weight);
    if(snap||p.reducedMotion||gesture?.kind==='aim'||freshAim){pose=desired;}else if(!p.blocked)easeRangePose(pose,desired,dt);
    perspective.position.copy(pose.position);perspective.lookAt(pose.target);
    const moving=pose.position.distanceToSquared(desired.position)+pose.target.distanceToSquared(desired.target)>1e-6;if(!p.flight&&!landing&&moving)cameraPhase='returning';
    if(!p.blocked&&(landing||moving))invalidate();
   }
   camera.updateMatrixWorld();element.dataset.cameraMode=p.topDown?'overview':'behind-ball';element.dataset.cameraPhase=cameraPhase;element.dataset.cameraPosition=camera.position.toArray().map(value=>value.toFixed(4)).join(',');element.dataset.cameraTarget=(p.topDown?target.clone().add(pan):pose.target).toArray().map(value=>value.toFixed(4)).join(',');
   const look=p.topDown?target.clone().add(pan):pose.target;for(const axis of ['x','y','z'] as const){element.setAttribute(`data-camera-${axis}`,String(camera.position[axis]));element.setAttribute(`data-camera-target-${axis}`,String(look[axis]));}
   if(cameraCue.current)cameraCue.current.hidden=p.blocked||p.complete||!['landing','returning'].includes(cameraPhase);
  }
  function fit(){
   if(disposed||!renderer)return;width=Math.max(1,element.clientWidth);height=Math.max(1,element.clientHeight);const p=latest.current,aspect=width/height;updateCamera(0,true);
   const tools=element.parentElement?.querySelector('.camera-tools')?.getBoundingClientRect(),bounds=element.getBoundingClientRect();cameraToolsBounds=tools?{left:tools.left-bounds.left,right:tools.right-bounds.left,top:tools.top-bounds.top,bottom:tools.bottom-bounds.top}:null;
   perspective.aspect=aspect;perspective.fov=width<560?64:58;perspective.updateProjectionMatrix();
   const corners:THREE.Vector3[]=[];for(const x of [RANGE_WORLD_BOUNDS.minX,RANGE_WORLD_BOUNDS.maxX])for(const y of [-.8,6])for(const z of [RANGE_WORLD_BOUNDS.minZ,RANGE_WORLD_BOUNDS.maxZ])corners.push(new THREE.Vector3(x,y,z).applyMatrix4(camera.matrixWorldInverse));
   const w=Math.max(...corners.map(v=>v.x))-Math.min(...corners.map(v=>v.x)),h=Math.max(...corners.map(v=>v.y))-Math.min(...corners.map(v=>v.y)),view=Math.max(h,w/aspect)*(width>=700&&aspect>1.5?.94:1.055);
   overview.left=-view*aspect/2;overview.right=view*aspect/2;overview.top=view/2;overview.bottom=-view/2;overview.zoom=clamp((p.zoom||1)*localZoom,.5,3.8);overview.updateProjectionMatrix();camera.updateMatrixWorld();renderer.size(width,height,p.quality==='low');element.dataset.cameraRotation=String(((rotation%360)+360)%360);invalidate();
  }
  function releaseCaptures(){for(const id of pointers.keys())try{if(element.hasPointerCapture(id))element.releasePointerCapture(id);}catch{}pointers.clear();}
  function cancel(notify:boolean){rotationDrag.cancel();const wasAim=gesture?.kind==='aim';gesture=null;pinching=false;releaseCaptures();if(bubble.current)bubble.current.hidden=true;invalidate();if(notify&&wasAim)latest.current.onCancel();}
  const rotationDrag=createCameraDrag({surface:()=>element,blocked:()=>latest.current.blocked||latest.current.complete||document.hidden,angle:()=>rotation,start:()=>{element.focus({preventScroll:true});const wasAiming=latest.current.aiming||gesture?.kind==='aim';cancel(false);if(wasAiming)latest.current.onCancel();},rotate:degrees=>{rotation=degrees;fit();},commit:degrees=>latest.current.onCameraRotation(degrees)});
  function drawingCommand(){return gesture?.kind==='aim'?gesture.command:latest.current.command;}
  function draw(now:number){
   raf=0;if(disposed||document.hidden)return;const dt=previousTime?Math.min(.05,(now-previousTime)/1000):0;previousTime=now;updateCamera(dt);const p=latest.current,command=drawingCommand(),frame=p.flight?(p.frame??sampleFlight(p.flight,0)):landing?sampleFlight(landing,landing.duration):null,position=ballPosition(),showAim=!p.blocked&&!p.complete&&!p.flight&&(p.aiming||gesture?.kind==='aim')&&command.power>0;
   const scenerySeconds=animationClock.step(now,!p.blocked);scenery?.update(scenerySeconds,p.reducedMotion);element.dataset.animationTime=scenerySeconds.toFixed(3);
   try{
    world.ball.position.copy(position);world.ball.visible=!p.complete||!!p.flight||!!landing;const bearing=(p.flight??landing)?.command.angle??0;world.ball.quaternion.setFromAxisAngle(new THREE.Vector3(-Math.cos(bearing*Math.PI/180),0,-Math.sin(bearing*Math.PI/180)),rangeBallSpin(frame));world.shadow.position.set(position.x,.108+.172*Math.max(0,1-(frame?.distance??0)/2),position.z);world.shadow.scale.setScalar(1+(frame?.z??0)/90);world.shadow.material.opacity=.28/(1+(frame?.z??0)/12);world.halo.visible=!p.complete&&!p.flight;world.halo.position.set(0,.28,0);
    const angle=command.angle*Math.PI/180;world.aim.visible=showAim;world.aim.setDirection(new THREE.Vector3(Math.sin(angle),0,-Math.cos(angle)));world.aim.setLength(.6+4*command.power/100,.34,.21);world.aim.setColor(command.power>75?powerColor(command.power/100):'#fff8dc');
    world.landing.visible=showAim;world.path.visible=showAim;world.rollPath.visible=showAim;world.firstTouch.visible=showAim;
    if(showAim){const shot=resolveShot(command);world.landing.position.set(rangeMetersToWorld(shot.landing.x),.12,-rangeMetersToWorld(shot.landing.y));world.firstTouch.position.set(rangeMetersToWorld(shot.firstLanding.x),.12,-rangeMetersToWorld(shot.firstLanding.y));const points=Array.from({length:29},(_,i)=>rangeBallPosition(sampleFlight(shot,shot.carryDuration*i/28)));world.path.geometry.setFromPoints(points);world.path.computeLineDistances();world.rollPath.geometry.setFromPoints(Array.from({length:29},(_,i)=>rangeBallPosition(sampleFlight(shot,shot.carryDuration+(shot.duration-shot.carryDuration)*i/28))));world.rollPath.computeLineDistances();}
    world.trail.forEach((dot,i)=>{const interval=frame?.phase==='roll'?.003:.012;dot.visible=!p.reducedMotion&&!!p.flight&&!!frame&&frame.phase!=='settled'&&(frame.phase!=='roll'||i<4)&&frame.progress>i*interval;if(p.flight&&frame){const f=sampleFlight(p.flight,p.flight.duration*Math.max(0,frame.progress-i*interval));dot.position.copy(rangeBallPosition(f));}});
    world.scoreMarks.forEach((mark,i)=>{const score=p.scores[i];mark.visible=!!score;if(score)mark.position.set(rangeMetersToWorld(score.landing.x),.12,-rangeMetersToWorld(score.landing.y));});world.targetRims.forEach((rim,i)=>{rim.visible=p.scores.at(-1)?.score.targetId===RANGE_TARGETS[i].id;});
    renderer.render(world,camera,{command,aiming:showAim,flight:p.flight??landing,frame,scores:p.scores,reducedMotion:p.reducedMotion,scenerySeconds});
   }catch{if(renderer.mode!=='canvas'){switchToCanvas();return;}setError('The range view could not draw. Your round is kept; reload to try again.');return;}
   const screen=project(position);element.dataset.ballX=String(screen.x);element.dataset.ballY=String(screen.y);element.dataset.aimPower=String(Math.round(showAim?command.power:0));element.dataset.aimLength=String(showAim?.6+4*command.power/100:0);element.dataset.aimValid=String(gesture?.valid??true);element.dataset.flight=p.flight?'flying':'ready';
   element.dataset.ballPhase=frame?.phase??'ready';element.dataset.ballHeight=String(frame?.z??0);element.dataset.ballDistance=String(frame?.distance??0);element.dataset.ballSpin=String(rangeBallSpin(frame));
   const forward=project(new THREE.Vector3(0,.42,-1)),teeScreen=project(new THREE.Vector3(0,.42,0)),pullLength=Math.hypot(forward.x-teeScreen.x,forward.y-teeScreen.y)||1;element.dataset.pullX=String((teeScreen.x-forward.x)/pullLength);element.dataset.pullY=String((teeScreen.y-forward.y)/pullLength);
   const charging=gesture?.kind==='aim'&&!p.blocked&&!p.flight&&!p.complete;
   const angle=command.angle*Math.PI/180,arrowStart=project(world.aim.position.clone()),arrowEnd=project(world.aim.position.clone().add(new THREE.Vector3(Math.sin(angle),0,-Math.cos(angle)).multiplyScalar(.6+4*command.power/100))),ballEdge=project(position.clone().add(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0).multiplyScalar(.25))),ballRadius=Math.max(10,Math.hypot(ballEdge.x-screen.x,ballEdge.y-screen.y));element.dataset.aimStartX=String(arrowStart.x);element.dataset.aimStartY=String(arrowStart.y);element.dataset.aimTipX=String(arrowEnd.x);element.dataset.aimTipY=String(arrowEnd.y);element.dataset.ballRadius=String(ballRadius);
   if(bubble.current){bubble.current.hidden=!charging;bubble.current.dataset.power=String(Math.round(command.power));bubble.current.dataset.warning=String(command.power>75);bubble.current.style.borderColor=command.power>75?powerColor(command.power/100):'#ffffff55';bubble.current.setAttribute('aria-valuenow',String(Math.round(command.power)));if(bubbleValue.current)bubbleValue.current.textContent=`${Math.round(command.power)}%`;if(charging)positionChargeBubble(element,bubble.current,screen,arrowStart,arrowEnd,ballRadius);}
   const occupied:{left:number;right:number;top:number;bottom:number}[]=[];
   for(const t of RANGE_TARGETS){const label=labels.current.get(t.id);if(!label)continue;const point=project(new THREE.Vector3(rangeMetersToWorld(t.x),1.15,-rangeMetersToWorld(t.y))),labelWidth=width<560?38:76,labelHeight=width<560?22:33;let y=point.y;for(let shift=0;shift<=3;shift++){y=point.y-shift*(labelHeight+3);if(!occupied.some(box=>point.x+labelWidth/2>box.left-3&&point.x-labelWidth/2<box.right+3&&y>box.top-3&&y-labelHeight<box.bottom+3))break;}label.style.left=`${point.x}px`;label.style.top=`${y}px`;label.hidden=behindCameraTools(point.x,y,labelWidth,labelHeight)||!point.visible||point.x<labelWidth/2+6||point.x>width-labelWidth/2-6||y<labelHeight+8||y>height-25;label.disabled=p.blocked||!!p.flight||p.complete;if(!label.hidden)occupied.push({left:point.x-labelWidth/2,right:point.x+labelWidth/2,top:y-labelHeight,bottom:y});}
   if(!p.blocked&&!p.reducedMotion&&scenery?.animatedCount)invalidate();
  }
  function attachRenderer(){renderer.canvas.className='range-scene-canvas';renderer.canvas.setAttribute('aria-hidden','true');element.prepend(renderer.canvas);element.dataset.renderer=renderer.mode;renderer.canvas.addEventListener('webglcontextlost',contextLost);}
  function switchToCanvas(){if(disposed||renderer.mode==='canvas')return;cancel(true);const previous=renderer;previous.canvas.removeEventListener('webglcontextlost',contextLost);previous.canvas.remove();previous.dispose();try{renderer=makeRangeRenderer(true);attachRenderer();fit();setNotice('Using a simpler view. Your round is kept.');}catch(e){setError((e as Error).message);}}
  function contextLost(event:Event){event.preventDefault();switchToCanvas();}
  function commandFromPull(g:Gesture,event:PointerEvent){const start=worldPoint(g.startX,g.startY),end=worldPoint(event.clientX,event.clientY),distance=Math.hypot(event.clientX-g.startX,event.clientY-g.startY);if(!start||!end||distance<=6)return {command:{angle:latest.current.command.angle,power:0},valid:false};const vector=start.sub(end),angle=Math.atan2(vector.x,-vector.z)*180/Math.PI,valid=Math.abs(angle)<90;return {command:{angle:clamp(angle,RANGE_LIMITS.minAngle,RANGE_LIMITS.maxAngle),power:valid?Math.round(dragPower(distance,width,height)*1000)/10:0},valid};}
  function pointerDown(event:PointerEvent){
   if(event.target instanceof Element&&event.target.closest('button'))return;if(rotationDrag.down(event))return;if(event.button!==0&&event.button!==1)return;
   if(latest.current.blocked||latest.current.complete||document.hidden)return;event.preventDefault();element.focus({preventScroll:true});if(!latest.current.flight&&(landing||cameraPhase==='returning')){resetFollow();fit();return;}pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});try{element.setPointerCapture(event.pointerId);}catch{}
   if(pointers.size>1){const wasAim=gesture?.kind==='aim';gesture=null;pinching=true;const [a,b]=[...pointers.values()];pinchDistance=Math.hypot(a.x-b.x,a.y-b.y);pinchZoom=localZoom;if(wasAim)latest.current.onCancel();invalidate();return;}
   if(pinching)return;const rect=element.getBoundingClientRect(),ball=project(ballPosition()),near=Math.hypot(event.clientX-rect.left-ball.x,event.clientY-rect.top-ball.y)<=Math.max(24,event.pointerType==='touch'?34:27),aim=near&&!latest.current.flight&&!shotLatch&&event.button===0&&!event.shiftKey;
   gesture={kind:aim?'aim':'pan',id:event.pointerId,startX:event.clientX,startY:event.clientY,lastX:event.clientX,lastY:event.clientY,moved:false,command:{...latest.current.command,power:0},valid:false};invalidate();
  }
  function pointerMove(event:PointerEvent){
   if(rotationDrag.move(event,pointers.has(event.pointerId)))return;if(!pointers.has(event.pointerId))return;pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
   if(pinching){if(pointers.size>=2){const [a,b]=[...pointers.values()];if(pinchDistance>4){localZoom=clamp(pinchZoom*Math.hypot(a.x-b.x,a.y-b.y)/pinchDistance,.65,2.6);fit();}}return;}
   if(!gesture||gesture.id!==event.pointerId)return;if(latest.current.blocked||document.hidden){cancel(true);return;}event.preventDefault();gesture.moved=gesture.moved||Math.hypot(event.clientX-gesture.startX,event.clientY-gesture.startY)>5;
   if(gesture.kind==='aim'){const next=commandFromPull(gesture,event);gesture.command=next.command;gesture.valid=next.valid;latest.current.onAim(next.command);invalidate();}
   else if(gesture.moved){const from=worldPoint(gesture.lastX,gesture.lastY),to=worldPoint(event.clientX,event.clientY);if(from&&to){pan.add(from.sub(to));pan.x=clamp(pan.x,RANGE_WORLD_BOUNDS.minX,RANGE_WORLD_BOUNDS.maxX);pan.z=clamp(pan.z,RANGE_WORLD_BOUNDS.minZ,RANGE_WORLD_BOUNDS.maxZ+14);fit();}}
   if(gesture){gesture.lastX=event.clientX;gesture.lastY=event.clientY;}
  }
  function pointerUp(event:PointerEvent){
   if(rotationDrag.up(event))return;const g=gesture;pointers.delete(event.pointerId);if(pinching){if(!pointers.size)pinching=false;try{element.releasePointerCapture(event.pointerId);}catch{}return;}if(!g||g.id!==event.pointerId)return;gesture=null;try{element.releasePointerCapture(event.pointerId);}catch{}
   const p=latest.current,cancelButton=document.querySelector('[data-range-cancel="true"]')?.getBoundingClientRect(),overCancel=!!cancelButton&&event.clientX>=cancelButton.left&&event.clientX<=cancelButton.right&&event.clientY>=cancelButton.top&&event.clientY<=cancelButton.bottom;
   if(g.kind==='aim'){const next=commandFromPull(g,event);if(p.blocked||p.complete||p.flight||document.hidden||overCancel||!next.valid||next.command.power<=0||event.clientX<0||event.clientY<0||event.clientX>innerWidth||event.clientY>innerHeight)p.onCancel();else{shotLatch=true;p.onShoot(next.command);}invalidate();return;}
   if(!g.moved&&!p.blocked&&!p.flight&&!p.complete){const point=worldPoint(event.clientX,event.clientY);if(point){const target=RANGE_TARGETS.find(t=>Math.hypot(point.x-rangeMetersToWorld(t.x),point.z+rangeMetersToWorld(t.y))<=rangeMetersToWorld(t.radius));if(target)p.onTarget(target.id);else if(point.z<0)p.onAim({angle:clamp(Math.atan2(point.x,-point.z)*180/Math.PI,RANGE_LIMITS.minAngle,RANGE_LIMITS.maxAngle),power:p.command.power});}}invalidate();
  }
  try{
   world=makeRangeWorld();scenery=createSceneryAnimator(world.scene);renderer=makeRangeRenderer();attachRenderer();fit();
   const resize=new ResizeObserver(()=>{cancel(true);fit();});resize.observe(element);cleanups.push(()=>resize.disconnect());
   listen(element,'pointerdown',pointerDown as EventListener);listen(element,'pointermove',pointerMove as EventListener);listen(element,'pointerup',pointerUp as EventListener);listen(element,'pointercancel',(()=>cancel(true)) as EventListener);listen(element,'lostpointercapture',((event:PointerEvent)=>{rotationDrag.lost(event.pointerId);if(gesture?.id===event.pointerId||pinching&&pointers.has(event.pointerId))cancel(true);}) as EventListener);
   listen(element,'wheel',((event:WheelEvent)=>{if(latest.current.blocked)return;event.preventDefault();cancel(true);localZoom=clamp(localZoom*Math.exp(-event.deltaY*.001),.65,2.6);fit();}) as EventListener,{passive:false});listen(element,'contextmenu',event=>event.preventDefault());
   listen(element,'keydown',((event:KeyboardEvent)=>{if(event.key==='Escape'&&(gesture||rotationDrag.active)){event.preventDefault();event.stopPropagation();cancel(true);}}) as EventListener);
   listen(window,'blur',()=>cancel(true));listen(document,'visibilitychange',()=>{previousTime=0;animationClock.step(performance.now(),false);if(document.hidden){cancel(true);cancelAnimationFrame(raf);raf=0;}else invalidate();});
   live.current={update:()=>{if(latest.current.flight||latest.current.complete)shotLatch=false;invalidate();},fit:()=>{rotation=latest.current.cameraRotation;fit();},cancel:notify=>{rotationDrag.cancel(false);cancel(notify);},prepareAim:()=>{if(!latest.current.flight&&(landing||cameraPhase==='returning')){resetFollow();fit();}},center:()=>{cancel(true);if(latest.current.topDown){const ball=ballPosition();pan.set(ball.x-target.x,0,ball.z-target.z);}else{pan.set(0,0,0);resetFollow();}fit();}};
  }catch(e){setError((e as Error).message||'The range could not open. Reload to try again.');}
  return()=>{disposed=true;rotationDrag.cancel(false);gesture=null;releaseCaptures();cancelAnimationFrame(raf);cleanups.forEach(clean=>clean());live.current=null;scenery?.dispose();if(renderer){renderer.canvas.removeEventListener('webglcontextlost',contextLost);renderer.canvas.remove();renderer.dispose();}if(world){world.sun.shadow.map?.dispose();disposeRangeWorld(world.scene);world.scene.clear();}};
 },[]);
 useEffect(()=>{live.current?.cancel(true);live.current?.fit();},[props.cameraRotation,props.topDown,props.zoom]);
 useEffect(()=>{live.current?.cancel(false);},[props.cancelToken]);
 useEffect(()=>{if(props.blocked||props.flight||props.complete)live.current?.cancel(true);live.current?.update();},[props.blocked,props.flight,props.complete]);
 useEffect(()=>{if(centerSeen.current===props.centerToken)return;centerSeen.current=props.centerToken;live.current?.center();},[props.centerToken]);
 useEffect(()=>{live.current?.fit();},[props.quality]);
 useEffect(()=>{live.current?.update();},[props.command,props.aiming,props.frame,props.scores,props.reducedMotion]);
 return <div className="range-scene" ref={host} data-testid="range-field" data-flight={props.flight?'flying':'ready'} tabIndex={0} aria-label="Meadow Range. Drag back from the ball and release to swing. Right-click and drag to rotate, or use Rotate view buttons. Drag empty grass to pan. Pinch or scroll to zoom.">
  <div className="range-charge-bubble" ref={bubble} role="meter" aria-label="Shot power" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0} hidden><small>POWER</small><strong ref={bubbleValue}>0%</strong></div>
  <div className="range-target-labels">{RANGE_TARGETS.map(target=><button key={target.id} ref={node=>{if(node)labels.current.set(target.id,node);else labels.current.delete(target.id);}} className="range-target-label" onClick={()=>{if(!latest.current.blocked&&!latest.current.flight&&!latest.current.complete){live.current?.prepareAim();latest.current.onTarget(target.id);}}} aria-label={`Aim toward ${target.name}, ${target.basePoints} to ${target.basePoints*3} points`}><strong>{target.name}</strong><small className="range-target-score-full">{target.basePoints}–{target.basePoints*3} pts</small><small className="range-target-score-compact" aria-hidden="true">{target.basePoints*3} pts</small></button>)}</div>
  <div ref={cameraCue} className="range-camera-cue" hidden>Tap the green to return to your ball</div>
  {notice&&<div className="range-scene-notice" role="status">{notice}</div>}{error&&<div className="range-scene-error" role="alert"><p>{error}</p><button onClick={()=>location.reload()}>Reload range</button></div>}
 </div>;
}



