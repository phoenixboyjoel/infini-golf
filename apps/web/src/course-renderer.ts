import * as THREE from 'three';
import {LEGACY_PHYSICS_VERSION,SCENERY_ASSETS,type HoleSnapshot,type PlacedPart} from '@infini-golf/shared';
import {waterfallArchitecture,windmillArchitecture,windmillSails,type ArtShape} from './obstacle-art';

/** The scene owns geometry, controls and simulation. Renderers only present that scene. */
export interface CourseRenderer {
 readonly mode:'webgl'|'compatible-webgl'|'canvas';
 readonly domElement:HTMLCanvasElement;
 shadowMap:{enabled:boolean;type:THREE.ShadowMapType;needsUpdate:boolean};
 outputColorSpace:string;
 renderLists:{dispose:()=>void};
 setPixelRatio(ratio:number):void;
 setSize(width:number,height:number,updateStyle?:boolean):void;
 setClearColor(color:THREE.ColorRepresentation,alpha?:number):void;
 render(scene:THREE.Scene,camera:THREE.Camera):void;
 dispose():void;
 forceContextLoss():void;
}
export interface CourseRendererOptions {
 /** Recover a lost GPU context without rebuilding the scene or its simulation. */
 forceCanvas?:boolean;
 /** Injectable browser boundaries keep failure selection testable without a GPU. */
 createCanvas?:()=>HTMLCanvasElement;
 createWebGLRenderer?:(parameters:THREE.WebGLRendererParameters)=>THREE.WebGLRenderer;
}
export function createCourseRenderer(hole:HoleSnapshot,options:CourseRendererOptions={}):CourseRenderer {
 const canvas=options.createCanvas??(()=>document.createElement('canvas'));
 if(options.forceCanvas)return new CanvasCourseRenderer(hole,canvas());
 const webgl=options.createWebGLRenderer??(parameters=>new THREE.WebGLRenderer(parameters));
 for(const [index,settings] of [{antialias:true,powerPreference:'default'},{antialias:false,powerPreference:'low-power'}].entries()){
  const element=canvas();
  try{return Object.assign(webgl({canvas:element,alpha:true,failIfMajorPerformanceCaveat:false,...settings} as THREE.WebGLRendererParameters),{mode:index===0?'webgl' as const:'compatible-webgl' as const});}
  catch{element.remove();}
 }
 // A canvas that acquired a WebGL context cannot later acquire a 2D context.
 return new CanvasCourseRenderer(hole,canvas());
}

type Point=[number,number,number];
type Shape={points:Point[];fill?:string;stroke?:string;width?:number;closed?:boolean;alpha?:number;dash?:boolean};
type Draw={points:[number,number][];depth:number;fill?:string;stroke?:string;width:number;closed:boolean;alpha:number;dash:boolean};
const PALETTE={fairway:'#73b76a',sand:'#e5c88e',water:'#72c5dd',rough:'#54985b',ice:'#b9e2da'};
const INK='#18342f',CREAM='#efe0be',CORAL='#ee765f';
const ring=(radius:number,y:number,x=0,z=0,segments=20):Point[]=>Array.from({length:segments},(_,i)=>{const a=i*Math.PI*2/segments;return [x+Math.cos(a)*radius,y,z+Math.sin(a)*radius];});
const rectangle=(w:number,d:number,y=0,x=0,z=0):Point[]=>[[x-w/2,y,z-d/2],[x+w/2,y,z-d/2],[x+w/2,y,z+d/2],[x-w/2,y,z+d/2]];
const visible=(object:THREE.Object3D):boolean=>{for(let node:THREE.Object3D|null=object;node;node=node.parent)if(!node.visible)return false;return true;};
const materialColor=(object:THREE.Object3D,fallback:string)=>{const m=(object as THREE.Mesh).material,material=Array.isArray(m)?m[0]:m;return material&&'color' in material?(material.color as THREE.Color).getStyle():fallback;};

