import {expect,it,vi} from 'vitest';
import * as THREE from 'three';
import {getHole,object} from '@infini-golf/content';
import type {HoleSnapshot,SimState} from '@infini-golf/shared';
import {createCourseRenderer} from '../apps/web/src/course-renderer';
import {animateWaterfall,buildBoard} from '../apps/web/src/geometry';
import {createBallFeedback} from '../apps/web/src/ball-feedback';
import {createSceneryAnimator} from '../apps/web/src/scenery-animation';

type Paint={kind:'fill'|'stroke';color:string;points:number[][];alpha:number};
function drawingSurface(){
 const paints:Paint[]=[],path:number[][]=[];
 const context={fillStyle:'',strokeStyle:'',globalAlpha:1,lineWidth:1,lineJoin:'',lineCap:'',setLineDash:vi.fn(),setTransform:vi.fn(),clearRect:vi.fn(),fillRect:vi.fn(),beginPath:()=>{path.length=0;},closePath:()=>{},moveTo:(x:number,y:number)=>path.push([x,y]),lineTo:(x:number,y:number)=>path.push([x,y]),fill:()=>paints.push({kind:'fill',color:String(context.fillStyle),points:structuredClone(path),alpha:context.globalAlpha}),stroke:()=>paints.push({kind:'stroke',color:String(context.strokeStyle),points:structuredClone(path),alpha:context.globalAlpha})};
 const canvas={style:{},width:0,height:0,remove:vi.fn(),getContext:vi.fn((type:string)=>type==='2d'?context:null)} as unknown as HTMLCanvasElement;
 return {canvas,context,paints};
}
const hole=()=>structuredClone(getHole('hello-cup')!);
function compatible(h=hole()){
 const surface=drawingSurface(),createCanvas=vi.fn(()=>surface.canvas),createWebGLRenderer=vi.fn(()=>{throw Error('GPU unavailable');});
 const renderer=createCourseRenderer(h,{createCanvas,createWebGLRenderer});renderer.setSize(800,600);
 const camera=new THREE.OrthographicCamera(-8,8,6,-6,.1,200);camera.position.set(h.width/2+10,20,h.height/2+10);camera.lookAt(h.width/2,0,h.height/2);camera.updateMatrixWorld();
 return {...surface,renderer,camera};
}
const center=(p:Paint)=>p.points.reduce(([x,y],[a,b])=>[x+a/p.points.length,y+b/p.points.length],[0,0]);

it('Canvas fallback presents the same shallow waterfall and moving current as the authored scene',()=>{
 const h=hole();h.objects=[object('falls','waterfall',4,5,45,{length:3,width:2,rise:2,speed:'slow'})];
 const {renderer,camera,paints}=compatible(h),scene=new THREE.Scene(),board=buildBoard(h);scene.add(board);
 renderer.render(scene,camera);expect(paints.some(p=>p.kind==='fill'&&p.color==='#79c5cb')).toBe(true);expect(paints.some(p=>p.color==='#82cdd7'&&p.alpha===.38)).toBe(true);
 const first=paints.filter(p=>p.color==='#e4f7ec'&&p.kind==='stroke').map(center);expect(first).toHaveLength(14);
 animateWaterfall(board,.5);paints.length=0;renderer.render(scene,camera);expect(paints.filter(p=>p.color==='#e4f7ec').map(center)).not.toEqual(first);
 animateWaterfall(board,100,true);paints.length=0;renderer.render(scene,camera);paints.filter(p=>p.color==='#e4f7ec'&&p.kind==='stroke').map(center).forEach((point,i)=>point.forEach((n,axis)=>expect(n).toBeCloseTo(first[i][axis],8)));renderer.dispose();
});

