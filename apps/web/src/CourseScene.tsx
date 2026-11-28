import './camera-controls.css';
import {useEffect,useRef,useState} from 'react';

import * as THREE from 'three';
import {positionChargeBubble} from './charge-placement';
import {createCameraDrag} from './camera-drag';

import {createSimulation,initSim,previewShot,previewPhases,floorAt} from '@infini-golf/sim';

import {COSMETICS} from '@infini-golf/content';

import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

import {quantizeShot,replaySchema,sceneryPlacementIssue,sceneryFootprint,LEGACY_PHYSICS_VERSION,LEGACY_CATALOG_VERSION,CATALOG_VERSION,type SceneryPlacement,type Replay,type HoleSnapshot,type PartId,type PlacedPart,type Profile,type SimState,type Simulation,type SimOptions} from '@infini-golf/shared';

import {buildBoard,mat,ring,isSharedMaterial,placementGhost,sceneryPlacementGhost,colorPlacementGhost,courseSceneryBaseY,COURSE_GARDEN_Y} from './geometry';
import {createSceneryAnimator} from './scenery-animation';
import {createBallFeedback,type BallFeedback} from './ball-feedback';
import {createAnimationClock} from './animation-clock';

import {GROUND,brushCells,partElevation,placementFeedback,type PlacementFeedback} from './editor-model';

import {sound,unlockAudio} from './audio';

import {dragPower as pullPower,powerColor} from './aim';

import {createCupSkipFeedback,sampleCupSkip} from './cup-skip';

import {createCourseRenderer,type CourseRenderer} from './course-renderer';

/** Release resources owned by this scene; the bounded palette is deliberately shared. */

export function disposeSceneTree(root:THREE.Object3D){const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>();root.traverse(object=>{const drawable=object as THREE.Mesh;if(drawable instanceof THREE.InstancedMesh)drawable.dispose();if(drawable.geometry)geometries.add(drawable.geometry);for(const material of Array.isArray(drawable.material)?drawable.material:drawable.material?[drawable.material]:[]){if(isSharedMaterial(material))continue;materials.add(material);for(const value of Object.values(material))if(value instanceof THREE.Texture)textures.add(value);}});for(const geometry of geometries)geometry.dispose();for(const texture of textures){texture.dispose();const bitmap=texture.source?.data as {close?:()=>void}|undefined;if(typeof bitmap?.close==='function')bitmap.close();}for(const material of materials)material.dispose();}

/** Reconstruct a checkpoint through the same commands as server verification; never install client state. */

export function restoreSceneReplay(sim:Simulation,hole:HoleSnapshot,input:Replay):SimState{

 const fail=(reason:string):never=>{throw Error(`Your saved round could not be restored. ${reason} Reload to retry; your server checkpoint is kept.`);};

 const parsed=replaySchema.safeParse(input);if(!parsed.success)return fail('The saved commands are malformed.');const replay=parsed.data,initial=sim.replay();

 if(initial.endTick!==0||initial.commands.length)return fail('The round has already started.');

 if(replay.physicsVersion!==hole.physicsVersion||replay.catalogVersion!==hole.catalogVersion)return fail('The saved round belongs to a different course version.');

 if((replay.physicsVersion===LEGACY_PHYSICS_VERSION?LEGACY_CATALOG_VERSION:CATALOG_VERSION)!==replay.catalogVersion)return fail('The saved physics and catalog versions do not match.');

 if(replay.seed!==initial.seed)return fail('The saved round has a different authorized seed.');

 let previous=-1;

 for(const command of replay.commands){

  if(command.tick<previous||command.tick>replay.endTick)return fail('The saved commands are out of order.');

  const state=sim.state();if(command.tick<state.tick||state.status==='holed'||state.status==='dnf')return fail('A saved command follows the end of the round.');

  sim.step(command.tick-state.tick);if(sim.state().tick!==command.tick)return fail('A saved command follows the end of the round.');

  if(command.type==='shot'){if(!sim.shoot(command.x,command.y))return fail('A saved shot cannot be played from this position.');}

  else if(command.type==='mulligan'){if(command.x||command.y||!sim.mulligan?.())return fail('A saved mulligan is unavailable.');}

  else{if(command.x||command.y)return fail('A saved reset contains a shot vector.');sim.reset();}

  previous=command.tick;

 }

 sim.step(replay.endTick-sim.state().tick);const restored=sim.state();if(restored.tick!==replay.endTick)return fail('The saved clock continues after the round ended.');

 return restored;

}

export type EditorSceneInteraction={tool:'select'|'place'|'erase';placement?:PlacedPart;sceneryPlacement?:SceneryPlacement;disabled?:boolean;onMove:(id:string,x:number,y:number)=>void;onPlaceScenery?:(x:number,y:number)=>void;onMoveScenery?:(id:string,x:number,y:number)=>void;onSelectScenery?:(id:string)=>void;onPaint:(cells:{x:number;y:number}[],erase:boolean)=>void;onPreview:(feedback:PlacementFeedback|undefined)=>void;onCancel:()=>void};

/** Explicit field edits own the preview once; later pointer motion is left alone.
 * This is independent of the geometry cache, whose key intentionally omits X/Y. */
export function createSceneryPreviewSync(present:(placement:SceneryPlacement)=>void){
 let previous='';
 return (placement?:SceneryPlacement)=>{
  if(!placement){previous='';return;}
  const key=JSON.stringify([placement.id,placement.assetId,placement.x,placement.y,placement.rotation,placement.scale]);
  if(key===previous)return;previous=key;present(placement);
 };
}

/** Browser reflow can dispatch pointermove without the user moving the pointer. */
export function createPointerMotionTracker(){
 const positions=new Map<number,{x:number;y:number}>();
 return (event:{pointerId:number;clientX:number;clientY:number})=>{const previous=positions.get(event.pointerId);positions.set(event.pointerId,{x:event.clientX,y:event.clientY});return !!previous&&Math.hypot(event.clientX-previous.x,event.clientY-previous.y)>.01;};
}
/** Pick the same support plane that will carry the scenery after placement. */
export function projectSceneryPointer(hole:HoleSnapshot,placement:SceneryPlacement,project:(height:number)=>THREE.Vector3){
 let point=project(courseSceneryBaseY(hole,placement));
 for(let i=0;i<3;i++){const next=courseSceneryBaseY(hole,{...placement,x:Math.round(point.x*4)/4,y:Math.round(point.z*4)/4});if(Math.abs(next-point.y)<.0001)break;point=project(next);}
 return point;
}

export type CourseSceneProps={editor?:EditorSceneInteraction;hole:HoleSnapshot;mode:'play'|'edit'|'inspect';resumeReplay?:Replay;onReady?:(sim:Simulation)=>void;onState?:(state:SimState)=>void;onComplete?:(sim:Simulation)=>void;onSelect?:(id:string)=>void;onPlace?:(x:number,y:number)=>void;selectedId?:string;selectedSceneryId?:string;selectedPart?:PartId;topDown?:boolean;cameraRotation?:number;onCameraRotation?:(degrees:number)=>void;profile?:Profile;aim?:{x:number;y:number};onAim?:(power:number)=>void;onCancelAim?:()=>void;centerToken?:number;buildElevation?:number;zoom?:number;options?:SimOptions;paused?:boolean;inputBlocked?:boolean;strokeBudget?:number;reducedMotion?:boolean;quality?:string;onPhasePreview?:()=>Promise<void>};