/** Bounded original silhouettes for browsers without a GPU; dimensions match the art catalog. */
export function sceneryProxy(assetId:string,tint?:string):Shape[]{
 const asset=SCENERY_ASSETS.find(a=>a.id===assetId);if(!asset)return [];const shapes:Shape[]=[],{width:w,depth:d,height:h}=asset;
 const poly=(points:Point[],color:string)=>shapes.push({points,fill:tint??color,stroke:tint??INK,width:.7});
 const block=(width:number,height:number,depth:number,color:string,x=0,y=0,z=0)=>{const low=rectangle(width,depth,y,x,z),high=rectangle(width,depth,y+height,x,z);poly(high,color);for(let i=0;i<4;i++)poly([low[i],low[(i+1)%4],high[(i+1)%4],high[i]],color);};
 const disc=(r:number,y:number,color:string,x=0,z=0,sx=1,sz=1)=>poly(ring(r,y,x,z).map(([px,py,pz])=>[x+(px-x)*sx,py,z+(pz-z)*sz]),color);
 const roof=(y:number,height:number,color:string)=>{poly([[-w/2,y,-d/2],[w/2,y,-d/2],[0,y+height,0]],color);poly([[w/2,y,-d/2],[w/2,y,d/2],[0,y+height,0]],color);poly([[w/2,y,d/2],[-w/2,y,d/2],[0,y+height,0]],color);poly([[-w/2,y,d/2],[-w/2,y,-d/2],[0,y+height,0]],color);};
 const leaf=(x:number,y:number,z:number,r:number,color='#83a875')=>disc(r,y,color,x,z,1,.75);
 switch(assetId){
  case 'tea-cottage':block(w*.85,h*.6,d*.84,'#f3dab0');roof(h*.6,h*.4,'#ca7868');block(w*.2,h*.37,.035,'#647b66',0,0,d*.43);for(const x of [-w*.27,w*.27]){block(w*.19,h*.17,.04,'#a8d4c4',x,h*.28,d*.43);block(w*.23,h*.06,.12,'#b48b65',x,h*.2,d*.45);leaf(x,h*.29,d*.45,.12,'#b493c2');}break;
  case 'garden-gazebo':block(w,.12,d,'#c6ac84');for(const x of [-w*.37,w*.37])for(const z of [-d*.37,d*.37])block(.1,h*.72,.1,CREAM,x,.12,z);roof(h*.72,h*.28,'#6a9e86');block(w*.67,.08,.23,'#ba976e',0,.45,-d*.32);break;
  case 'flower-cart':block(w*.8,h*.3,d*.78,'#b89469',0,h*.2);block(w,h*.08,d,'#eed4a1',0,h*.5);for(const x of [-w*.3,w*.3])poly(Array.from({length:16},(_,i)=>[x+Math.cos(i*Math.PI/8)*.22,.24+Math.sin(i*Math.PI/8)*.22,d*.43]),'#6c715d');for(let i=0;i<5;i++)leaf((i-2)*w*.15,h*(.69+(i%2)*.11),0,w*.14,i%2?'#b094bf':'#e9937e');break;
  case 'wishing-well':disc(w*.42,h*.24,'#bdbea0',0,0,1,d/w);disc(w*.28,h*.245,'#497c81',0,0,1,d/w);for(const x of [-w*.36,w*.36])block(.12,h*.68,.12,'#b48b65',x);roof(h*.72,h*.28,'#779981');break;
  case 'lily-pond':disc(w*.49,.09,'#c6bea0',0,0,1,d/w);disc(w*.43,.11,'#73bcc4',0,0,1,d/w);leaf(-w*.18,.13,0,w*.1);leaf(w*.2,.14,-d*.16,w*.12);leaf(w*.1,h*.66,d*.16,w*.055,'#e5a1ad');break;
  case 'picnic-nook':block(w*.87,.12,d*.4,'#b8966c',0,h*.72);for(const z of [-d*.39,d*.39]){block(w,.1,d*.16,CREAM,0,h*.38,z);for(const x of [-w*.32,w*.32])block(.13,h*.45,.13,'#b8966c',x,0,z);}block(.17,.12,.16,'#f3e1bd',w*.2,h*.84);break;
  case 'lantern-post':block(.1,h*.75,.1,'#557663');block(w*.68,h*.22,d*.68,'#edcc7b',0,h*.72);roof(h*.94,h*.06,'#476757');break;
  case 'lavender-planter':block(w,h*.35,d,CREAM);for(let i=0;i<5;i++){leaf((i-2)*w*.16,h*.55,0,w*.12);block(.045,h*(.25+(i%2)*.15),.045,'#aa8fbb',(i-2)*w*.16,h*.57,0);}break;
  case 'mushroom-grove':for(let i=0;i<3;i++){const x=(i-1)*w*.29,y=h*(.55+(i%2)*.28);block(.09,y,.09,CREAM,x);leaf(x,y,0,w*.21,i%2?'#de8e7b':'#c87365');leaf(x,y+.035,.025,w*.05,CREAM);}break;
  case 'birdhouse':block(.09,h*.55,.09,'#b18d68');block(w*.76,h*.3,d*.78,CREAM,0,h*.5);roof(h*.8,h*.2,'#c97b69');poly(Array.from({length:16},(_,i)=>[Math.cos(i*Math.PI/8)*w*.1,h*.66+Math.sin(i*Math.PI/8)*w*.1,d*.4]),INK);break;
  case 'bunny-topiary':disc(w*.45,h*.14,'#c9bd9f',0,0,1,d/w);leaf(0,h*.5,0,w*.42,'#619273');leaf(w*.1,h*.74,0,w*.26,'#84a87b');for(const x of [0,w*.25])block(w*.1,h*.28,d*.2,'#84a87b',x,h*.71);break;
  case 'stone-arch':for(const x of [-w*.4,w*.4])block(w*.19,h*.77,d,'#b8bfa1',x);block(w,h*.23,d,'#c4c8aa',0,h*.77);for(let i=0;i<4;i++)leaf(-w*.38,h*(.35+i*.17),d*.2,w*.105);break;
 }
 return shapes;
}