it('Canvas keeps the upgraded windmill architecture fixed while its real rotor and gate change',()=>{
 const h=hole();h.objects=[{...object('mill','windmill',4,5,90,{width:2.4}),elevation:1}];
 const {renderer,camera,paints}=compatible(h),scene=new THREE.Scene(),board=buildBoard(h);scene.add(board);const mill=board.children.find(n=>n.userData.partId==='mill')!,rotor=mill.children.find(n=>n.userData.windmillRotor)!,gate=mill.children.find(n=>n.userData.windmillGate)!;
 renderer.render(scene,camera);const roof=paints.filter(p=>p.kind==='fill'&&p.color==='#bf735a').map(p=>p.points),sails=paints.filter(p=>p.kind==='fill'&&p.color==='#765a43').map(p=>p.points);
 expect(roof.length).toBeGreaterThan(0);expect(paints.some(p=>p.color==='#d46b54')).toBe(true);
 paints.length=0;rotor.rotation.x=.8;gate.visible=false;renderer.render(scene,camera);
 expect(paints.some(p=>p.color==='#d46b54')).toBe(false);expect(paints.filter(p=>p.kind==='fill'&&p.color==='#bf735a').map(p=>p.points)).toEqual(roof);expect(paints.filter(p=>p.kind==='fill'&&p.color==='#765a43').map(p=>p.points)).not.toEqual(sails);renderer.dispose();
});

it('paints the wooden base behind every terrain tile for angled, rotated and top-down cameras',()=>{
 const h=hole(),{renderer,camera,paints}=compatible(h),scene=new THREE.Scene();
 for(const [dx,dy,dz] of [[10,20,10],[-10,20,10],[-10,20,-10],[10,20,-10],[0,25,.001]]){
  camera.position.set(h.width/2+dx,dy,h.height/2+dz);camera.lookAt(h.width/2,0,h.height/2);
  for(let frame=0;frame<2;frame++){
   paints.length=0;renderer.render(scene,camera);
   const base=paints.findIndex(p=>p.kind==='fill'&&p.color==='#cfb894');
   const tiles=paints.map((p,index)=>({p,index})).filter(({p})=>p.kind==='fill'&&['#73b76a','#79bc70'].includes(p.color));
   expect(base).toBe(0);expect(tiles).toHaveLength(h.surfaces.length);
   expect(tiles.every(({index})=>index>base)).toBe(true);
  }
 }
});

it('keeps all gameplay parts above terrain and every sampled ramp deck point visible from four sides',()=>{
 // Isolate the ramp's rendered surface so another genuine obstacle cannot
 // legitimately cover an interior sample. This test does not run physics.
 const h=hole();h.objects=[object('ramp','ramp',4,5,0,{length:6,width:3,rise:1})];
 const {renderer,camera,paints}=compatible(h),scene=new THREE.Scene();
 const contains=(point:number[],polygon:number[][])=>{
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
   const a=polygon[i],b=polygon[j];
   if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
 };
 for(const [dx,dz] of [[10,10],[-10,10],[-10,-10],[10,-10]]){
  camera.position.set(4+dx,20,5+dz);camera.lookAt(4,0,5);paints.length=0;renderer.render(scene,camera);
  const lastTerrain=paints.findLastIndex(p=>['#73b76a','#79bc70','rgba(24,52,47,.08)'].includes(p.color));
  const firstPart=paints.findIndex(p=>['#86bc75','#efe0be','#fff4d0'].includes(p.color));
  expect(firstPart).toBeGreaterThan(lastTerrain);
  const fills=paints.filter(p=>p.kind==='fill');
  for(const x of [-2.8,-1.8,-.8,.2,1.2,2.2,2.8])for(const z of [-1.2,0,1.2]){
   const projected=new THREE.Vector3(4+x,(x+3)/6+.03,5+z).project(camera),sample=[(projected.x+1)*400,(1-projected.y)*300];
   expect(fills.findLast(p=>contains(sample,p.points))?.color,`camera ${dx},${dz}; deck ${x},${z}`).toBe('#86bc75');
  }
 }
});