export default function CourseScene(props:CourseSceneProps){const cupFeedback=useRef<HTMLDivElement>(null);const chargeBubble=useRef<HTMLDivElement>(null),chargeValue=useRef<HTMLElement>(null);const cameraMemory=useRef<{key:string;zoom:number;pan:THREE.Vector3}|undefined>(undefined);const [aiming,setAiming]=useState(false);const cancelButton=useRef<HTMLButtonElement>(null);const powerHud=useRef<HTMLDivElement>(null),powerValue=useRef<HTMLElement>(null),powerLabel=useRef<HTMLElement>(null),powerFill=useRef<HTMLSpanElement>(null);const host=useRef<HTMLDivElement>(null),latest=useRef(props);latest.current=props;const [error,setError]=useState(''),[notice,setNotice]=useState(''),[loading,setLoading]=useState(true),[phaseUsed,setPhaseUsed]=useState(false),[phaseActive,setPhaseActive]=useState(false);const phaseUntil=useRef(0);const live=useRef<{camera:THREE.OrthographicCamera;fit:()=>void;applyQuality:()=>void;cancelAim:()=>void;centerBall:()=>void}|null>(null);

useEffect(()=>{live.current?.cancelAim();live.current?.fit();},[props.topDown,props.zoom,props.cameraRotation]);

useEffect(()=>{live.current?.applyQuality();},[props.quality]);

useEffect(()=>{live.current?.centerBall();},[props.centerToken]);

const noticeElement=useRef<HTMLDivElement>(null);
useEffect(()=>{
 const element=noticeElement.current,container=host.current;
 if(!element||!container){container?.style.removeProperty('--scene-notice-height');return;}
 // Width, zoom and font changes can wrap the notice. Keep transient cup
 // feedback above its real height rather than assuming a single text line.
 const measure=()=>container.style.setProperty('--scene-notice-height',`${Math.ceil(element.getBoundingClientRect().height)}px`);
 measure();const observer=new ResizeObserver(measure);observer.observe(element);
 return()=>{observer.disconnect();container.style.removeProperty('--scene-notice-height');};
},[notice]);

useEffect(()=>{let disposed=false,cleaned=false,renderer:CourseRenderer|undefined,sim:Simulation|undefined,scene:THREE.Scene|undefined,resize:ResizeObserver|undefined,sun:THREE.DirectionalLight|undefined,frame=0,ballFeedback:BallFeedback|undefined,scenery:ReturnType<typeof createSceneryAnimator>|undefined;const animationClock=createAnimationClock(),listeners:Array<()=>void>=[],abort=new AbortController();setLoading(true);setError('');setNotice('');

setPhaseUsed(false);setPhaseActive(false);setAiming(false);phaseUntil.current=0;if(cupFeedback.current)cupFeedback.current.hidden=true;

const clean=()=>{if(cleaned)return;cleaned=true;abort.abort();cancelAnimationFrame(frame);resize?.disconnect();for(const remove of listeners)remove();scenery?.dispose();ballFeedback?.dispose();if(scene)disposeSceneTree(scene);sun?.shadow.map?.dispose();sun?.shadow.mapPass?.dispose();renderer?.renderLists.dispose();renderer?.dispose();renderer?.forceContextLoss();sim?.dispose();renderer?.domElement.remove();live.current=null;};

void (async()=>{if(props.mode==='play')await initSim();if(disposed||cleaned)return;const el=host.current!;renderer=createCourseRenderer(props.hole);el.dataset.renderer=renderer.mode;if(renderer.mode==='canvas')setNotice('Compatibility view · same game, simpler graphics.');

let r=renderer;r.setPixelRatio(Math.min(devicePixelRatio,props.quality==='low'?1:1.75));r.shadowMap.enabled=r.mode==='webgl'&&props.quality!=='low';r.shadowMap.type=THREE.PCFShadowMap;r.outputColorSpace=THREE.SRGBColorSpace;r.setClearColor('#e7eadb',0);r.domElement.setAttribute('aria-label',props.mode==='play'?'Miniature golf course. Drag back from the ball to putt. Right-click and drag to rotate, or use Rotate view buttons.':'Course builder canvas. Right-click and drag to rotate. Use the object list for keyboard editing.');r.domElement.setAttribute('role','img');r.domElement.tabIndex=0;el.appendChild(r.domElement);

scene=new THREE.Scene();const currentScene=scene;const camera=new THREE.OrthographicCamera(-8,8,6,-6,.1,150);const target=new THREE.Vector3(props.hole.width/2,0,props.hole.height/2);const cameraKey=props.mode+':'+props.hole.id,savedCamera=cameraMemory.current?.key===cameraKey?cameraMemory.current:undefined;let rotation=props.cameraRotation??0,zoom=savedCamera?.zoom??1,pan=savedCamera?.pan.clone()??new THREE.Vector3();const large=props.hole.width>18||props.hole.height>18;const startTee=props.hole.objects.find(p=>p.partId==='tee');if(!savedCamera&&large&&props.mode==='play'&&startTee)pan.set(startTee.x-target.x,0,startTee.y-target.z);const boundPan=()=>{pan.x=THREE.MathUtils.clamp(pan.x,-props.hole.width*.65,props.hole.width*.65);pan.z=THREE.MathUtils.clamp(pan.z,-props.hole.height*.65,props.hole.height*.65);};

const ambient=new THREE.HemisphereLight('#fff5df','#819475',1.8);scene.add(ambient);sun=new THREE.DirectionalLight('#fff5e0',2.2);const sunlight=sun;sun.position.set(-5,18,8);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-20;sun.shadow.camera.right=30;sun.shadow.camera.top=25;sun.shadow.camera.bottom=-20;sun.shadow.normalBias=.035;sun.shadow.bias=-.0001;scene.add(sun);

const ground=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.ShadowMaterial({opacity:.12}));ground.rotation.x=-Math.PI/2;ground.position.y=COURSE_GARDEN_Y;ground.receiveShadow=true;scene.add(ground);

const board=buildBoard(props.hole,props.mode==='edit');scene.add(board);scenery=createSceneryAnimator(board);const dressingBounds=new THREE.Box3();for(const child of board.children)if(child.userData.sceneryAsset)dressingBounds.union(new THREE.Box3().setFromObject(child));

if(props.hole.objects.some(p=>p.styleId?.startsWith('asset-'))){void fetch('/api/styles',{signal:abort.signal}).then(r=>r.json()).then(async(data:any)=>{for(const p of props.hole.objects){if(disposed||cleaned)return;const style=data.styles?.find((s:any)=>s.id===p.styleId);if(!style?.assetUrl?.startsWith('/api/assets/'))continue;try{const model=await new GLTFLoader().loadAsync(style.assetUrl);if(disposed||cleaned){disposeSceneTree(model.scene);return;}const parent=board.children.find(o=>o.userData.partId===p.id);if(parent){model.scene.traverse(o=>{if(o instanceof THREE.Mesh){o.castShadow=true;o.receiveShadow=true;}});for(const child of parent.children)child.visible=false;if(p.partId==='gate')model.scene.userData.gate=true;parent.add(model.scene);}else disposeSceneTree(model.scene);}catch{if(!disposed&&!cleaned)setNotice('A style could not load. Its ordinary part remains playable.');}}}).catch(()=>{});}

const cupSkip=createCupSkipFeedback(props.hole);let cupSkipCount=0;el.dataset.cupSkipCount='0';el.dataset.cupFeedback='none';

const cupRim=new THREE.Mesh(new THREE.TorusGeometry(1,.055,6,48),new THREE.MeshBasicMaterial({color:'#ebc765',transparent:true,opacity:0,depthWrite:false}));cupRim.rotation.x=-Math.PI/2;cupRim.userData.courseRole='cup-skip';cupRim.visible=false;scene.add(cupRim);

const ballMaterial=new THREE.MeshStandardMaterial({color:'#fffdf2',roughness:.26,metalness:.05});const ball=new THREE.Mesh(new THREE.SphereGeometry(.145,24,16),ballMaterial);ball.userData.courseRole='ball';ball.castShadow=true;scene.add(ball);const stripe=new THREE.Mesh(new THREE.TorusGeometry(.144,.012,6,28),mat('#d6ddd2'));ball.add(stripe);

const shadow=new THREE.Mesh(new THREE.CircleGeometry(.19,24),new THREE.MeshBasicMaterial({color:'#254832',transparent:true,opacity:.22,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.041;scene.add(shadow);

const ballHalo=ring(.24,.018,'#fffce7');ballHalo.userData.courseRole='ball-halo';ballHalo.position.y=.065;scene.add(ballHalo);

const aim=new THREE.ArrowHelper(new THREE.Vector3(1,0,0),new THREE.Vector3(),1,'#fff8d9',.32,.2);aim.userData.courseRole='aim';aim.visible=false;scene.add(aim);

const previewSolid=new THREE.LineBasicMaterial({color:'#fffbe7',transparent:true,opacity:.95,depthTest:false}),previewDashed=new THREE.LineDashedMaterial({color:'#ebc765',transparent:true,opacity:.95,dashSize:.13,gapSize:.09,depthTest:false});

const aimLines=Array.from({length:3},()=>{const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(6),3));const solid=new THREE.Line(geometry,previewSolid),dashed=new THREE.Line(geometry,previewDashed);solid.userData.courseRole='aim-line';dashed.userData.courseRole='aim-line';solid.visible=false;dashed.visible=false;solid.renderOrder=20;dashed.renderOrder=20;currentScene.add(solid,dashed);return {solid,dashed,geometry};});

const phaseGhosts=new Map<string,THREE.Mesh>();for(const part of props.hole.objects.filter(p=>p.partId==='spinner'||p.partId==='swing')){const ghost=new THREE.Mesh(new THREE.BoxGeometry(part.config.length??2.4,.16,.22),new THREE.MeshStandardMaterial({color:'#79d9eb',transparent:true,opacity:.48,depthWrite:false}));ghost.userData.courseRole='phase';ghost.position.set(part.x,.5,part.y);ghost.visible=false;scene.add(ghost);phaseGhosts.set(part.id,ghost);}

const selection=ring(.52,.035,'#ffe598');selection.userData.courseRole='selection';selection.position.y=.37;selection.visible=false;scene.add(selection);

const fit=()=>{if(!el.clientWidth||!el.clientHeight)return;const aspect=el.clientWidth/el.clientHeight;r.setSize(el.clientWidth,el.clientHeight);const top=latest.current.topDown,yaw=rotation*Math.PI/180;el.dataset.cameraRotation=String((rotation%360+360)%360);camera.up.set(top?-Math.sin(yaw):0,top?0:1,top?-Math.cos(yaw):0);camera.position.copy(target).add(top?new THREE.Vector3(0,28,0):new THREE.Vector3(15*(Math.cos(yaw)+Math.sin(yaw)),24,15*(Math.cos(yaw)-Math.sin(yaw))));camera.lookAt(target);camera.updateMatrixWorld();const box=new THREE.Box3(new THREE.Vector3(-1.6,-.7,-1.5),new THREE.Vector3(props.hole.width+1.6,Math.max(1.8,...props.hole.surfaces.map(s=>(s.elevation??0)+1)),props.hole.height+1.4));box.union(dressingBounds);const corners=[];for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])corners.push(new THREE.Vector3(x,y,z).applyMatrix4(camera.matrixWorldInverse));const width=Math.max(...corners.map(p=>p.x))-Math.min(...corners.map(p=>p.x));const height=Math.max(...corners.map(p=>p.y))-Math.min(...corners.map(p=>p.y));const fullViewH=Math.max(height,width/aspect)*.9,viewH=large&&props.mode==='play'?Math.min(fullViewH,14):fullViewH;camera.left=-viewH*aspect/2;camera.right=viewH*aspect/2;camera.top=viewH/2;camera.bottom=-viewH/2;camera.zoom=(latest.current.zoom||1)*zoom;camera.position.add(pan);camera.updateProjectionMatrix();camera.updateMatrixWorld();cameraMemory.current={key:cameraKey,zoom,pan:pan.clone()};};const applyQuality=()=>{const low=latest.current.quality==='low'||r.mode!=='webgl';r.setPixelRatio(Math.min(devicePixelRatio,low?1:1.75));r.shadowMap.enabled=!low;sunlight.castShadow=!low;if(low){sunlight.shadow.map?.dispose();sunlight.shadow.map=null;}r.shadowMap.needsUpdate=true;currentScene.traverse(o=>{const m=(o as THREE.Mesh).material;for(const material of Array.isArray(m)?m:m?[m]:[])material.needsUpdate=true;});fit();};live.current={camera,fit:()=>{rotation=latest.current.cameraRotation??0;fit();},applyQuality,cancelAim:()=>{},centerBall:()=>{const pos=sim?.state().position||startTee;if(pos){pan.set(pos.x-target.x,0,pos.y-target.z);boundPan();fit();}}};resize=new ResizeObserver(fit);resize.observe(el);applyQuality();

if(props.mode==='play'){sim=createSimulation(props.hole,props.options);if(props.resumeReplay)restoreSceneReplay(sim,props.hole,props.resumeReplay);latest.current.onReady?.(sim);latest.current.onState?.(sim.state());if(props.resumeReplay&&large)live.current?.centerBall();}const tee=props.hole.objects.find(p=>p.partId==='tee');const previewState:SimState={tick:0,position:{x:tee?.x??props.hole.width/2,y:tee?.y??props.hole.height/2},velocity:{x:0,y:0},strokes:0,penalties:0,status:'ready',events:[],switches:[]};const readState=()=>sim?.state()??previewState;ball.visible=!!tee;shadow.visible=!!tee;const ray=new THREE.Raycaster(),plane=new THREE.Plane(new THREE.Vector3(0,1,0),0),mouse=new THREE.Vector2();let drag:THREE.Vector3|undefined,dragPoint:THREE.Vector3|undefined,grab:{x:number;y:number}|undefined,panGrab:{x:number;y:number}|undefined,power=0;let pinching=false,pinchStart=0,pinchZoom=1,pinchCenter:{x:number;y:number}|undefined;const pointers=new Map<number,{x:number;y:number}>();

const world=(x:number,y:number,elevation=0)=>{plane.constant=-elevation;const rect=el.getBoundingClientRect();mouse.set((x-rect.left)/rect.width*2-1,-(y-rect.top)/rect.height*2+1);ray.setFromCamera(mouse,camera);const v=new THREE.Vector3();ray.ray.intersectPlane(plane,v);return v;};

type EditGesture={kind:'place'|'move'|'paint'|'erase'|'erase-object'|'place-scenery'|'move-scenery'|'erase-scenery';part?:PlacedPart;scenery?:SceneryPlacement;id?:string;start:{x:number;y:number};anchor:THREE.Vector3;cells:Map<string,{x:number;y:number}>;last:{x:number;y:number};moved:boolean};

let editGesture:EditGesture|undefined,editGhost:THREE.Group|undefined,ghostKey='',editPointer:{x:number;y:number}|undefined,lastFeedback='',editFeedback:PlacementFeedback|undefined;

const brushPreview=new THREE.Group();brushPreview.userData.courseRole='brush';brushPreview.visible=false;currentScene.add(brushPreview);

const feedback=(value:PlacementFeedback|undefined)=>{editFeedback=value;const key=JSON.stringify(value);if(key!==lastFeedback){lastFeedback=key;latest.current.editor?.onPreview(value);}if(value){el.dataset.previewX=String(value.x);el.dataset.previewY=String(value.y);el.dataset.previewValid=String(value.valid);}else{delete el.dataset.previewX;delete el.dataset.previewY;delete el.dataset.previewValid;}};

const clearBrush=()=>{for(const child of [...brushPreview.children]){brushPreview.remove(child);disposeSceneTree(child);}brushPreview.visible=false;};

const discardEdit=()=>{if(editGesture?.id){const original=board.children.find(o=>editGesture!.scenery?o.userData.sceneryId===editGesture!.id:o.userData.partId===editGesture!.id);if(original)original.visible=true;}editGesture=undefined;clearBrush();if(editGhost)editGhost.visible=false;};

const ghostAt=(template:PlacedPart,x:number,y:number,movingId?:string)=>{const value=placementFeedback(props.hole,{...template,x,y},movingId),key=JSON.stringify({...template,x:0,y:0});if(key!==ghostKey||!editGhost){if(editGhost){currentScene.remove(editGhost);disposeSceneTree(editGhost);}editGhost=placementGhost(template);currentScene.add(editGhost);ghostKey=key;}const ground=GROUND.has(template.partId);editGhost.position.set(value.x+(ground?.5:0),value.elevation,value.y+(ground?.5:0));editGhost.visible=true;colorPlacementGhost(editGhost,value.valid);feedback(value);return value;};

const sceneryGhostAt=(template:SceneryPlacement,x:number,y:number,movingId?:string)=>{const candidate={...template,x:Math.round(x*4)/4,y:Math.round(y*4)/4},issue=!movingId&&(props.hole.scenery?.length??0)>=48?'Use at most 48 scenery pieces. Remove one first.':sceneryPlacementIssue(props.hole,candidate,movingId),value:PlacementFeedback={x:candidate.x,y:candidate.y,elevation:0,valid:!issue,reason:issue??(movingId?'Release to move this scenery.':'Release to place scenery off the fairway.')},key='scenery:'+JSON.stringify({...template,x:0,y:0});if(key!==ghostKey||!editGhost){if(editGhost){currentScene.remove(editGhost);disposeSceneTree(editGhost);}editGhost=sceneryPlacementGhost(template);currentScene.add(editGhost);ghostKey=key;}editGhost.position.set(value.x,courseSceneryBaseY(props.hole,candidate),value.y);editGhost.visible=true;colorPlacementGhost(editGhost,value.valid);feedback(value);return value;};

const sceneryWorld=(x:number,y:number,placement:SceneryPlacement)=>projectSceneryPointer(props.hole,placement,height=>world(x,y,height));

const syncSceneryTemplate=createSceneryPreviewSync(template=>sceneryGhostAt(template,template.x,template.y));

const pickEditable=(x:number,y:number):{part?:PlacedPart;scenery?:SceneryPlacement}|undefined=>{world(x,y,latest.current.buildElevation??0);const hits=ray.intersectObjects(board.children.filter(o=>o.userData.partId||o.userData.sceneryId),true);for(const hit of hits){let node:THREE.Object3D|null=hit.object;while(node&&node.parent!==board)node=node.parent;if(node?.userData.partId)return {part:props.hole.objects.find(p=>p.id===node!.userData.partId)};if(node?.userData.sceneryId)return {scenery:props.hole.scenery?.find(p=>p.id===node!.userData.sceneryId)};}const rect=el.getBoundingClientRect(),distance=(x:number,y:number,z:number)=>{const pos=new THREE.Vector3(x,y,z).project(camera);return Math.hypot((pos.x+1)*rect.width/2+rect.left-editPointer!.x,(1-pos.y)*rect.height/2+rect.top-editPointer!.y);};return [...props.hole.objects.map(p=>({part:p,d:distance(p.x,partElevation(props.hole,p)+.15,p.y)})),...(props.hole.scenery??[]).map(p=>({scenery:p,d:distance(p.x,courseSceneryBaseY(props.hole,p)+.2,p.y)}))].filter(v=>v.d<20).sort((a,b)=>a.d-b.d)[0];};

const extendBrush=(point:{x:number;y:number})=>{if(!editGesture)return;for(const cell of brushCells(editGesture.last,point)){const key=cell.x+','+cell.y;if(cell.x<0||cell.y<0||cell.x>=props.hole.width||cell.y>=props.hole.height||editGesture.cells.has(key))continue;editGesture.cells.set(key,cell);const erase=editGesture.kind==='erase',height=erase?(floorAt(props.hole,cell.x+.5,cell.y+.5)?.elevation??0):latest.current.buildElevation??0;const tile=new THREE.Mesh(new THREE.BoxGeometry(.96,.035,.96),new THREE.MeshBasicMaterial({color:erase?'#df7d63':'#6ee3b3',transparent:true,opacity:.65,depthWrite:false}));tile.position.set(cell.x+.5,height+.07,cell.y+.5);brushPreview.add(tile);}editGesture.last=point;brushPreview.visible=true;if(editGhost)editGhost.visible=false;feedback({x:Math.floor(point.x),y:Math.floor(point.y),elevation:latest.current.buildElevation??0,valid:point.x>=0&&point.y>=0&&point.x<props.hole.width&&point.y<props.hole.height,reason:`${editGesture.cells.size} squares · release to ${editGesture.kind==='erase'?'erase':'paint'} · one Undo restores all.`});};

const editDown=(e:PointerEvent)=>{const editor=latest.current.editor;if(!editor||editor.disabled)return;editPointer={x:e.clientX,y:e.clientY};const picked=editor.tool!=='place'?pickEditable(e.clientX,e.clientY):undefined,hit=picked?.part,sceneryHit=picked?.scenery,level=sceneryHit?courseSceneryBaseY(props.hole,sceneryHit):editor.sceneryPlacement?courseSceneryBaseY(props.hole,editor.sceneryPlacement):hit?partElevation(props.hole,hit):latest.current.buildElevation??0,point=editor.sceneryPlacement?sceneryWorld(e.clientX,e.clientY,editor.sceneryPlacement):world(e.clientX,e.clientY,level);const kind:EditGesture['kind']|undefined=editor.tool==='erase'?(sceneryHit?'erase-scenery':hit?'erase-object':'erase'):editor.tool==='place'?(editor.sceneryPlacement?'place-scenery':editor.placement&&GROUND.has(editor.placement.partId)?'paint':'place'):sceneryHit?'move-scenery':hit?'move':undefined;if(!kind){feedback(undefined);return;}editGesture={kind,part:hit??editor.placement,scenery:sceneryHit??editor.sceneryPlacement,id:sceneryHit?.id??hit?.id,start:{x:e.clientX,y:e.clientY},anchor:point.clone(),cells:new Map(),last:{x:point.x,y:point.z},moved:false};if(kind==='move'&&hit){latest.current.onSelect?.(hit.id);feedback(undefined);}else if(kind==='move-scenery'&&sceneryHit){editor.onSelectScenery?.(sceneryHit.id);feedback(undefined);}else if(kind==='paint'||kind==='erase')extendBrush({x:point.x,y:point.z});else if(kind==='place-scenery'&&editor.sceneryPlacement)sceneryGhostAt(editor.sceneryPlacement,point.x,point.z);else if(kind==='place'&&editor.placement)ghostAt(editor.placement,point.x,point.z);else if(kind==='erase-scenery')feedback({x:sceneryHit!.x,y:sceneryHit!.y,elevation:0,valid:true,reason:'Release to remove this scenery. Undo brings it back.'});else if(kind==='erase-object')feedback({x:hit!.x,y:hit!.y,elevation:level,valid:!['tee','cup'].includes(hit!.partId),reason:['tee','cup'].includes(hit!.partId)?'Move the tee or cup instead of erasing it.':'Release to remove this part. Undo brings it back.'});};

const editMove=(e:PointerEvent)=>{const editor=latest.current.editor;if(!editor||editor.disabled)return;editPointer={x:e.clientX,y:e.clientY};if(editGesture){const level=editGesture.scenery?courseSceneryBaseY(props.hole,editGesture.scenery):editGesture.kind==='move'?partElevation(props.hole,editGesture.part!):latest.current.buildElevation??0,point=world(e.clientX,e.clientY,level);if(Math.hypot(e.clientX-editGesture.start.x,e.clientY-editGesture.start.y)>5)editGesture.moved=true;if(editGesture.kind==='paint'||editGesture.kind==='erase')extendBrush({x:point.x,y:point.z});else if(editGesture.kind==='move-scenery'&&editGesture.moved){const item=editGesture.scenery!,original=board.children.find(o=>o.userData.sceneryId===item.id);if(original)original.visible=false;sceneryGhostAt(item,item.x+point.x-editGesture.anchor.x,item.y+point.z-editGesture.anchor.z,item.id);}else if(editGesture.kind==='move'&&editGesture.moved){const part=editGesture.part!,original=board.children.find(o=>o.userData.partId===part.id);if(original)original.visible=false;ghostAt(part,part.x+point.x-editGesture.anchor.x,part.y+point.z-editGesture.anchor.z,part.id);}else if(editGesture.kind==='place-scenery'&&editor.sceneryPlacement){const p=sceneryWorld(e.clientX,e.clientY,editor.sceneryPlacement);sceneryGhostAt(editor.sceneryPlacement,p.x,p.z);}else if(editGesture.kind==='place'&&editor.placement)ghostAt(editor.placement,point.x,point.z);}else if(editor.tool==='place'){if(editor.sceneryPlacement){syncSceneryTemplate(editor.sceneryPlacement);const point=sceneryWorld(e.clientX,e.clientY,editor.sceneryPlacement);sceneryGhostAt(editor.sceneryPlacement,point.x,point.z);}else if(editor.placement){const point=world(e.clientX,e.clientY,latest.current.buildElevation??0);ghostAt(editor.placement,point.x,point.z);}}};

const editUp=(e:PointerEvent)=>{const editor=latest.current.editor,gesture=editGesture;if(!editor||editor.disabled||!gesture){discardEdit();return;}editMove(e);const value=editFeedback,cells=[...gesture.cells.values()];discardEdit();if(gesture.kind==='paint'||gesture.kind==='erase')editor.onPaint(cells,gesture.kind==='erase');else if(gesture.kind==='move-scenery'&&gesture.moved&&value?.valid)editor.onMoveScenery?.(gesture.id!,value.x,value.y);else if(gesture.kind==='place-scenery'&&value?.valid)editor.onPlaceScenery?.(value.x,value.y);else if(gesture.kind==='erase-scenery'&&value?.valid)editor.onSelectScenery?.(gesture.id!);else if(gesture.kind==='move'&&gesture.moved&&value?.valid)editor.onMove(gesture.id!,value.x,value.y);else if(gesture.kind==='place'&&value?.valid)latest.current.onPlace?.(value.x,value.y);else if(gesture.kind==='erase-object'&&value?.valid)latest.current.onSelect?.(gesture.id!);};

const syncEditPreview=()=>{
 const editor=latest.current.editor;if(!editor)return;
 if(editor.disabled||latest.current.paused||latest.current.inputBlocked){discardEdit();feedback(undefined);return;}
 if(pinching||panGrab||rotationDrag.active)return;
 r.domElement.style.cursor=editor.tool==='select'?(editGesture?'grabbing':'grab'):'crosshair';
 if(editGesture){const expected=editGesture.kind.startsWith('move')?'select':editGesture.kind.startsWith('erase')?'erase':'place';if(editor.tool!==expected){discardEdit();feedback(undefined);}}
 if(editor.tool==='place'&&editor.sceneryPlacement&&!editGesture){
  syncSceneryTemplate(editor.sceneryPlacement);
  if(!editGhost?.visible)sceneryGhostAt(editor.sceneryPlacement,editor.sceneryPlacement.x,editor.sceneryPlacement.y);
 }else{
  if(editor.tool!=='place'||!editor.sceneryPlacement)syncSceneryTemplate();
  if(editor.tool==='place'&&editor.placement&&!editGesture){const key=JSON.stringify({...editor.placement,x:0,y:0});if(key!==ghostKey||!editGhost){const rect=el.getBoundingClientRect(),point=world(editPointer?.x??rect.left+rect.width/2,editPointer?.y??rect.top+rect.height/2,latest.current.buildElevation??0);ghostAt(editor.placement,point.x,point.z);}}
  else if(!editGesture&&editGhost)editGhost.visible=false;
 }
};

const cancel=()=>{drag=undefined;dragPoint=undefined;grab=undefined;panGrab=undefined;power=0;aim.visible=false;setAiming(false);latest.current.onAim?.(0);latest.current.onCancelAim?.();};const rotationDrag=createCameraDrag({surface:()=>r.domElement,blocked:()=>!!latest.current.paused||!!latest.current.inputBlocked||!!latest.current.editor?.disabled,angle:()=>rotation,start:()=>{r.domElement.focus({preventScroll:true});discardEdit();feedback(undefined);cancel();pointers.clear();pinching=false;},rotate:degrees=>{rotation=degrees;fit();},commit:degrees=>latest.current.onCameraRotation?.(degrees)});live.current!.cancelAim=()=>{rotationDrag.cancel(false);discardEdit();cancel();pointers.clear();pinching=false;};listeners.push(()=>rotationDrag.cancel(false));const onCancelArea=(x:number,y:number)=>{const b=cancelButton.current?.getBoundingClientRect();return !!b&&x>=b.left&&x<=b.right&&y>=b.top&&y<=b.bottom;};

const dragVector=()=>drag&&dragPoint?drag.clone().sub(dragPoint).normalize().multiplyScalar(power*4):undefined;

const down=(e:PointerEvent)=>{if(rotationDrag.down(e))return;if(e.pointerType==='mouse'&&e.button!==0&&e.button!==1)return;r.domElement.focus({preventScroll:true});unlockAudio();pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});r.domElement.setPointerCapture(e.pointerId);if(pointers.size>=2){discardEdit();feedback(undefined);cancel();pinching=true;const [a,b]=[...pointers.values()];pinchStart=Math.hypot(a.x-b.x,a.y-b.y);pinchZoom=zoom;pinchCenter={x:(a.x+b.x)/2,y:(a.y+b.y)/2};return;}if(latest.current.paused)return;if(props.mode!=='play'&&(e.shiftKey||e.button===1)){discardEdit();panGrab={x:e.clientX,y:e.clientY};return;}if(props.mode==='edit'&&latest.current.editor){editDown(e);return;}const v=world(e.clientX,e.clientY,sim?.state().elevation??0);if(props.mode==='play'&&sim!.state().status==='ready'&&!latest.current.inputBlocked){const pos=sim!.state().position;const bv=new THREE.Vector3(pos.x,(sim!.state().elevation??0)+.19,pos.y).project(camera);const rect=el.getBoundingClientRect();const bx=(bv.x+1)/2*rect.width+rect.left,by=(-bv.y+1)/2*rect.height+rect.top;if(Math.hypot(e.clientX-bx,e.clientY-by)<52){drag=v;dragPoint=v.clone();grab={x:e.clientX,y:e.clientY};power=0;setAiming(true);}else panGrab={x:e.clientX,y:e.clientY};}else if(props.mode==='play')panGrab={x:e.clientX,y:e.clientY};};

const hoverMoves=new WeakSet<PointerEvent>(),trackMotion=createPointerMotionTracker(),observePointer=(event:PointerEvent)=>{if(trackMotion(event)&&event.type==='pointermove')hoverMoves.add(event);};window.addEventListener('pointermove',observePointer,true);window.addEventListener('pointerdown',observePointer,true);listeners.push(()=>window.removeEventListener('pointermove',observePointer,true),()=>window.removeEventListener('pointerdown',observePointer,true));

const move=(e:PointerEvent)=>{if(rotationDrag.move(e,pointers.has(e.pointerId)))return;if(!pointers.has(e.pointerId)){if(props.mode==='edit'&&latest.current.editor&&!pinching&&hoverMoves.has(e))editMove(e);return;}pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pinching&&pointers.size>=2){const [a,b]=[...pointers.values()];zoom=THREE.MathUtils.clamp(pinchZoom*Math.hypot(a.x-b.x,a.y-b.y)/Math.max(1,pinchStart),.5,props.mode==='edit'&&large?16:3);const center={x:(a.x+b.x)/2,y:(a.y+b.y)/2};if(pinchCenter){const before=world(pinchCenter.x,pinchCenter.y),after=world(center.x,center.y);pan.add(before.sub(after));boundPan();}pinchCenter=center;fit();return;}if(panGrab){pan.add(world(panGrab.x,panGrab.y).sub(world(e.clientX,e.clientY)));boundPan();panGrab={x:e.clientX,y:e.clientY};fit();return;}if(props.mode==='edit'&&latest.current.editor){editMove(e);return;}if(drag&&grab){if(latest.current.paused||latest.current.inputBlocked){cancel();return;}dragPoint=world(e.clientX,e.clientY,sim?.state().elevation??0);power=pullPower(Math.hypot(e.clientX-grab.x,e.clientY-grab.y),el.clientWidth,el.clientHeight);latest.current.onAim?.(power);}};

