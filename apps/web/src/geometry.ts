import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {LEGACY_PHYSICS_VERSION,SCENERY_ASSETS,sceneryFootprint,sceneryPlacementIssue,type SceneryPlacement,type HoleSnapshot,type PlacedPart} from '@infini-golf/shared';
import {floorAt} from '@infini-golf/sim';
import {licensedProp,isLicensedMaterial} from './licensed-props';
import {createSceneryAnimator,type SceneryAnimator} from './scenery-animation';
import {studioProp,isStudioMaterial} from './studio-props';
import {isObstacleArtMaterial,obstacleArtMesh,waterfallArchitecture,windmillArchitecture,windmillSails} from './obstacle-art';
const materials=new Map<string,THREE.MeshStandardMaterial>();
const sharedMaterials=new WeakSet<THREE.Material>();
export function isSharedMaterial(material:THREE.Material){return sharedMaterials.has(material)||isLicensedMaterial(material)||isStudioMaterial(material)||isObstacleArtMaterial(material);}
export function mat(color:string,metalness=0){const key=color+metalness;let m=materials.get(key);if(!m){m=new THREE.MeshStandardMaterial({color,roughness:.72,metalness});materials.set(key,m);sharedMaterials.add(m);}return m;}
export function mesh(g:THREE.BufferGeometry,color:string,x=0,y=0,z=0){const m=new THREE.Mesh(g,mat(color));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m;}
export function box(w:number,h:number,d:number,color:string,x=0,y=0,z=0,r=.05){return mesh(new RoundedBoxGeometry(w,h,d,2,Math.min(r,w/3,h/3,d/3)),color,x,y,z);}
export function cylinder(radius:number,h:number,color:string,x=0,y=0,z=0){return mesh(new THREE.CylinderGeometry(radius,radius,h,24),color,x,y,z);}
export function sphere(radius:number,color:string,x=0,y=0,z=0){return mesh(new THREE.IcosahedronGeometry(radius,1),color,x,y,z);}
export function ring(radius:number,tube:number,color:string,x=0,y=0,z=0){const m=mesh(new THREE.TorusGeometry(radius,tube,8,32),color,x,y,z);m.rotation.x=-Math.PI/2;return m;}
export function arrow(color:string,size=1){const group=new THREE.Group();group.add(box(.16,.025,size*.65,color,0,.024,0,.015));const shape=new THREE.Shape();shape.moveTo(-.3,size*.15);shape.lineTo(.3,size*.15);shape.lineTo(0,size*.55);shape.closePath();const m=mesh(new THREE.ShapeGeometry(shape),color,0,.04,0);m.rotation.x=Math.PI/2;group.add(m);return group;}
export const partElevation=(hole:HoleSnapshot,p:PlacedPart)=>p.elevation??(p.partId==='ramp'?hole.surfaces.find(s=>s.x===Math.floor(p.x)&&s.y===Math.floor(p.y))?.elevation:floorAt(hole,p.x,p.y)?.elevation)??0;
export function partMesh(p:PlacedPart,hole?:HoleSnapshot){const g=new THREE.Group();g.position.set(p.x,hole?partElevation(hole,p):p.elevation??0,p.y);const facing=['fan','conveyor','boost'].includes(p.partId)?p.config.direction??p.rotation:p.rotation;g.rotation.y=-facing*Math.PI/180;g.userData.partId=p.id;g.userData.partKind=p.partId;const shiny=!!p.editionId,cream=shiny?'#EBC765':p.styleId?.startsWith('moss-')?'#bdc4af':'#efe0be',coral='#ee765f',ink='#18342f';switch(p.partId){
case 'rail':case 'diagonal':g.add(box(p.config.length||1,.32,.22,cream,0,.15,0));g.add(box((p.config.length||1)-.04,.025,.09,'#fff4d9',0,.323,0));break;
case 'corner':g.add(box(.75,.32,.22,cream,-.22,.15,0),box(.22,.32,.75,cream,0,.15,p.config.variant==='outside'?-.22:.22));break;
case 'tee':{const m=ring(.26,.025,'#e9f1d4',0,.03,0);g.add(m);break;}
case 'cup':{const radius=hole?.physicsVersion===LEGACY_PHYSICS_VERSION?.24:.36;g.add(cylinder(radius,.026,'#18342f',0,.012,0),ring(radius+.005,.025,'#f4f1e7',0,.018,0));g.add(cylinder(.023,1.32,'#fcf5de',0,.68,0));const shape=new THREE.Shape();shape.moveTo(0,0);shape.lineTo(.48,-.14);shape.lineTo(0,-.30);shape.closePath();const flag=mesh(new THREE.ShapeGeometry(shape),coral,.025,1.35,0);flag.material=new THREE.MeshStandardMaterial({color:coral,side:THREE.DoubleSide});flag.userData.flag=true;g.add(flag);break;}
case 'bumper':{g.add(cylinder(.43,.17,ink,0,.085,0),cylinder(.39,.16,shiny?'#EBC765':coral,0,.23,0),ring(.4,.065,cream,0,.24,0));g.add(cylinder(.22,.018,p.styleId?'#ece9ce':'#fbad8d',0,.32,0));if(p.styleId?.includes('cap'))for(let i=0;i<12;i++){const a=i*Math.PI/6;g.add(box(.065,.1,.065,cream,Math.cos(a)*.36,.26,Math.sin(a)*.36,.01));}break;}
case 'wedge':{const shape=new THREE.Shape();shape.moveTo(-.55,.42);shape.lineTo(.55,.42);shape.lineTo(0,-.55);shape.closePath();const m=mesh(new THREE.ExtrudeGeometry(shape,{depth:.28,bevelEnabled:true,bevelSize:.025,bevelThickness:.02,bevelSegments:1}),coral);m.rotation.x=-Math.PI/2;g.add(m);break;}
case 'boost':case 'conveyor':{g.add(box(.9,.045,.9,p.partId==='boost'?'#eac765':'#587b74',0,.025,0));for(let i=-1;i<=1;i++){const a=arrow('#fff5d9',.32);a.rotation.y=Math.PI/2;a.position.x=i*.24;g.add(a);}break;}
case 'fan':{g.add(box(.18,.65,.75,cream,-.42,.3,0));const hub=cylinder(.22,.09,ink,-.28,.38,0);hub.rotation.z=Math.PI/2;g.add(hub);const blade=new THREE.Group();blade.position.set(-.21,.38,0);blade.add(box(.06,.6,.09,coral),box(.06,.09,.6,coral));blade.userData.fan=true;g.add(blade);const area=box(2.5,.015,2,'#b9d8ca',0,.009,0);(area.material as THREE.MeshStandardMaterial)=mat('#b9d8ca');g.add(area);for(let i=-1;i<=1;i++){const a=arrow('#72aaad',.5);a.rotation.y=Math.PI/2;a.position.set(.6+i*.5,.015,0);g.add(a);}break;}
case 'spinner':case 'swing':{g.add(cylinder(.2,.22,ink,0,.1,0));const bar=box(p.config.length||2.4,.25,.22,coral,0,.23,0);g.add(bar);g.add(cylinder(.14,.32,cream,0,.16,0));break;}
case 'portal':{g.add(cylinder(.44,.06,'#47669e',0,.03,0),ring(.4,.07,'#b7b6e9',0,.1,0),ring(.26,.035,'#eae3ff',0,.075,0));const a=arrow('#eae3ff',.45);a.rotation.y=Math.PI/2;g.add(a);break;}
case 'switch':{g.add(cylinder(.36,.1,ink,0,.05,0),cylinder(.27,.07,'#eac765',0,.125,0));g.add(box(.26,.015,.04,ink,0,.164,0),box(.04,.015,.26,ink,0,.164,0));break;}
case 'gate':{const l=p.config.length||1;g.add(box(.19,.65,.25,cream,-l/2,.325,0),box(.19,.65,.25,cream,l/2,.325,0));const door=box(l,.35,.14,coral,0,.25,0);door.userData.gate=true;g.add(door);break;}
case 'ramp':{
 const length=p.config.length??3,width=p.config.width??1.8,rise=p.config.rise??1;
 const side=new THREE.Shape();side.moveTo(-length/2,0);side.lineTo(length/2,0);side.lineTo(length/2,rise);side.closePath();
 const wedge=mesh(new THREE.ExtrudeGeometry(side,{depth:width,bevelEnabled:false}),cream,0,0,-width/2);g.add(wedge);
 const deck=new THREE.Group();deck.userData.rampDeck=true;deck.position.y=rise/2+.03;deck.rotation.z=Math.atan2(rise,length);
 deck.add(box(Math.hypot(length,rise),.04,width-.04,'#86bc75',0,0,0,.01));
 for(const z of [-width/2+.06,width/2-.06])deck.add(box(Math.hypot(length,rise),.025,.055,'#f7e7be',0,.03,z,.01));
 const a=arrow('#fff4d0',Math.min(1,length*.5));a.rotation.y=Math.PI/2;a.position.y=.035;deck.add(a);g.add(deck);break;
}
case 'waterfall':{
 const length=p.config.length??2.5,width=p.config.width??1.8,height=p.config.rise??2,source=-length/2+.15;
 const speed=p.config.speed==='slow'?1.1:p.config.speed==='fast'?2.3:1.6;
 // Stonework remains outside the passable current; merged trim adds no collision.
 g.add(obstacleArtMesh(waterfallArchitecture(length,width,height,cream),'waterfall-architecture'));
 const curtain=box(.045,height,width,'#82cdd7',source,height/2+.06,0,.008);curtain.material=mat('#82cdd7').clone();Object.assign(curtain.material,{transparent:true,opacity:.38,depthWrite:false});curtain.castShadow=false;g.add(curtain);
 for(let i=0;i<14;i++){const offset=(i*.37)%1,drop=box(.055,.17+(i%3)*.055,.05,'#e4f7ec',source+.04,.12+offset*height,(i/13-.5)*(width-.16),.01);drop.castShadow=false;drop.userData.waterfallDrop={height,offset};drop.userData.waterfallSpeed=speed;g.add(drop);}
 for(let i=0;i<10;i++){const offset=(i*.29)%1,foam=box(.13,.015,.055,'#d9f0db',-length/2+offset*length,.05,(i%3-1)*width*.27,.007);foam.castShadow=false;foam.userData.waterfallFoam={start:-length/2,length,offset};foam.userData.waterfallSpeed=speed*.4;g.add(foam);}
 for(let i=0;i<6;i++){const splash=sphere(.025,'#edf8e4',Math.min(length/2-.06,source+.11),.065,(i/5-.5)*width*.78);splash.castShadow=false;splash.userData.waterfallSplash={offset:i*.173,spread:i%2?-1:1};splash.userData.waterfallSpeed=speed*.75;g.add(splash);}
 for(let i=0;i<3;i++){const ripple=ring(Math.min(.12,length*.22),.012,'#d9f0db',Math.min(length/2-.13,source+.14),.045,(i-1)*width*.27);ripple.castShadow=false;ripple.userData.waterfallRipple={offset:i*.31};ripple.userData.waterfallSpeed=speed*.6;g.add(ripple);}
 const a=arrow('#f3f5cf',Math.min(.7,length*.6));a.rotation.y=Math.PI/2;a.position.set(length*.18,.05,0);g.add(a);break;
}
case 'windmill':{
 const width=p.config.width??1.8;
 g.add(obstacleArtMesh(windmillArchitecture(width,cream),'windmill-architecture'));
 const rotor=new THREE.Group();rotor.position.set(0,1.25,0);rotor.userData.windmillRotor=true;
 rotor.add(obstacleArtMesh(windmillSails(cream),'windmill-sails'));
 const hub=cylinder(.17,.96,ink,0,1.25,0);hub.rotation.z=Math.PI/2;g.add(hub,rotor);
 const gate=box(.1,.25,width,'#d46b54',0,.15,0,.015);gate.userData.windmillGate=true;g.add(gate);
 const a=arrow('#f5ddaa',.7);a.rotation.y=Math.PI/2;a.position.x=-.9;g.add(a);break;
}
case 'loop':{
 const radius=(p.config.rise??2)/2,width=p.config.width??1.2;
 // The ball rides inside this ribbon: bottom tangent is +X, returning to the same base point.
 const ribbon=mesh(new THREE.CylinderGeometry(radius+.07,radius+.07,width,64,1,true),coral,0,radius,0);ribbon.rotation.x=Math.PI/2;ribbon.material=mat(coral).clone();(ribbon.material as THREE.MeshStandardMaterial).side=THREE.DoubleSide;g.add(ribbon);
 for(const z of [-width/2,width/2]){const rail=mesh(new THREE.TorusGeometry(radius+.035,.065,8,64),cream,0,radius,z);g.add(rail);}
 for(const x of [-radius*.7,radius*.7])g.add(box(.18,radius*.7,.16,cream,x,radius*.35,-width/2-.06));
 g.add(box(radius*2+.4,.09,width+.3,'#6d9271',0,-.015,0));const a=arrow('#fff4d1',.7);a.rotation.y=Math.PI/2;a.position.x=-radius-.4;g.add(a);break;
}
case 'cat':{
 const fur=shiny?'#e5bd60':'#d99968',pale='#f1d4aa',stripe='#aa6747';
 const body=new THREE.Group();body.userData.catBody=true;body.position.y=.22;const torso=sphere(.38,fur);torso.scale.set(1.12,.64,.87);body.add(torso);g.add(body);
 for(const z of [-.16,.16]){const paw=sphere(.12,pale,.25,.085,z);paw.scale.set(1.4,.6,.85);paw.userData.catPaw=z<0?-1:1;paw.userData.restPosition=paw.position.clone();g.add(paw);}
 for(const z of [-.18,.18]){const paw=sphere(.09,pale,-.25,.07,z);paw.scale.set(1.35,.66,.85);paw.userData.catPaw=z<0?-1:1;paw.userData.catRearPaw=true;paw.userData.restPosition=paw.position.clone();g.add(paw);}
 const head=new THREE.Group();head.position.set(.25,.28,0);head.userData.catHead=true;const face=sphere(.26,fur);face.scale.set(.9,.91,1);head.add(face);
 for(const z of [-.17,.17]){const pivot=new THREE.Group();pivot.position.set(-.035,.23,z);pivot.userData.catEar=z<0?-1:1;const ear=mesh(new THREE.ConeGeometry(.12,.23,3),fur);ear.rotation.x=z<0?-.18:.18;pivot.add(ear);const inset=mesh(new THREE.ConeGeometry(.068,.14,3),'#e9ae9c',.053,0,0);inset.rotation.z=-.18;pivot.add(inset);head.add(pivot);}
 const eyes=new THREE.Group();eyes.userData.catEyes=true;for(const z of [-.108,.108]){const eye=box(.015,.018,.075,ink,.232,.04,z,.005);eye.rotation.x=z<0?.2:-.2;eyes.add(eye);const cheek=sphere(.09,pale,.213,-.055,z*.55);cheek.scale.set(.5,.6,.9);head.add(cheek);}head.add(eyes,sphere(.035,'#b46965',.259,-.01,0));
 for(const z of [-1,1])for(let i=0;i<2;i++){const whisker=box(.012,.009,.16,cream,.239,-.035-i*.025,z*.18,.003);whisker.rotation.x=z*(.2-i*.35);head.add(whisker);}g.add(head);
 const tail=new THREE.Group();tail.position.set(-.28,.16,0);tail.userData.catTail=true;const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(0,0,0),new THREE.Vector3(-.16,-.02,-.2),new THREE.Vector3(.03,-.05,-.37),new THREE.Vector3(.26,-.05,-.3)]);tail.add(mesh(new THREE.TubeGeometry(curve,20,.08,8,false),fur));g.add(tail);
 for(let i=0;i<3;i++){const mark=box(.05,.014,.23,stripe,-.2+i*.14,.458,0,.008);mark.rotation.y=-.12;body.add(mark);mark.position.y-=body.position.y;}
 g.userData.cat=true;break;
}
default:g.add(box(.95,.025,.95,cream,0,.015,0));}return g;}