it('uses default-power WebGL first and a fresh low-power canvas after initialization failure',()=>{
 const canvases=[drawingSurface().canvas,drawingSurface().canvas],createCanvas=vi.fn(()=>canvases.shift()!),first=canvases[0],second=canvases[1];
 const createWebGLRenderer=vi.fn((options:THREE.WebGLRendererParameters)=>{if(options.canvas===first)throw Error('AA allocation failed');return {domElement:options.canvas} as THREE.WebGLRenderer;});
 const renderer=createCourseRenderer(hole(),{createCanvas,createWebGLRenderer});
 expect(renderer.mode).toBe('compatible-webgl');expect(renderer.domElement).toBe(second);expect(first.remove).toHaveBeenCalledOnce();
 expect(createWebGLRenderer.mock.calls[0][0]).toMatchObject({antialias:true,powerPreference:'default',failIfMajorPerformanceCaveat:false});expect(createWebGLRenderer.mock.calls[1][0]).toMatchObject({antialias:false,powerPreference:'low-power'});
 const normal=createCourseRenderer(hole(),{createCanvas:()=>drawingSurface().canvas,createWebGLRenderer:parameters=>({domElement:parameters.canvas}) as THREE.WebGLRenderer});expect(normal.mode).toBe('webgl');
});

it('uses a third independent canvas when both GPU attempts fail, with usable sizing and disposal',()=>{
 const surfaces=Array.from({length:3},()=>drawingSurface());let index=0;
 const renderer=createCourseRenderer(hole(),{createCanvas:()=>surfaces[index++].canvas,createWebGLRenderer:()=>{throw Error('WebGL2 blocked');}});
 expect(renderer.mode).toBe('canvas');expect(renderer.domElement).toBe(surfaces[2].canvas);expect(surfaces[0].canvas.getContext).not.toHaveBeenCalled();expect(surfaces[1].canvas.getContext).not.toHaveBeenCalled();
 renderer.setPixelRatio(1.5);renderer.setSize(390,500);expect(renderer.domElement.width).toBe(585);expect(renderer.domElement.height).toBe(750);expect(renderer.domElement.style).toMatchObject({width:'390px',height:'500px'});
 renderer.setClearColor('#112233',.5);const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-10,10,10,-10,.1,100);camera.position.set(4,25,5);camera.lookAt(4,0,5);renderer.render(scene,camera);expect(surfaces[2].context.fillRect).toHaveBeenCalledWith(0,0,390,500);expect(surfaces[2].paints.length).toBeGreaterThan(20);
 renderer.dispose();const before=surfaces[2].paints.length;renderer.render(scene,camera);renderer.forceContextLoss();expect(surfaces[2].paints.length).toBe(before);
});

it('projects the ball and aim through the same camera, including an elevated ball',()=>{
 const {renderer,camera,paints}=compatible(),scene=new THREE.Scene(),ball=new THREE.Mesh(new THREE.SphereGeometry(.145),new THREE.MeshBasicMaterial({color:'#fffdf2'}));ball.position.set(4,2.145,7.5);ball.userData.courseRole='ball';scene.add(ball);
 const aim=new THREE.ArrowHelper(new THREE.Vector3(1,0,0),new THREE.Vector3(4,2.11,7.5),2,'#ff9933');aim.userData.courseRole='aim';scene.add(aim);
 renderer.render(scene,camera);const dot=paints.find(p=>p.kind==='fill'&&p.color==='rgb(255,253,242)')!,expected=ball.position.clone().project(camera);expect(dot).toBeDefined();expect(center(dot)[0]).toBeCloseTo((expected.x+1)*400,6);expect(center(dot)[1]).toBeCloseTo((1-expected.y)*300,6);
 const arrow=paints.find(p=>p.kind==='stroke'&&p.color==='rgb(255,153,51)')!;expect(arrow).toBeDefined();const tip=new THREE.Vector3(6,2.11,7.5).project(camera);expect(arrow.points.at(-1)![0]).toBeLessThan((tip.x+1)*400);expect(arrow.points[1][0]).toBeGreaterThan(arrow.points[0][0]);
 camera.position.x+=3;camera.lookAt(4,0,5);paints.length=0;renderer.render(scene,camera);const moved=paints.find(p=>p.kind==='fill'&&p.color==='rgb(255,253,242)')!;expect(center(moved)).not.toEqual(center(dot));
});