/** Semantic geometry, never a software rasterizer for the full decorative triangle mesh. */
class CanvasCourseRenderer implements CourseRenderer {
 readonly mode='canvas' as const;
 shadowMap={enabled:false,type:THREE.PCFShadowMap as THREE.ShadowMapType,needsUpdate:false};
 outputColorSpace:string=THREE.SRGBColorSpace;
 renderLists={dispose:()=>{this.terrainCache=[];this.baseCache=undefined;this.cameraKey='';}};
 private context:CanvasRenderingContext2D;
 private width=1;private height=1;private ratio=1;private disposed=false;
 private clear='#e7eadb';private clearAlpha=0;
 private base:Shape;private baseCache:Draw|undefined;
 private terrain:Shape[]=[];private terrainCache:Draw[]=[];private cameraKey='';
 private projection=new THREE.Matrix4();private point=new THREE.Vector3();
 private cells=new Map<string,HoleSnapshot['surfaces'][number]>();
 private obstacleArt=new Map<string,{architecture:ArtShape[];sails?:ArtShape[]}>();
 constructor(private hole:HoleSnapshot,readonly domElement:HTMLCanvasElement){
  const context=domElement.getContext('2d',{alpha:true});if(!context)throw Error('The browser could not create a drawing surface. Reload the game to retry.');this.context=context;
  for(const cell of hole.surfaces)this.cells.set(cell.x+','+cell.y,cell);
  for(const p of hole.objects){const cream=p.editionId?'#ebc765':p.styleId?.startsWith('moss-')?'#bdc4af':CREAM;
   if(p.partId==='windmill')this.obstacleArt.set(p.id,{architecture:windmillArchitecture(p.config.width??1.8,cream,false),sails:windmillSails(cream,false)});
   else if(p.partId==='waterfall')this.obstacleArt.set(p.id,{architecture:waterfallArchitecture(p.config.length??2.5,p.config.width??1.8,p.config.rise??2,cream,false)});
  }
  // The board spans every tile. Its average depth cannot order it against
  // individual cells; it is always the background, including after camera turns.
  this.base={points:rectangle(hole.width+.35,hole.height+.35,-.1,hole.width/2,hole.height/2),fill:'#cfb894',stroke:'#b59b73'};
  for(const cell of hole.surfaces){
   const x=cell.x,z=cell.y,y=cell.elevation??0;
   this.terrain.push({points:rectangle(1,1,y,x+.5,z+.5),fill:cell.kind==='fairway'&&z%2?'#79bc70':PALETTE[cell.kind],stroke:'rgba(24,52,47,.08)',width:.5});
   const edges:Array<[number,number,Point,Point]>=[[0,-1,[x,y,z],[x+1,y,z]],[1,0,[x+1,y,z],[x+1,y,z+1]],[0,1,[x+1,y,z+1],[x,y,z+1]],[-1,0,[x,y,z+1],[x,y,z]]];
   for(const [dx,dz,a,b] of edges){const lower=this.cells.get((x+dx)+','+(z+dz))?.elevation??0;if(y>lower)this.terrain.push({points:[a,b,[b[0],lower,b[2]],[a[0],lower,a[2]]],fill:dx?'#bea079':'#ceb28b',stroke:'#dfc59b',width:.5});}
   if(cell.kind==='water'||cell.kind==='ice')this.terrain.push({points:[[x+.15,y+.006,z+.35],[x+.8,y+.006,z+.35]],stroke:cell.kind==='water'?'#c1e7ec':'#f1fbfa',width:1});
  }
 }
 setPixelRatio(ratio:number){this.ratio=Math.max(.5,Math.min(2,Number.isFinite(ratio)?ratio:1));this.setSize(this.width,this.height,false);}
 setSize(width:number,height:number,updateStyle=true){this.width=Math.max(1,width);this.height=Math.max(1,height);this.domElement.width=Math.round(this.width*this.ratio);this.domElement.height=Math.round(this.height*this.ratio);if(updateStyle){this.domElement.style.width=this.width+'px';this.domElement.style.height=this.height+'px';}this.cameraKey='';}
 setClearColor(color:THREE.ColorRepresentation,alpha=1){this.clear=new THREE.Color(color).getStyle();this.clearAlpha=alpha;}
 dispose(){this.disposed=true;this.renderLists.dispose();this.obstacleArt.clear();}
 forceContextLoss(){/* There is no GPU context in compatibility mode. */}
 private project(shape:Shape,matrix?:THREE.Matrix4):Draw|undefined {
  let depth=0;const points:[number,number][]=[];
  for(const p of shape.points){this.point.set(...p);if(matrix)this.point.applyMatrix4(matrix);this.point.applyMatrix4(this.projection);if(!Number.isFinite(this.point.x+this.point.y+this.point.z))return;depth+=this.point.z;points.push([(this.point.x+1)*this.width/2,(1-this.point.y)*this.height/2]);}
  if(!points.length||Math.max(...points.map(p=>p[0]))< -20||Math.min(...points.map(p=>p[0]))>this.width+20||Math.max(...points.map(p=>p[1]))< -20||Math.min(...points.map(p=>p[1]))>this.height+20)return;
  return {...shape,points,depth:depth/points.length,width:shape.width??1,closed:shape.closed??true,alpha:shape.alpha??1,dash:shape.dash??false};
 }
 private paint(draw:Draw){
  const c=this.context;c.globalAlpha=draw.alpha;c.lineWidth=draw.width;c.lineJoin='round';c.lineCap='round';c.setLineDash(draw.dash?[6,4]:[]);c.beginPath();draw.points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));if(draw.closed)c.closePath();if(draw.fill){c.fillStyle=draw.fill;c.fill();}if(draw.stroke){c.strokeStyle=draw.stroke;c.stroke();}
 }
 render(scene:THREE.Scene,camera:THREE.Camera){
  if(this.disposed)return;scene.updateMatrixWorld(true);camera.updateMatrixWorld();this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const key=this.projection.elements.join(',')+':'+this.width+':'+this.height;
  if(key!==this.cameraKey){this.baseCache=this.project(this.base);this.terrainCache=this.terrain.map(shape=>this.project(shape)).filter((p):p is Draw=>!!p).sort((a,b)=>b.depth-a.depth);this.cameraKey=key;}
  const drawings:Draw[]=[],overlays:Draw[]=[],parts=new Map<string,THREE.Object3D>(),scenery:THREE.Object3D[]=[],roles:THREE.Object3D[]=[];
  // Feedback is a fixed pool of tagged direct children, not decorative triangles.
  let feedbackCount=0;
  for(const root of scene.children){if(root.userData.partId)parts.set(root.userData.partId,root);if(root.userData.sceneryAsset&&!root.userData.placementGhost)scenery.push(root);for(const child of root.children){if(child.userData.partId)parts.set(child.userData.partId,child);if(child.userData.sceneryAsset&&!root.userData.placementGhost&&scenery.length<52)scenery.push(child);if(feedbackCount<40&&['feedback-ring','feedback-mote'].includes(child.userData.courseRole)){roles.push(child);feedbackCount++;}}if(root.userData.courseRole||root.userData.placementGhost)roles.push(root);}
  roles.sort((a,b)=>Number(!String(a.userData.courseRole).startsWith('feedback-'))-Number(!String(b.userData.courseRole).startsWith('feedback-')));
  const add=(shape:Shape,matrix?:THREE.Matrix4,overlay=false)=>{const p=this.project(shape,matrix);if(p)(overlay?overlays:drawings).push(p);};
  for(const object of scenery)if(visible(object))for(const shape of sceneryProxy(object.userData.sceneryAsset))add(shape,object.matrixWorld);
  for(const part of this.hole.objects){const object=parts.get(part.id);if(object&&!visible(object))continue;const matrix=object?.matrixWorld??new THREE.Matrix4().compose(new THREE.Vector3(part.x,part.elevation??this.cells.get(Math.floor(part.x)+','+Math.floor(part.y))?.elevation??0,part.y),new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),-(part.config.direction??part.rotation)*Math.PI/180),new THREE.Vector3(1,1,1));this.part(part,object,shape=>add(shape,matrix));}
  for(const object of roles){if(!visible(object))continue;const role=object.userData.courseRole;
   if(role==='ball'){
    const p=object.getWorldPosition(new THREE.Vector3()),center=p.clone().project(camera),cx=(center.x+1)*this.width/2,cy=(1-center.y)*this.height/2;
    // Project the scaled sphere's three axes. Their covariance gives its
    // silhouette, including squash in a rotated local frame and cup sinking.
    const axes=[[.145,0,0],[0,.145,0],[0,0,.145]].map(v=>{const q=new THREE.Vector3(...v).applyMatrix4(object.matrixWorld).project(camera);return [(q.x-center.x)*this.width/2,-(q.y-center.y)*this.height/2];});
    const xx=axes.reduce((s,v)=>s+v[0]*v[0],0),yy=axes.reduce((s,v)=>s+v[1]*v[1],0),xy=axes.reduce((s,v)=>s+v[0]*v[1],0),spread=Math.hypot(xx-yy,2*xy),angle=spread<1e-9?0:Math.atan2(2*xy,xx-yy)/2,a=Math.sqrt(Math.max(0,(xx+yy+spread)/2)),b=Math.sqrt(Math.max(0,(xx+yy-spread)/2));
    overlays.push({points:Array.from({length:24},(_,i)=>{const t=i*Math.PI/12;return [cx+Math.cos(t)*a*Math.cos(angle)-Math.sin(t)*b*Math.sin(angle),cy+Math.cos(t)*a*Math.sin(angle)+Math.sin(t)*b*Math.cos(angle)];}),depth:-2,fill:materialColor(object,'#fffdf2'),stroke:INK,width:Math.min(1.5,Math.max(.5,b*.2)),closed:true,alpha:1,dash:false});
    const stripe=object.children.find(child=>visible(child)&&(child as THREE.Mesh).geometry?.type==='TorusGeometry') as THREE.Mesh<THREE.TorusGeometry>|undefined;
    if(stripe){const radius=stripe.geometry.parameters.radius,towardCamera=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,2);let points:Point[]=[];const flush=()=>{if(points.length>1)add({points,stroke:materialColor(stripe,'#729582'),width:Math.max(.7,Math.min(1.5,b*.17)),closed:false},undefined,true);points=[];};for(let i=0;i<=32;i++){const t=i*Math.PI/16,v=new THREE.Vector3(Math.cos(t)*radius,Math.sin(t)*radius,0).applyMatrix4(stripe.matrixWorld);if(v.clone().sub(p).dot(towardCamera)>=-.0001)points.push(v.toArray());else flush();}flush();}
   }else if(role==='feedback-ring'){
    const material=(object as THREE.Mesh).material as THREE.MeshBasicMaterial;add({points:Array.from({length:32},(_,i)=>[Math.cos(i*Math.PI/16),Math.sin(i*Math.PI/16),0]),stroke:materialColor(object,'#f5d681'),width:1.8,alpha:material.opacity},object.matrixWorld,true);
   }else if(role==='feedback-mote'){
    const p=object.getWorldPosition(new THREE.Vector3()),scale=object.getWorldScale(new THREE.Vector3()),right=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0),up=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1),radius=Math.max(scale.x,scale.y,scale.z),material=(object as THREE.Mesh).material as THREE.MeshBasicMaterial;
    add({points:Array.from({length:8},(_,i)=>p.clone().addScaledVector(right,Math.cos(i*Math.PI/4)*radius).addScaledVector(up,Math.sin(i*Math.PI/4)*radius).toArray()),fill:materialColor(object,'#fff4cb'),alpha:material.opacity},undefined,true);
   }else if(role==='cup-skip'){const material=(object as THREE.Mesh).material as THREE.MeshBasicMaterial;add({points:Array.from({length:32},(_,i)=>[Math.cos(i*Math.PI/16),Math.sin(i*Math.PI/16),0]),stroke:materialColor(object,'#ebc765'),width:2.5,alpha:material.opacity},object.matrixWorld,true);
   }else if(role==='selection'||role==='ball-halo'){const radius=role==='selection'?.52:.24;add({points:Array.from({length:24},(_,i)=>[Math.cos(i*Math.PI/12)*radius,Math.sin(i*Math.PI/12)*radius,0]),stroke:role==='selection'?'#ffe598':'#fffce7',width:role==='selection'?3:1.5},object.matrixWorld,true);
   }else if(role==='aim'||role==='aim-line'){
    const line=role==='aim'?(object as THREE.ArrowHelper).line:object as THREE.Line;if(!line?.geometry)continue;const position=line.geometry.getAttribute('position');if(!position)continue;const points:Point[]=[];for(let i=0;i<Math.min(position.count,64);i++)points.push([position.getX(i),position.getY(i),position.getZ(i)]);const draw=this.project({points,stroke:materialColor(line,'#fff8d9'),width:3,closed:false,dash:(line.material as THREE.LineDashedMaterial).isLineDashedMaterial},line.matrixWorld);if(draw){overlays.push(draw);if(role==='aim'&&draw.points.length>1){const end=draw.points.at(-1)!,before=draw.points.at(-2)!,angle=Math.atan2(end[1]-before[1],end[0]-before[0]);overlays.push({...draw,points:[[end[0]-9*Math.cos(angle-.5),end[1]-9*Math.sin(angle-.5)],end,[end[0]-9*Math.cos(angle+.5),end[1]-9*Math.sin(angle+.5)]],dash:false});}}
   }else if(object.userData.sceneryPreview){const model=object.children.find(child=>child.userData.sceneryAsset);if(model){const mesh=model.children.find(child=>(child as THREE.Mesh).material)??model,color=materialColor(mesh,'#399d7d');for(const shape of sceneryProxy(model.userData.sceneryAsset,color))add({...shape,alpha:.5},model.matrixWorld,true);}
   }else if(role==='phase'||role==='brush'||role==='placement'||object.userData.placementGhost){let count=0;object.traverse(node=>{if(count>=128||!visible(node))return;const mesh=node as THREE.Mesh;if(!mesh.geometry)return;count++;mesh.geometry.computeBoundingBox();const b=mesh.geometry.boundingBox;if(!b)return;add({points:rectangle(b.max.x-b.min.x,b.max.z-b.min.z,b.max.y,(b.max.x+b.min.x)/2,(b.max.z+b.min.z)/2),fill:materialColor(node,'#79d9eb'),stroke:materialColor(node,'#79d9eb'),width:1.5,alpha:.5},node.matrixWorld,true);});}
  }
  // Compatibility mode deliberately keeps gameplay parts readable over terrain.
  // Sorting broad ramps against individual floor cells by average depth masks
  // parts of the ramp. Separate layers trade cliff occlusion for reliable cues:
  // base -> depth-sorted terrain -> depth-sorted parts -> ball/aim/editor overlays.
  drawings.sort((a,b)=>b.depth-a.depth);const c=this.context;c.setTransform(this.ratio,0,0,this.ratio,0,0);c.clearRect(0,0,this.width,this.height);if(this.clearAlpha>0){c.globalAlpha=this.clearAlpha;c.fillStyle=this.clear;c.fillRect(0,0,this.width,this.height);}if(this.baseCache)this.paint(this.baseCache);for(const draw of this.terrainCache)this.paint(draw);for(const draw of drawings)this.paint(draw);for(const draw of overlays)this.paint(draw);c.globalAlpha=1;c.setLineDash([]);
 }
 private part(p:PlacedPart,node:THREE.Object3D|undefined,add:(shape:Shape)=>void){
  const cream=p.editionId?'#ebc765':CREAM;
  const polygon=(points:Point[],fill:string,stroke=INK)=>add({points,fill,stroke,width:.8});
  const line=(points:Point[],color=cream,width=2)=>add({points,stroke:color,width,closed:false});
  const box=(w:number,h:number,d:number,color:string,x=0,y=0,z=0)=>{const low=rectangle(w,d,y,x,z),high=rectangle(w,d,y+h,x,z);polygon(high,color);for(let i=0;i<4;i++)polygon([low[i],low[(i+1)%4],high[(i+1)%4],high[i]],color);};
  const disc=(r:number,y:number,color:string,x=0,z=0)=>polygon(ring(r,y,x,z),color);
  const arrow=(length= .7,y=.07)=>line([[-length/2,y,0],[length/2,y,0],[length*.15,y,-length*.25],[length/2,y,0],[length*.15,y,length*.25]],'#fff4d0',2);
  const marker=(flag:string)=>{let found:THREE.Object3D|undefined;node?.traverse(child=>{if(child.userData[flag])found=child;});return found;};
  // Tagged poses are authored/animated by the same rig as WebGL. Convert only
  // these small semantic shapes back to part-local space for the Canvas pass.
  const local=node?node.matrixWorld.clone().invert():undefined;
  const posed=(child:THREE.Object3D,shape:Shape)=>{if(!visible(child)||!local)return;const matrix=new THREE.Matrix4().multiplyMatrices(local,child.matrixWorld);add({...shape,points:shape.points.map(v=>new THREE.Vector3(...v).applyMatrix4(matrix).toArray())});};
  switch(p.partId){
   case 'tee':add({points:ring(.26,.04),stroke:'#e9f1d4',width:2});break;
   case 'cup':disc(this.hole.physicsVersion===LEGACY_PHYSICS_VERSION?.24:.36,.035,INK);add({points:ring(this.hole.physicsVersion===LEGACY_PHYSICS_VERSION?.255:.375,.04),stroke:'#f4f1e7',width:2});line([[0,.04,0],[0,1.35,0]],'#fff8df',2);polygon([[0,1.35,0],[.48,1.21,0],[0,1.05,0]],CORAL);break;
   case 'rail':case 'diagonal':box(p.config.length??1,.32,.22,cream);break;
   case 'corner':box(.75,.32,.22,cream,-.22);box(.22,.32,.75,cream,0,0,p.config.variant==='outside'?-.22:.22);break;
   case 'bumper':disc(.43,.17,INK);disc(.4,.3,p.editionId?'#ebc765':CORAL);disc(.22,.32,cream);break;
   case 'wedge':polygon([[-.55,.28,-.42],[.55,.28,-.42],[0,.28,.55]],CORAL);break;
   case 'boost':case 'conveyor':box(.9,.045,.9,p.partId==='boost'?'#eac765':'#587b74');arrow();break;
   case 'fan':polygon(rectangle(2.5,2,.012),'#b9d8ca');box(.18,.65,.75,cream,-.42);arrow(1,.04);break;
   case 'spinner':case 'swing':disc(.2,.1,INK);box(p.config.length??2.4,.25,.22,CORAL,0,.1);disc(.14,.37,cream);break;
   case 'portal':disc(.44,.06,'#47669e');add({points:ring(.38,.09),stroke:'#cfc1ff',width:3});arrow(.5,.1);break;
   case 'switch':disc(.36,.1,INK);disc(.27,.15,'#eac765');line([[-.13,.17,0],[.13,.17,0]],INK);line([[0,.17,-.13],[0,.17,.13]],INK);break;
   case 'gate':{const length=p.config.length??1;box(.19,.65,.25,cream,-length/2);box(.19,.65,.25,cream,length/2);if(marker('gate')?.visible!==false)box(length,.35,.14,CORAL,0,.1);break;}
   case 'ramp':{const l=p.config.length??3,w=p.config.width??1.8,r=p.config.rise??1;polygon([[-l/2,.03,-w/2],[l/2,r+.03,-w/2],[l/2,r+.03,w/2],[-l/2,.03,w/2]],'#86bc75');for(const z of [-w/2,w/2]){polygon([[-l/2,0,z],[l/2,0,z],[l/2,r,z]],cream);line([[-l/2,.05,z],[l/2,r+.05,z]],'#fff4d0');}line([[-l*.3,r*.2+.05,0],[l*.3,r*.8+.05,0]],'#fff4d0',2);break;}
   case 'windmill':{const art=this.obstacleArt.get(p.id),rotor=marker('windmillRotor');for(const face of art?.architecture??[])polygon(face.points,face.color);if(marker('windmillGate')?.visible!==false)box(.1,.25,p.config.width??1.8,'#d46b54',0,.025);for(const face of art?.sails??[]){if(rotor)posed(rotor,{points:face.points,fill:face.color,stroke:INK,width:.5});else polygon(face.points.map(([x,y,z])=>[x,y+1.25,z]),face.color);}break;}
   case 'loop':{const r=(p.config.rise??2)/2,w=p.config.width??1.2;polygon(rectangle(r*2+.4,w+.3,.01),'#6d9271');for(const z of [-w/2,w/2]){const points:Point[]=Array.from({length:32},(_,i)=>{const a=i*Math.PI/16;return [Math.sin(a)*r,r+Math.cos(a)*r,z];});add({points,stroke:CORAL,width:6});add({points,stroke:cream,width:1.5});}arrow(.7,.08);break;}
   case 'waterfall':{
    const l=p.config.length??2.5,w=p.config.width??1.8,h=p.config.rise??2,x=-l/2+.15;
    for(const face of this.obstacleArt.get(p.id)?.architecture??[])polygon(face.points,face.color);
    add({points:[[x,.06,-w/2],[x,h+.06,-w/2],[x,h+.06,w/2],[x,.06,w/2]],fill:'#82cdd7',alpha:.38});
    node?.traverse(child=>{if(child.userData.waterfallDrop)posed(child,{points:[[0,-.075,0],[0,.075,0]],stroke:'#e4f7ec',width:1.5,closed:false});if(child.userData.waterfallFoam)posed(child,{points:[[-.065,0,0],[.065,0,0]],stroke:'#d9f0db',width:1.5,closed:false});if(child.userData.waterfallSplash)posed(child,{points:ring(.035,0,0,0,8),fill:'#e4f7ec'});if(child.userData.waterfallRipple)posed(child,{points:Array.from({length:20},(_,i)=>[Math.cos(i*Math.PI/10)*.12,Math.sin(i*Math.PI/10)*.12,0]),stroke:'#d9f0db',width:1});});arrow(Math.min(.7,l*.6),.08);break;
   }
   case 'cat':{
    const body=marker('catBody'),head=marker('catHead');
    if(body&&head){
     posed(body,{points:ring(.38,.08).map(([x,y,z])=>[x*1.12,y,z*.87]),fill:'#d99968',stroke:INK,width:.8});
     posed(head,{points:ring(.26,.08).map(([x,y,z])=>[x*.9,y,z]),fill:'#f1d4aa',stroke:INK,width:.8});
     node?.traverse(child=>{if(child.userData.catEar)posed(child,{points:[[-.07,0,0],[0,.19,0],[.1,0,0]],fill:'#d99968',stroke:INK,width:.8});if(child.userData.catPaw)posed(child,{points:ring(.12,0).map(([x,y,z])=>[x*1.4,y,z*.85]),fill:'#efc79e',stroke:INK,width:.7});if(child.userData.catTail)posed(child,{points:[[0,0,0],[-.16,-.02,-.2],[.03,-.05,-.37],[.26,-.05,-.3]],stroke:'#d99968',width:4,closed:false});if(child.userData.catEyes)for(const z of [-.108,.108])posed(child,{points:[[.232,.035,z-.035],[.235,.045,z+.035]],stroke:INK,width:1.6,closed:false});});
    }else{disc(.42,.28,'#d99968');disc(.26,.48,'#f1d4aa',.25);polygon([[.15,.55,-.18],[.12,.78,-.16],[.35,.56,-.12]],'#d99968');polygon([[.15,.55,.18],[.12,.78,.16],[.35,.56,.12]],'#d99968');line([[.44,.53,-.11],[.48,.53,-.07]],INK);line([[.44,.53,.11],[.48,.53,.07]],INK);}break;
   }
   default:polygon(rectangle(.95,.95,.025),PALETTE[p.partId as keyof typeof PALETTE]??cream);
  }
 }
}