/** Compatibility hook for isolated waterfall previews; full scenes use one cached animator. */
const waterfallAnimators=new WeakMap<THREE.Object3D,SceneryAnimator>();
export function animateWaterfall(root:THREE.Object3D,seconds:number,reduced=false){let animator=waterfallAnimators.get(root);if(!animator){animator=createSceneryAnimator(root);waterfallAnimators.set(root,animator);}animator.update(seconds,reduced);}

/** Disposable translucent copy. It never alters the shared palette or the authored board. */
export function placementGhost(p:PlacedPart){
 const ground=['fairway','sand','ice','rough','water'].includes(p.partId),g=new THREE.Group();
 if(!ground)g.add(partMesh({...p,x:0,y:0,elevation:0}));
 if(ground)g.add(box(.98,.07,.98,'#63bea0',0,.055,0,.015));
 return finishPlacementGhost(g);
}
function finishPlacementGhost(g:THREE.Group){
 const clones=new Map<THREE.Material,THREE.Material>();
 g.traverse(o=>{const drawable=o as THREE.Mesh;if(!drawable.material)return;drawable.castShadow=false;drawable.receiveShadow=false;drawable.renderOrder=12;const convert=(source:THREE.Material)=>{let copy=clones.get(source);if(!copy){copy=source.clone();copy.transparent=true;copy.opacity=.5;copy.depthWrite=false;copy.vertexColors=false;if('color' in copy)(copy as THREE.MeshStandardMaterial).color.set('#399d7d');clones.set(source,copy);if(!isSharedMaterial(source))source.dispose();}return copy;};drawable.material=Array.isArray(drawable.material)?drawable.material.map(convert):convert(drawable.material);});
 g.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(g),points=[new THREE.Vector3(bounds.min.x,.075,bounds.min.z),new THREE.Vector3(bounds.max.x,.075,bounds.min.z),new THREE.Vector3(bounds.max.x,.075,bounds.max.z),new THREE.Vector3(bounds.min.x,.075,bounds.max.z),new THREE.Vector3(bounds.min.x,.075,bounds.min.z)];
 const outline=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:'#267754',transparent:true,opacity:.95,depthTest:false}));outline.userData.placementFootprint=true;outline.renderOrder=15;g.add(outline);g.userData.placementGhost=true;return g;
}
export function colorPlacementGhost(g:THREE.Object3D,valid:boolean){g.traverse(o=>{const drawable=o as THREE.Mesh;for(const material of Array.isArray(drawable.material)?drawable.material:drawable.material?[drawable.material]:[])if('color' in material)(material as THREE.MeshStandardMaterial).color.set(valid?'#399d7d':'#d75f4b');});}