const up=(e:PointerEvent)=>{if(rotationDrag.up(e))return;if(!pointers.has(e.pointerId)){cancel();return;}const wasPinch=pinching;pointers.delete(e.pointerId);if(pointers.size===0)pinching=false;if(wasPinch){discardEdit();cancel();return;}if(latest.current.paused||latest.current.inputBlocked||onCancelArea(e.clientX,e.clientY)){cancel();return;}if(panGrab){panGrab=undefined;return;}if(props.mode==='edit'&&latest.current.editor){editUp(e);return;}if(drag&&dragPoint&&grab){dragPoint=world(e.clientX,e.clientY,sim?.state().elevation??0);power=pullPower(Math.hypot(e.clientX-grab.x,e.clientY-grab.y),el.clientWidth,el.clientHeight);const delta=dragVector()!;if(power>0&&delta.length()>0){const shot=quantizeShot(delta.x*250,delta.z*250);sim?.shoot(shot.x,shot.y);}cancel();}else if(props.mode!=='play'){const v=world(e.clientX,e.clientY,latest.current.buildElevation??0);if(latest.current.selectedPart)latest.current.onPlace?.(Math.round(v.x*4)/4,Math.round(v.z*4)/4);else{const closest=props.hole.objects.map(p=>({p,d:Math.hypot(p.x-v.x,p.y-v.z)})).sort((a,b)=>a.d-b.d)[0];if(closest&&closest.d<.75)latest.current.onSelect?.(closest.p.id);else latest.current.onPlace?.(Math.round(v.x*4)/4,Math.round(v.z*4)/4);}}};