it('follows live obstacle rotation and gate visibility without reading decorative triangles',()=>{
 const h=hole();h.objects=[...h.objects.filter(p=>['tee','cup'].includes(p.partId)),object('moving','spinner',4,5,0,{length:2.4}),object('door','gate',4,3,0,{length:2})];
 const {renderer,camera,paints}=compatible(h),scene=new THREE.Scene(),board=new THREE.Group();scene.add(board);
 const mover=new THREE.Group();mover.userData.partId='moving';mover.position.set(4,0,5);board.add(mover);
 const gate=new THREE.Group();gate.userData.partId='door';gate.position.set(4,0,3);const door=new THREE.Object3D();door.userData.gate=true;gate.add(door);board.add(gate);
 const decorative=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial());decorative.geometry.computeBoundingBox=()=>{throw Error('Decorative triangles must not be read');};board.add(decorative);
 renderer.render(scene,camera);const before=paints.filter(p=>p.kind==='fill'&&p.color==='#ee765f');expect(before.length).toBeGreaterThan(5);
 paints.length=0;mover.rotation.y=Math.PI/2;mover.position.x=5;door.visible=false;renderer.render(scene,camera);const after=paints.filter(p=>p.kind==='fill'&&p.color==='#ee765f');expect(after).toHaveLength(6);expect(after.map(p=>p.points)).not.toEqual(before.slice(0,6).map(p=>p.points));
});

it('shows elevated cliffs and ramps and bounds work for 4096 tiles and 400 semantic objects',()=>{
 const h=hole();h.width=64;h.height=64;h.surfaces=Array.from({length:4096},(_,i)=>({x:i%64,y:Math.floor(i/64),kind:'fairway' as const,elevation:i%64>=32?2:0}));h.objects=[object('tee','tee',2,2),object('cup','cup',60,60),object('ramp','ramp',31,4,0,{length:4,width:2,rise:2}),...Array.from({length:397},(_,i)=>object('rail-'+i,'rail',i%60+2,Math.floor(i/60)+10))];
 const {renderer,camera,paints}=compatible(h);camera.left=-50;camera.right=50;camera.top=40;camera.bottom=-40;camera.updateProjectionMatrix();renderer.render(new THREE.Scene(),camera);
 expect(paints.some(p=>p.color==='#bea079')).toBe(true);expect(paints.some(p=>p.color==='#86bc75')).toBe(true);expect(paints.length).toBeLessThan(16000);expect(paints.every(p=>p.points.length<=32)).toBe(true);
});

it('draws the real feedback pool and respects hidden parents, reduced motion and restored captures',()=>{
 const h=hole();h.objects=[];const {renderer,camera,paints}=compatible(h),scene=new THREE.Scene();
 const initial:SimState={tick:0,position:{x:4,y:5},velocity:{x:0,y:0},strokes:0,penalties:0,status:'ready',events:[],switches:[]};
 const feedback=createBallFeedback(initial),options={reducedMotion:false,position:{x:4,y:.19,z:5},groundY:0};scene.add(feedback.group);feedback.setColors({trailColor:'#6a5acd',effectColor:'#6a5acd'});
 feedback.observe({...initial,tick:1,strokes:1,status:'rolling',velocity:{x:5,y:0},events:[{tick:1,type:'shot'}]},1);feedback.update(1.1,options);renderer.render(scene,camera);
 const effects=()=>paints.filter(p=>p.color==='rgb(106,90,205)');expect(effects().some(p=>p.kind==='stroke')).toBe(true);expect(effects().some(p=>p.kind==='fill')).toBe(true);expect(effects().length).toBeLessThanOrEqual(33);
 const first=structuredClone(effects());paints.length=0;feedback.update(1.1,options);renderer.render(scene,camera);expect(effects()).toEqual(first);
 feedback.group.visible=false;paints.length=0;renderer.render(scene,camera);expect(effects()).toHaveLength(0);feedback.group.visible=true;
 feedback.update(1.1,{...options,reducedMotion:true});paints.length=0;renderer.render(scene,camera);expect(effects()).toHaveLength(0);feedback.dispose();
 const restored=createBallFeedback({...initial,tick:10,strokes:1,status:'holed',events:[{tick:1,type:'shot'},{tick:10,type:'cup'}]});restored.setColors({effectColor:'#6a5acd'});scene.add(restored.group);restored.update(5,{...options,reducedMotion:true});paints.length=0;renderer.render(scene,camera);expect(effects()).toHaveLength(1);expect(effects()[0].kind).toBe('stroke');restored.dispose();renderer.dispose();
});