/** Decorative geometry only; placement metadata never enters the collider list. */
export const COURSE_GARDEN_Y=-.77,COURSE_BOARD_TOP_Y=-.06;
function decorationBaseY(hole:Pick<HoleSnapshot,'width'|'height'>,bounds:{minX:number;maxX:number;minY:number;maxY:number}){return bounds.maxX>=-.125&&bounds.minX<=hole.width+.125&&bounds.maxY>=-.125&&bounds.minY<=hole.height+.125?COURSE_BOARD_TOP_Y:COURSE_GARDEN_Y;}
export function courseSceneryBaseY(hole:Pick<HoleSnapshot,'width'|'height'>,p:SceneryPlacement){return decorationBaseY(hole,sceneryFootprint(p));}
export function sceneryMesh(p:SceneryPlacement,automatic=false,baseY=0){
 const g=studioProp(p.assetId);g.position.set(p.x,baseY,p.y);g.rotation.y=-p.rotation*Math.PI/180;g.scale.setScalar(p.scale);g.userData.sceneryAsset=p.assetId;g.userData.sceneryPlacement={...p};g.userData.automaticScenery=automatic;if(!automatic)g.userData.sceneryId=p.id;return g;
}
export function sceneryPlacementGhost(p:SceneryPlacement){
 const g=new THREE.Group(),model=sceneryMesh({...p,x:0,y:0});model.position.y=0;g.add(model);g.userData.sceneryPreview=true;return finishPlacementGhost(g);
}
/** Stable theme dressing is presentation, never a mutation of a published snapshot. */
export function themeScenery(hole:HoleSnapshot):SceneryPlacement[]{
 const assets:SceneryPlacement['assetId'][]=hole.theme==='boardwalk'?['garden-gazebo','lily-pond','picnic-nook','lantern-post']:hole.theme==='clockwork'?['stone-arch','wishing-well','birdhouse','lantern-post']:hole.theme==='cloudberry'?['garden-gazebo','mushroom-grove','lily-pond','flower-cart']:['tea-cottage','flower-cart','bunny-topiary','lavender-planter'];
 const result:SceneryPlacement[]=[];
 for(const [index,assetId] of assets.entries()){
  const asset=SCENERY_ASSETS.find(a=>a.id===assetId)!,scale=.85,w=asset.width*scale,d=asset.depth*scale;
  const spots=[[-w/2-.6,hole.height*.23],[hole.width+w/2+.6,hole.height*.62],[hole.width*.7,-d/2-.6],[-w/2-.6,hole.height*.83],[hole.width*.25,hole.height+d/2+.6]];
  for(let offset=0;offset<spots.length;offset++){const [x,y]=spots[(index+offset)%spots.length],candidate:SceneryPlacement={id:'theme-scenery-'+index,assetId,x,y,rotation:0,scale};if(!sceneryPlacementIssue({...hole,scenery:[...(hole.scenery??[]),...result]},candidate)){result.push(candidate);break;}}
 }
 return result;
}