const lost=()=>{rotationDrag.cancel();discardEdit();pointers.clear();pinching=false;cancel();};const captureLost=(e:PointerEvent)=>{rotationDrag.lost(e.pointerId);if(pointers.has(e.pointerId))lost();};const blur=()=>lost();const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&rotationDrag.active){e.preventDefault();e.stopImmediatePropagation();lost();return;}if(latest.current.paused)return;if(props.mode==='edit'&&e.key==='Escape'&&latest.current.editor){e.preventDefault();discardEdit();feedback(undefined);pointers.clear();latest.current.editor.onCancel();return;}if(e.key==='Escape'&&(grab||latest.current.aim)){e.preventDefault();e.stopImmediatePropagation();cancel();return;}if((e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable=true]'))return;if(['w','a','s','d','Home'].includes(e.key)&&!(props.mode==='edit'&&(e.ctrlKey||e.metaKey))){e.preventDefault();if(props.mode==='edit')discardEdit();cancel();if(e.key==='Home')live.current?.centerBall();else{const dx=e.key==='a'?-50:e.key==='d'?50:0,dy=e.key==='w'?-50:e.key==='s'?50:0;const rect=el.getBoundingClientRect();pan.add(world(rect.left+el.clientWidth/2+dx,rect.top+el.clientHeight/2+dy).sub(world(rect.left+el.clientWidth/2,rect.top+el.clientHeight/2)));boundPan();fit();}}};const wheel=(e:WheelEvent)=>{e.preventDefault();rotationDrag.cancel();discardEdit();cancel();zoom=THREE.MathUtils.clamp(zoom*(e.deltaY>0?.9:1.1),.5,props.mode==='edit'&&large?16:3);fit();};const contextLost=(e:Event)=>{e.preventDefault();if(disposed||cleaned||r.mode==='canvas')return;lost();const old=r,focused=document.activeElement===old.domElement;unbindCanvas();try{r=createCourseRenderer(props.hole,{forceCanvas:true});renderer=r;for(const attr of Array.from(old.domElement.attributes))r.domElement.setAttribute(attr.name,attr.value);old.domElement.replaceWith(r.domElement);el.dataset.renderer=r.mode;applyQuality();bindCanvas();if(focused)r.domElement.focus({preventScroll:true});setNotice('Compatibility view · graphics recovered; your round continues.');}catch{clean();setError('The drawing surface was interrupted. Reload to restore your saved progress.');}finally{old.renderLists.dispose();old.dispose();}};

let unbindCanvas=()=>{};const bindCanvas=()=>{const canvas=r.domElement;const entries:Array<[string,EventListener]>=[['contextmenu',e=>e.preventDefault()],['wheel',wheel as EventListener],['pointerdown',down as EventListener],['pointermove',move as EventListener],['pointerup',up as EventListener],['pointercancel',lost],['lostpointercapture',captureLost as EventListener],['webglcontextlost',contextLost]];for(const [name,handler] of entries)canvas.addEventListener(name,handler,{passive:false});unbindCanvas=()=>{for(const [name,handler] of entries)canvas.removeEventListener(name,handler);};};bindCanvas();window.addEventListener('blur',blur);window.addEventListener('keydown',key,true);listeners.push(()=>unbindCanvas(),()=>window.removeEventListener('blur',blur),()=>window.removeEventListener('keydown',key,true));

ballFeedback=createBallFeedback(readState());scene.add(ballFeedback.group);
const visibilityChanged=()=>{animationClock.step(performance.now(),false);if(document.hidden)lost();};document.addEventListener('visibilitychange',visibilityChanged);listeners.push(()=>document.removeEventListener('visibilitychange',visibilityChanged));
let then=performance.now(),acc=0,lastUi=0,eventIndex=props.resumeReplay?readState().events.length:0,completed=false;const prev=new THREE.Vector3(readState().position.x,0,readState().position.y);let prevPos=readState().position;const motionPreference=matchMedia('(prefers-reduced-motion: reduce)');

const render=(now:number)=>{if(disposed||cleaned)return;syncEditPreview();const reduced=latest.current.reducedMotion??motionPreference.matches;const dt=Math.min((now-then)/1000,.1);then=now;if(!document.hidden&&!latest.current.paused&&props.mode==='play'){acc+=dt;let count=0;while(acc>=1/120&&count<12){const before=sim!.state();prevPos=before.position;const after=sim!.step();if(cupSkip.observe(before,after)){cupSkipCount++;el.dataset.cupSkipCount=String(cupSkipCount);sound('land');}acc-=1/120;count++;}if(count>=12)acc=0;}else acc=0;

const animationSeconds=animationClock.step(now,!document.hidden&&!latest.current.paused);el.dataset.animationTime=animationSeconds.toFixed(3);
const s=readState();if((latest.current.paused||latest.current.inputBlocked)&&grab)cancel();const interp=Math.min(1,acc*120);const bx=props.mode==='play'&&s.status==='rolling'?prevPos.x+(s.position.x-prevPos.x)*interp:s.position.x,bz=props.mode==='play'&&s.status==='rolling'?prevPos.y+(s.position.y-prevPos.y)*interp:s.position.y;

const skipFrame=sampleCupSkip(cupSkip.active,s.tick-(s.status==='rolling'?1-interp:0),reduced),skip=cupSkip.active;cupRim.visible=skipFrame.rimOpacity>0;cupRim.material.opacity=skipFrame.rimOpacity;if(skip){cupRim.position.set(skip.x,skip.elevation+.05,skip.y);cupRim.scale.setScalar(skip.radius*skipFrame.rimScale);}el.dataset.cupFeedback=skipFrame.message?'skip':'none';el.dataset.cupHop=String(Math.round(skipFrame.hop*1000)/1000);if(cupFeedback.current)cupFeedback.current.hidden=!skipFrame.message;

const elevation=s.elevation??floorAt(props.hole,bx,bz)?.elevation??0,groundElevation=floorAt(props.hole,bx,bz)?.elevation??0;ball.position.set(bx,elevation+.19+skipFrame.hop,bz);const movement=new THREE.Vector3(bx-prev.x,0,bz-prev.z);if(s.status==='rolling'&&movement.length()>.0001){const axis=new THREE.Vector3(movement.z,0,-movement.x).normalize();ball.rotateOnWorldAxis(axis,movement.length()/.145);}prev.copy(ball.position);shadow.position.set(bx,groundElevation+.041,bz);shadow.visible=!!tee&&s.grounded!==false&&s.status!=='holed';const cosmetic=latest.current.profile?.equipped.ball;ballMaterial.color.set(COSMETICS.find(c=>c.id===cosmetic)?.color||'#fffdf2');ballHalo.position.set(bx,elevation+.065,bz);ballHalo.visible=props.mode==='play'&&s.status==='ready';
ballFeedback!.setColors({trailColor:COSMETICS.find(c=>c.id===latest.current.profile?.equipped.trail)?.color,effectColor:COSMETICS.find(c=>c.id===latest.current.profile?.equipped.effect)?.color});ballFeedback!.observe(s,animationSeconds);const feedbackFrame=ballFeedback!.update(animationSeconds,{reducedMotion:reduced,position:ball.position,groundY:groundElevation});ball.scale.set(feedbackFrame.ballScale.x,feedbackFrame.ballScale.y,feedbackFrame.ballScale.z);ball.position.y+=feedbackFrame.sinkOffsetY;
el.dataset.ballScale=ball.scale.y.toFixed(3);el.dataset.feedbackCount=String(ballFeedback!.group.children.filter(child=>child.visible).length);

for(const [id,transform] of Object.entries(s.movingObjects||{})){const object=board.children.find(o=>o.userData.partId===id);if(object){object.position.x=transform.x;object.position.z=transform.y;if(transform.elevation!==undefined)object.position.y=transform.elevation;const placed=props.hole.objects.find(p=>p.id===id);if(placed?.partId!=='windmill')object.rotation.y=-transform.rotation*Math.PI/180;object.userData.behavior=transform.behavior;if(placed?.partId==='windmill')object.traverse(child=>{if(child.userData.windmillRotor)child.rotation.x=-transform.rotation*Math.PI/180;if(child.userData.windmillGate)child.visible=!transform.open;});}}

if(phaseUntil.current&&now>=phaseUntil.current){phaseUntil.current=0;setPhaseActive(false);}const future=sim&&phaseUntil.current>now?previewPhases(sim,120):{};for(const [id,ghost] of phaseGhosts){const pose=future[id];ghost.visible=!!pose;if(pose){ghost.position.set(pose.x,(props.hole.objects.find(p=>p.id===id)?.elevation??floorAt(props.hole,pose.x,pose.y)?.elevation??0)+.5,pose.y);ghost.rotation.y=-pose.rotation*Math.PI/180;}}

scenery!.update(animationSeconds,reduced,s.movingObjects);
board.traverse(o=>{if(o.userData.gate){const part=props.hole.objects.find(p=>p.id===o.parent?.userData.partId);o.visible=!s.switches.includes(part?.config.linkId||'');}});

const selected=props.hole.objects.find(o=>o.id===latest.current.selectedId),selectedScenery=props.hole.scenery?.find(o=>o.id===latest.current.selectedSceneryId);selection.visible=!!selected||!!selectedScenery;selection.scale.set(1,1,1);if(selectedScenery){const bounds=sceneryFootprint(selectedScenery);selection.position.set(selectedScenery.x,courseSceneryBaseY(props.hole,selectedScenery)+.045,selectedScenery.y);selection.scale.set((bounds.maxX-bounds.minX+.25)/1.04,(bounds.maxY-bounds.minY+.25)/1.04,1);}else if(selected)selection.position.set(selected.x,(selected.elevation??floorAt(props.hole,selected.x,selected.y)?.elevation??0)+.37,selected.y);

for(const line of aimLines){line.solid.visible=false;line.dashed.visible=false;}if(sim&&props.mode==='play'&&s.status==='ready'&&!latest.current.paused&&!latest.current.inputBlocked){let v:THREE.Vector3|undefined;if(drag&&dragPoint)v=dragVector();else if(latest.current.aim)v=new THREE.Vector3(latest.current.aim.x,0,latest.current.aim.y).multiplyScalar(.004);aim.visible=!!v&&v.length()>0;if(v&&v.length()>0){const color=powerColor(Math.min(1,v.length()/4));aim.setColor(color);previewSolid.color.set(color);previewDashed.color.set(color);const shot=quantizeShot(v.x*250,v.z*250),preview=previewShot(sim,shot.x,shot.y,props.options?.perks?.includes('bank')?6:4);for(let i=0;i<preview.segments.length&&i<aimLines.length;i++){const segment=preview.segments[i],line=aimLines[i],position=line.geometry.getAttribute('position') as THREE.BufferAttribute;position.setXYZ(0,segment.start.x,elevation+.105,segment.start.y);position.setXYZ(1,segment.end.x,elevation+.105,segment.end.y);position.needsUpdate=true;line.geometry.computeBoundingSphere();line.dashed.computeLineDistances();line.solid.visible=!segment.uncertain;line.dashed.visible=segment.uncertain;}const amount=Math.min(1,v.length()/4),distance=.25+3.75*amount;el.dataset.aimPower=String(Math.round(amount*100));el.dataset.aimLength=String(distance);aim.position.set(bx,elevation+.11,bz);aim.setDirection(v.clone().normalize());aim.setLength(Math.max(.04,distance),Math.min(.3,distance*.3),.2);}}else aim.visible=false;

// The side rail stays clear of aiming; a compact noninteractive cue follows the ball.

const projected=ball.position.clone().project(camera),screenX=(projected.x+1)*el.clientWidth/2,screenY=(1-projected.y)*el.clientHeight/2;
const screenPoint=(point:THREE.Vector3)=>{const p=point.project(camera);return{x:(p.x+1)*el.clientWidth/2,y:(1-p.y)*el.clientHeight/2};},arrowStart=aim.visible?screenPoint(aim.position.clone()):{x:screenX,y:screenY},arrowEnd=aim.visible?screenPoint(aim.position.clone().add(new THREE.Vector3(0,1,0).applyQuaternion(aim.quaternion).multiplyScalar(Number(el.dataset.aimLength)||.25))):{x:screenX,y:screenY-1},ballEdge=screenPoint(ball.position.clone().add(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0).multiplyScalar(.2))),ballRadius=Math.max(10,Math.hypot(ballEdge.x-screenX,ballEdge.y-screenY));
el.dataset.aimStartX=String(arrowStart.x);el.dataset.aimStartY=String(arrowStart.y);el.dataset.aimTipX=String(arrowEnd.x);el.dataset.aimTipY=String(arrowEnd.y);el.dataset.ballRadius=String(ballRadius);

el.dataset.ballX=String(screenX);el.dataset.ballY=String(screenY);

const hud=powerHud.current,activeAim=!!grab||!!latest.current.aim;if(cancelButton.current){cancelButton.current.dataset.over=String(!!grab&&[...pointers.values()].some(p=>onCancelArea(p.x,p.y)));}

if(hud){const visible=props.mode==='play'&&s.status==='ready'&&!latest.current.paused&&!latest.current.inputBlocked;hud.hidden=!visible;const bubble=chargeBubble.current;if(bubble){bubble.hidden=!visible||!activeAim||screenX<0||screenX>el.clientWidth||screenY<0||screenY>el.clientHeight;if(!bubble.hidden){const value=grab?power:Math.min(1,Math.hypot(latest.current.aim?.x??0,latest.current.aim?.y??0)/1000),percent=Math.round(value*100);bubble.dataset.power=String(percent);bubble.dataset.warning=String(value>.75);bubble.style.setProperty('--shot-color',powerColor(value));if(chargeValue.current)chargeValue.current.textContent=percent+'%';positionChargeBubble(el,bubble,{x:screenX,y:screenY},arrowStart,arrowEnd,ballRadius);}} 

if(visible){const amount=grab?power:latest.current.aim?Math.min(1,Math.hypot(latest.current.aim.x,latest.current.aim.y)/1000):0,percent=Math.round(amount*100),warning=amount>.75;

if(hud.dataset.active!==String(activeAim)||hud.dataset.power!==String(percent)||hud.dataset.warning!==String(warning)){hud.dataset.active=String(activeAim);hud.dataset.power=String(percent);hud.dataset.warning=String(warning);hud.setAttribute('aria-valuenow',String(percent));hud.setAttribute('aria-valuetext',activeAim?percent+' percent'+(warning?', high power':''):'Drag back from the ball');hud.style.setProperty('--shot-color',powerColor(amount));

if(powerValue.current)powerValue.current.textContent=activeAim?percent+'%':'Pull back';if(powerLabel.current)powerLabel.current.textContent=activeAim?(warning?'! HIGH POWER':'SHOT POWER'):'TO PUTT';if(powerFill.current)powerFill.current.style.width=percent+'%';}

}}

if(large&&props.mode==='play'&&s.status==='rolling'&&!panGrab&&!rotationDrag.active&&(Math.abs(projected.x)>.62||Math.abs(projected.y)>.62)){pan.lerp(new THREE.Vector3(bx-target.x,0,bz-target.z),.08);boundPan();fit();}

if(s.events.length<eventIndex)eventIndex=Math.max(0,s.events.length-1);if(s.events.length>eventIndex){for(const event of s.events.slice(eventIndex))sound(event.type);eventIndex=s.events.length;}

if(now-lastUi>90){latest.current.onState?.(s);lastUi=now;}if(sim&&(s.status==='holed'||s.status==='dnf'||!!props.strokeBudget&&s.strokes>=props.strokeBudget&&s.status==='ready')&&!completed){completed=true;latest.current.onComplete?.(sim!);}r.render(currentScene,camera);frame=requestAnimationFrame(render);};frame=requestAnimationFrame(render);setLoading(false);

})().catch(e=>{clean();if(!disposed){setError(e.message||'The course could not load.');setLoading(false);}});return()=>{disposed=true;clean();};},[props.hole,props.mode]);