it('keeps a rolling seam attached to the real ball and presents its captured scale and sink',()=>{
 const h=hole();h.objects=[];const {renderer,camera,paints}=compatible(h),scene=new THREE.Scene(),ball=new THREE.Mesh(new THREE.SphereGeometry(.145),new THREE.MeshBasicMaterial({color:'#fffdf2'})),stripe=new THREE.Mesh(new THREE.TorusGeometry(.144,.012,6,28),new THREE.MeshBasicMaterial({color:'#729582'}));ball.userData.courseRole='ball';ball.position.set(4,.19,5);ball.add(stripe);scene.add(ball);
 const dot=()=>paints.find(p=>p.kind==='fill'&&p.color==='rgb(255,253,242)')!,seam=()=>paints.filter(p=>p.kind==='stroke'&&p.color==='rgb(114,149,130)'),width=(p:Paint)=>Math.max(...p.points.map(q=>q[0]))-Math.min(...p.points.map(q=>q[0]));
 renderer.render(scene,camera);const initial=dot(),first=structuredClone(seam());expect(first.length).toBeGreaterThan(0);
 ball.rotateY(.8);paints.length=0;renderer.render(scene,camera);expect(center(dot())[0]).toBeCloseTo(center(initial)[0],8);expect(center(dot())[1]).toBeCloseTo(center(initial)[1],8);expect(seam()).not.toEqual(first);
 ball.scale.setScalar(.3);ball.position.y-=.16;paints.length=0;renderer.render(scene,camera);expect(width(dot())/width(initial)).toBeCloseTo(.3,5);const projected=ball.position.clone().project(camera);expect(center(dot())[1]).toBeCloseTo((1-projected.y)*300,8);expect(center(dot())[1]).toBeGreaterThan(center(initial)[1]);
 ball.visible=false;paints.length=0;renderer.render(scene,camera);expect(dot()).toBeUndefined();expect(seam()).toHaveLength(0);renderer.dispose();ball.geometry.dispose();ball.material.dispose();stripe.geometry.dispose();stripe.material.dispose();
});

it('presents cat alert and swat poses from the shared rig while reduced motion stays still',()=>{
 const h=hole();h.objects=[object('cat','cat',4,5)];const {renderer,camera,paints}=compatible(h),scene=new THREE.Scene(),board=buildBoard(h),animator=createSceneryAnimator(board);scene.add(board);
 const draw=()=>{paints.length=0;renderer.render(scene,camera);return structuredClone(paints.filter(p=>['#d99968','#f1d4aa','#efc79e','#18342f'].includes(p.color)));};
 animator.update(0,true,{cat:{x:4,y:5,rotation:0,behavior:'sleeping'}});const sleeping=draw();
 animator.update(1,true,{cat:{x:4,y:5,rotation:0,behavior:'swatting'}});const alert=draw();expect(alert).not.toEqual(sleeping);
 animator.update(40,true,{cat:{x:4,y:5,rotation:0,behavior:'swatting'}});expect(draw()).toEqual(alert);
 animator.update(40.2,false,{cat:{x:4,y:5,rotation:0,behavior:'swatting'}});expect(draw()).not.toEqual(alert);animator.dispose();renderer.dispose();
});