// Reusable scenery with selected, recolored Kenney CC0 props; no colliders.
export function decoration(kind:string,x:number,z:number,scale=1){const g=new THREE.Group();g.position.set(x,-.08,z);g.scale.setScalar(scale);g.userData.decorationKind=kind;const green='#507d5c',light='#83a875',cream='#f5e9ce',wood='#b88559',coral='#ed8c74',phase=x*.37+z*.23;switch(kind){
case 'tree':{const variants=['tree_oak','tree_detailed','tree_pineRoundC'] as const,seed=Math.abs(Math.round(x*17+z*31)),tree=licensedProp(variants[seed%3],2.05);tree.rotation.y=seed*.73;tree.userData.scenerySway={amplitude:.042,speed:1.15,phase};g.add(tree);break;}
case 'planter':{g.add(box(1.1,.38,.6,cream,0,.12,0),box(.98,.03,.47,'#5e6645',0,.32,0));for(let i=0;i<3;i++){const bush=licensedProp('plant_bushDetailed',.38);bush.position.set(-.32+i*.32,.33,0);bush.scale.x*=.72;bush.scale.z*=.72;bush.userData.scenerySway={amplitude:.065,speed:1.7,phase:phase+i*.9};g.add(bush);}break;}
case 'flower':{const variants=['flower_redA','flower_yellowB','flower_purpleA'] as const,seed=Math.abs(Math.round(x*13+z*7));for(let i=0;i<3;i++){const flower=licensedProp(variants[(seed+i)%3],.34+i*.045);flower.position.set((i-1)*.16,0,i===1?-.1:.07);flower.rotation.y=i*2.1;flower.userData.scenerySway={amplitude:.14,speed:1.85,phase:phase+i*1.3};g.add(flower);}break;}
case 'rock':g.add(licensedProp('rock_largeC',.28));break;
case 'bench':g.add(box(1,.12,.43,wood,0,.4,0),box(1,.3,.12,cream,0,.66,-.2),box(.12,.4,.4,cream,-.32,.18,0),box(.12,.4,.4,cream,.32,.18,0));break;
case 'lantern':g.add(cylinder(.04,.8,wood,0,.4,0),box(.28,.3,.28,'#efcc75',0,.95,0),box(.4,.06,.4,inkColor(),0,1.12,0));break;
case 'mushroom':g.add(licensedProp('mushroom_redGroup',.4));break;
case 'can':g.add(cylinder(.25,.65,'#efb75e',0,.3,0),cylinder(.23,.03,cream,0,.64,0),ring(.08,.025,'#9aa499',0,.67,0));break;
case 'shell':g.add(sphere(.35,'#f3c5a8',0,.12,0));for(let i=-2;i<=2;i++)g.add(box(.025,.03,.4,cream,i*.085,.38,0));break;
case 'gear':g.add(cylinder(.4,.12,'#eac765',0,.1,0));for(let i=0;i<8;i++){const a=i*Math.PI/4;const b=box(.2,.14,.2,'#eac765',Math.cos(a)*.4,.1,Math.sin(a)*.4);b.rotation.y=a;g.add(b);}g.add(cylinder(.14,.15,wood,0,.13,0));break;
case 'arch':g.add(box(.18,1.4,.18,cream,-.6,.6,0),box(.18,1.4,.18,cream,.6,.6,0),box(1.4,.18,.22,cream,0,1.3,0));break;
case 'windmill':g.add(licensedProp('structure-windmill',1.75));break;
}return g;}
const inkColor=()=> '#18342f';
type TileInstance={x:number;y:number;z:number;sx:number;sy:number;sz:number;rotation?:number};
/** Hundreds of tiles share one draw call per material, including cliffs and surface marks. */
function tileBatch(color:string,instances:TileInstance[],label:string){
 const result=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),mat(color),instances.length),matrix=new THREE.Matrix4(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3(),position=new THREE.Vector3();
 instances.forEach((tile,i)=>{position.set(tile.x,tile.y,tile.z);scale.set(tile.sx,tile.sy,tile.sz);rotation.setFromAxisAngle(new THREE.Vector3(0,1,0),tile.rotation??0);matrix.compose(position,rotation,scale);result.setMatrixAt(i,matrix);});
 result.instanceMatrix.needsUpdate=true;result.receiveShadow=true;result.castShadow=label==='terrainSupports';result.userData[label]=true;result.computeBoundingBox();result.computeBoundingSphere();return result;
}
export function buildBoard(hole:HoleSnapshot,edit=false){
 const g=new THREE.Group();g.add(box(hole.width+.38,.55,hole.height+.38,'#d0b792',hole.width/2,-.43,hole.height/2,.16),box(hole.width+.25,.12,hole.height+.25,'#f1e3c6',hole.width/2,-.12,hole.height/2,.08));
 const colors={fairway:'#73b76a',sand:'#e5c88e',water:'#72c5dd',rough:'#54985b',ice:'#b9e2da'},batches=new Map<string,TileInstance[]>(),supports:TileInstance[]=[],trim:TileInstance[]=[],raisedGrid:number[]=[];
 const add=(color:string,tile:TileInstance)=>{if(!batches.has(color))batches.set(color,[]);batches.get(color)!.push(tile);};
 for(const cell of hole.surfaces){
  const height=cell.elevation??0,x=cell.x+.5,z=cell.y+.5;
  add(cell.kind==='fairway'&&cell.y%2?'#79bc70':colors[cell.kind],{x,y:height-.035,z,sx:1,sy:.12,sz:1});
  if(height>0){supports.push({x,y:height/2-.06,z,sx:.985,sy:height,sz:.985});trim.push({x,y:height-.14,z,sx:1,sy:.1,sz:1});}
  if(cell.kind==='sand'||cell.kind==='rough')for(let j=0;j<3;j++)add(cell.kind==='rough'?'#397647':'#c4a96d',{x:cell.x+.22+j*.25,y:height+.033,z:cell.y+.25+(j%2)*.4,sx:.05,sy:.008,sz:cell.kind==='rough'?.16:.045});
  if(cell.kind==='ice'||cell.kind==='water')for(let j=0;j<2;j++)add(cell.kind==='ice'?'#e2f3ea':'#c1e7ec',{x:cell.x+.28+j*.35,y:height+.033,z:cell.y+.32+j*.36,sx:.36,sy:.008,sz:.025,rotation:cell.kind==='ice'?-.65:0});
  if(edit&&height>0)for(const [ax,az,bx,bz] of [[0,0,1,0],[1,0,1,1],[1,1,0,1],[0,1,0,0]])raisedGrid.push(cell.x+ax,height+.045,cell.y+az,cell.x+bx,height+.045,cell.y+bz);
 }
 for(const [color,instances] of batches)g.add(tileBatch(color,instances,'terrainSurface'));
 if(supports.length)g.add(tileBatch('#c6a97e',supports,'terrainSupports'),tileBatch('#e6c996',trim,'terrainTrim'));
 for(const p of hole.objects)g.add(partMesh(p,hole));
 if(edit){
  const points:number[]=[];for(let x=0;x<=hole.width;x++)points.push(x,.045,0,x,.045,hole.height);for(let z=0;z<=hole.height;z++)points.push(0,.045,z,hole.width,.045,z);points.push(...raisedGrid);
  const grid=new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(points,3)),new THREE.LineBasicMaterial({color:'#edf4c9',transparent:true,opacity:.4}));grid.userData.terrainGrid=true;g.add(grid);
 }
 for(const p of hole.scenery??[])g.add(sceneryMesh(p,false,courseSceneryBaseY(hole,p)));
 const dressing=themeScenery(hole);for(const p of dressing)g.add(sceneryMesh(p,true,courseSceneryBaseY(hole,p)));
 // A few planted accents retain the animated foliage without crowding the props.
 const occupied=[...(hole.scenery??[]),...dressing].map(sceneryFootprint);
 for(const accent of [decoration('tree',hole.width+1.3,hole.height-1,1),decoration('flower',1.2,-.8,.9)]){const b=new THREE.Box3().setFromObject(accent),overlap=occupied.some(a=>b.min.x<a.maxX+.1&&b.max.x>a.minX-.1&&b.min.z<a.maxY+.1&&b.max.z>a.minY-.1)||hole.surfaces.some(cell=>b.min.x<cell.x+1+.35&&b.max.x>cell.x-.35&&b.min.z<cell.y+1+.35&&b.max.z>cell.y-.35);if(!overlap){accent.position.y=decorationBaseY(hole,{minX:b.min.x,maxX:b.max.x,minY:b.min.z,maxY:b.max.z});g.add(accent);}else accent.traverse(node=>{const mesh=node as THREE.Mesh;mesh.geometry?.dispose();for(const material of Array.isArray(mesh.material)?mesh.material:mesh.material?[mesh.material]:[])if(!isSharedMaterial(material))material.dispose();});}return g;
}