return <div className={'scene-layout '+(props.mode==='play'?'has-shot-panel':'')}><aside className="shot-panel" hidden={props.mode!=='play'}>{props.mode==='play'&&<div ref={powerHud} className="ball-power" role="meter" aria-label="Shot power" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0} hidden><div><strong ref={powerValue}>Pull back</strong><small ref={powerLabel}>TO PUTT</small></div><span className="ball-power-track"><span ref={powerFill}/></span></div>}<button ref={cancelButton} className="cancel-shot" disabled={!aiming&&!props.aim} onPointerDown={e=>{e.preventDefault();live.current?.cancelAim();}} onClick={()=>live.current?.cancelAim()}>Cancel shot</button><small className="shot-help">Release here or press Esc to cancel</small></aside><div className="course-scene" ref={host} data-testid="course-scene"><div ref={cupFeedback} role="status" aria-live="polite" aria-atomic="true" hidden style={{position:'absolute',bottom:64,left:'50%',transform:'translateX(-50%)',maxWidth:'calc(100% - 24px)',width:'max-content',padding:'8px 12px',borderRadius:9,background:'#fff4d4',color:'#18342f',fontSize:12,fontWeight:600,pointerEvents:'none',zIndex:3,textAlign:'center'}}>Skipped the cup. Try a softer putt.</div><div className="charge-bubble" ref={chargeBubble} aria-hidden="true" hidden><small>POWER</small><strong ref={chargeValue}>0%</strong></div>{loading&&<div className="scene-status">Setting up the green…</div>}{props.mode==='play'&&props.options?.perks?.includes('phase')&&<div style={{position:'absolute',left:12,bottom:16,zIndex:3}}><button disabled={phaseUsed||loading||!!error} onClick={async()=>{setPhaseUsed(true);try{await latest.current.onPhasePreview?.();phaseUntil.current=performance.now()+4000;setPhaseActive(true);}catch(e){setPhaseUsed(false);setNotice((e as Error).message);}}} style={{minHeight:44,background:'#f4f1e7'}}>{phaseActive?'Blue bars show one second ahead':phaseUsed?'Clock preview used':'Read the clock · one preview'}</button></div>}{notice&&<div ref={noticeElement} className="scene-notice" role="status" style={{position:'absolute',bottom:6,left:12,right:12,fontSize:12,pointerEvents:'none',color:'#18342f',background:'#f4f1e7',padding:6,borderRadius:6}}>{notice}</div>}{error&&<div className="scene-status error" role="alert">{error}<button onClick={()=>location.reload()}>Reload game</button></div>}</div></div>;

}

