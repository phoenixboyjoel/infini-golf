import * as THREE from 'three';
import {powerColor} from './aim';
import {RANGE_TARGETS,resolveShot,sampleFlight,type RangeCommand,type RangeFlight,type RangeShot} from './range-model';
import {RANGE_OUTLINE,RANGE_TREES,RANGE_FLOWERS,RANGE_SCENERY,RANGE_GARDEN_Y,RANGE_MOWING_ROWS,RANGE_WORLD_BOUNDS,RANGE_DISTANCE_MARKERS,type RangeWorld} from './range-scene-world';
import {rangeBallPosition,rangeBallSpin,RANGE_GROUND_Y} from './range-camera';
import {rangeMetersToWorld} from './range-space';
import {sampleScenerySway} from './scenery-animation';
import {sceneryProxy} from './course-renderer';

export type RangeRenderState={command:RangeCommand;aiming:boolean;flight:RangeShot|null;frame:RangeFlight|null;scores:RangeShot[];reducedMotion?:boolean;scenerySeconds?:number};
export type RangeRenderer={canvas:HTMLCanvasElement;mode:'webgl'|'compatible-webgl'|'canvas';size:(width:number,height:number,low:boolean)=>void;render:(world:RangeWorld,camera:THREE.OrthographicCamera|THREE.PerspectiveCamera,state:RangeRenderState)=>void;dispose:()=>void};

export function makeRangeRenderer(forceCanvas=false):RangeRenderer{
 if(!forceCanvas)for(const low of [false,true]){const canvas=document.createElement('canvas');try{
  const gpu=new THREE.WebGLRenderer({canvas,alpha:true,antialias:!low,powerPreference:low?'low-power':'default',failIfMajorPerformanceCaveat:false});gpu.outputColorSpace=THREE.SRGBColorSpace;gpu.shadowMap.type=THREE.PCFSoftShadowMap;gpu.setClearColor('#e6ead6',0);
  return {canvas,mode:low?'compatible-webgl':'webgl',size:(w,h,reduced)=>{gpu.setPixelRatio(Math.min(devicePixelRatio||1,reduced||low?1:1.75));gpu.shadowMap.enabled=!reduced&&!low;gpu.setSize(w,h,false);},render:(world,camera)=>{world.sun.castShadow=gpu.shadowMap.enabled;gpu.render(world.scene,camera);},dispose:()=>{gpu.renderLists.dispose();gpu.dispose();gpu.forceContextLoss();}};
 }catch{canvas.remove();}}
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)throw Error('The range could not open a drawing surface. Reload to try again.');
 let width=1,height=1,ratio=1;
 return {canvas,mode:'canvas',size:(w,h)=>{width=w;height=h;ratio=Math.min(devicePixelRatio||1,1.5);canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);},render:(world,camera,state)=>{
  const project=(x:number,y:number,z:number)=>{const v=new THREE.Vector3(x,y,z).project(camera);return {x:(v.x+1)*width/2,y:(1-v.y)*height/2,depth:v.z};};
  // Clip against the near plane before projection, including surfaces behind a following camera.
  const clip=(points:number[][])=>{const vertices=points.map(point=>new THREE.Vector3(...point).applyMatrix4(camera.matrixWorldInverse)),result:THREE.Vector3[]=[],near=-camera.near-.001;for(let i=0;i<vertices.length;i++){const a=vertices[i],b=vertices[(i+1)%vertices.length],aIn=a.z<=near,bIn=b.z<=near;if(aIn)result.push(a);if(aIn!==bIn)result.push(a.clone().lerp(b,(near-a.z)/(b.z-a.z)));}return result;};
  const polygon=(points:number[][],color:string,stroke?:string,line=1)=>{const vertices=clip(points);if(vertices.length<3)return;ctx.beginPath();vertices.forEach((point,i)=>{const p=point.applyMatrix4(camera.projectionMatrix),x=(p.x+1)*width/2,y=(1-p.y)*height/2;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.closePath();ctx.fillStyle=color;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=line;ctx.stroke();}};
  const circle=(x:number,y:number,z:number,r:number,color:string,stroke?:string,line=1)=>polygon(Array.from({length:48},(_,i)=>[x+Math.cos(i*Math.PI/24)*r,y,z+Math.sin(i*Math.PI/24)*r]),color,stroke,line);
  const segment=(a:number[],b:number[],color:string,line=1)=>{const vertices=clip([a,b]);if(vertices.length<2)return;const p=vertices[0].applyMatrix4(camera.projectionMatrix),q=vertices[1].applyMatrix4(camera.projectionMatrix);ctx.beginPath();ctx.moveTo((p.x+1)*width/2,(1-p.y)*height/2);ctx.lineTo((q.x+1)*width/2,(1-q.y)*height/2);ctx.strokeStyle=color;ctx.lineWidth=line;ctx.stroke();};
  const rectangle=(x:number,z:number,w:number,d:number,y:number,color:string)=>polygon([[x-w/2,y,z-d/2],[x+w/2,y,z-d/2],[x+w/2,y,z+d/2],[x-w/2,y,z+d/2]],color);
  const unit=Math.hypot(project(1,0,0).x-project(0,0,0).x,project(1,0,0).y-project(0,0,0).y);
  const right=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0),radiusAt=(x:number,y:number,z:number,r:number)=>{const a=project(x,y,z),b=project(x+right.x*r,y+right.y*r,z+right.z*r);return Math.min(width,Math.hypot(a.x-b.x,a.y-b.y));},visible=(point:{depth:number})=>point.depth>=-1&&point.depth<=1;
  ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,width,height);
  const gradient=ctx.createLinearGradient(0,0,width,height);gradient.addColorStop(0,'#f0f2df');gradient.addColorStop(1,'#dde4cf');ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height);
  polygon(RANGE_OUTLINE.map(([x,z])=>[x+.24,-.75,z+.35]),'#bdd0af');
  const faces=RANGE_OUTLINE.map(([x,z],i)=>{const [xx,zz]=RANGE_OUTLINE[(i+1)%RANGE_OUTLINE.length];return {points:[[x,.08,z],[xx,.08,zz],[xx,-.64,zz],[x,-.64,z]],depth:project((x+xx)/2,0,(z+zz)/2).depth};}).sort((a,b)=>b.depth-a.depth);faces.forEach(face=>polygon(face.points,'#d4c19b','#e2d1ad',.5));
  polygon(RANGE_OUTLINE.map(([x,z])=>[x,.08,z]),'#efe0be');polygon(RANGE_OUTLINE.map(([x,z])=>[x*.982,RANGE_GROUND_Y,z*.982]),'#73b76a');
  ctx.save();ctx.beginPath();clip(RANGE_OUTLINE.map(([x,z])=>[x*.97,.1,z*.97])).forEach((point,i)=>{const p=point.applyMatrix4(camera.projectionMatrix),x=(p.x+1)*width/2,y=(1-p.y)*height/2;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.closePath();ctx.clip();for(const row of RANGE_MOWING_ROWS)rectangle(0,row.z,RANGE_WORLD_BOUNDS.maxX-RANGE_WORLD_BOUNDS.minX,row.depth,RANGE_GROUND_Y+.001,row.color);ctx.restore();
  for(const marker of RANGE_DISTANCE_MARKERS)for(let index=0;index<marker.segments.length;index++){const [x,z,xx,zz]=marker.segments[index],glyph=index>=marker.arc.length-1;segment([x,RANGE_GROUND_Y+.0015,z],[xx,RANGE_GROUND_Y+.0015,zz],glyph?'#fff2c9':'#c2d5a2',Math.max(glyph?1:.65,radiusAt((x+xx)/2,RANGE_GROUND_Y,(z+zz)/2,glyph?.064:.032)));}
  for(const target of RANGE_TARGETS){const x=rangeMetersToWorld(target.x),z=-rangeMetersToWorld(target.y),r=rangeMetersToWorld(target.radius);circle(x,RANGE_GROUND_Y+.002,z,r+.1,'#b7ce8f');circle(x,RANGE_GROUND_Y+.003,z,r,'#609f5f','#f3edc7');circle(x,RANGE_GROUND_Y+.004,z,r*2/3,'#82ba72','#f3edc7');circle(x,RANGE_GROUND_Y+.005,z,r/3,'#a8cb85','#f3edc7');if(state.scores.at(-1)?.score.targetId===target.id)circle(x,.106,z,r+.17,'transparent','#eac765',2);}
  rectangle(0,.75,3.7,2.15,.15,'#efe0be');rectangle(0,.75,3.38,1.84,.22,'#44785a');rectangle(0,.75,2.8,1.33,.27,'#669665');circle(0,.28,0,.29,'transparent','#fff7dc',1.5);
  const sceneryTime=Number.isFinite(state.scenerySeconds)?Math.max(0,state.scenerySeconds!):0;
  const sway=(x:number,z:number,amplitude:number,speed:number)=>sampleScenerySway(sceneryTime,{amplitude,speed,phase:x*.37+z*.23},state.reducedMotion);
  // All garden objects share one back-to-front order. Separate tree/prop passes
  // let a distant cottage paint over a nearer tree when the camera rotated.
  const garden:{depth:number;draw:()=>void}[]=[];
  for(const [x,z,scale] of RANGE_TREES)garden.push({depth:project(x,0,z).depth,draw:()=>{if(!visible(project(x,scale,z)))return;const bend=sway(x,z,.042,1.15);circle(x,.14,z,.65*scale,'#639861');segment([x,.1,z],[x-bend.z*1.1*scale,1.1*scale,z+bend.x*1.1*scale],'#b88559',Math.max(1,radiusAt(x,.5,z,.18*scale)));for(const [dx,dy,r,color] of [[0,1.05,.7,'#507d5c'],[-.25,1.5,.5,'#83a875']] as const){const px=x+(dx-bend.z*dy)*scale,pz=z+bend.x*dy*scale,p=project(px,dy*scale,pz);if(!visible(p))continue;ctx.beginPath();ctx.arc(p.x,p.y,Math.max(1,radiusAt(px,dy*scale,pz,r*scale)),0,Math.PI*2);ctx.fillStyle=color;ctx.fill();}}});
  for(const f of RANGE_FLOWERS)garden.push({depth:project(f.x,0,f.z).depth,draw:()=>{const bend=sway(f.x,f.z,.14,1.85),x=f.x-bend.z*.3,z=f.z+bend.x*.3,p=project(x,.3,z);if(!visible(p))return;ctx.fillStyle='#ed8c74';ctx.beginPath();ctx.arc(p.x,p.y,Math.max(.8,radiusAt(x,.3,z,.14)),0,Math.PI*2);ctx.fill();}});
  for(const p of RANGE_SCENERY)garden.push({depth:project(p.x,0,p.y).depth,draw:()=>{const matrix=new THREE.Matrix4().compose(new THREE.Vector3(p.x,RANGE_GARDEN_Y,p.y),new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),-p.rotation*Math.PI/180),new THREE.Vector3(p.scale,p.scale,p.scale));const shapes=sceneryProxy(p.assetId).map(shape=>({...shape,points:shape.points.map(point=>new THREE.Vector3(...point).applyMatrix4(matrix).toArray())}));shapes.sort((a,b)=>b.points.reduce((n,p)=>n+project(...p as [number,number,number]).depth,0)/b.points.length-a.points.reduce((n,p)=>n+project(...p as [number,number,number]).depth,0)/a.points.length);for(const shape of shapes)polygon(shape.points,shape.fill??'transparent',shape.stroke,shape.width);}});
  garden.sort((a,b)=>b.depth-a.depth).forEach(item=>item.draw());
  for(const score of state.scores)circle(rangeMetersToWorld(score.landing.x),.13,-rangeMetersToWorld(score.landing.y),.14,'transparent','#f9e9bb',1.5);
  if(state.aiming&&!state.flight){const shot=resolveShot(state.command),a=state.command.angle*Math.PI/180,length=.6+4*state.command.power/100,tip=[Math.sin(a)*length,.3,-Math.cos(a)*length];segment([0,.3,0],tip,state.command.power>75?powerColor(state.command.power/100):'#fff8dc',Math.max(2,unit*.055));const direction=new THREE.Vector3(Math.sin(a),0,-Math.cos(a)),side=new THREE.Vector3(Math.cos(a),0,Math.sin(a));polygon([tip,[tip[0]-direction.x*.4+side.x*.22,.3,tip[2]-direction.z*.4+side.z*.22],[tip[0]-direction.x*.4-side.x*.22,.3,tip[2]-direction.z*.4-side.z*.22]],state.command.power>75?powerColor(state.command.power/100):'#fff8dc');circle(rangeMetersToWorld(shot.firstLanding.x),.13,-rangeMetersToWorld(shot.firstLanding.y),.16,'transparent','#fff8dc',1);circle(rangeMetersToWorld(shot.landing.x),.13,-rangeMetersToWorld(shot.landing.y),.35,'transparent','#fff7d0',1.5);ctx.save();ctx.globalAlpha=.6;for(const [start,duration,color,count] of [[0,shot.carryDuration,'#fff9dc',28],[shot.carryDuration,shot.duration-shot.carryDuration,'#d5e7b4',22]] as const)for(let i=1;i<=count;i++){const v=rangeBallPosition(sampleFlight(shot,start+duration*i/count)),p=project(v.x,v.y,v.z);if(!visible(p))continue;ctx.beginPath();ctx.arc(p.x,p.y,1.4,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();}ctx.restore();}
  // The scene owns completion/landing visibility and the final presentation
  // pose. A restored completed basket must not grow a new ball on the tee.
  if(!world.ball.visible)return;
  const f=state.flight&&state.frame?state.frame:null,{x,y,z}=world.ball.position;ctx.globalAlpha=.28/(1+(f?.z??0)/12);if(world.shadow.visible)circle(x,.108+.172*Math.max(0,1-(f?.distance??0)/2),z,.24*(1+(f?.z??0)/90),'#365d43');ctx.globalAlpha=1;
  if(!state.reducedMotion&&state.flight&&f&&f.phase!=='settled')for(let i=f.phase==='roll'?3:11;i>=0;i--){const frame=sampleFlight(state.flight,state.flight.duration*Math.max(0,f.progress-i*(f.phase==='roll'?.003:.012))),v=rangeBallPosition(frame),p=project(v.x,v.y,v.z);if(!visible(p))continue;ctx.globalAlpha=(1-i/12)*.6;ctx.fillStyle='#fff3c6';ctx.beginPath();ctx.arc(p.x,p.y,Math.max(.8,radiusAt(v.x,v.y,v.z,.07)),0,Math.PI*2);ctx.fill();}ctx.globalAlpha=1;
  const ball=project(x,y,z);if(visible(ball)){const radius=Math.max(2.5,radiusAt(x,y,z,.22)),spin=rangeBallSpin(f);ctx.beginPath();ctx.arc(ball.x,ball.y,radius,0,Math.PI*2);ctx.fillStyle='#fffef7';ctx.shadowColor='#425a4255';ctx.shadowBlur=3;ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle='#cbd8ba';ctx.lineWidth=.7;ctx.stroke();ctx.save();ctx.clip();ctx.strokeStyle='#729582';ctx.lineWidth=Math.max(.8,radius*.07);ctx.beginPath();ctx.ellipse(ball.x,ball.y,radius*.88,Math.max(radius*.05,Math.abs(Math.cos(spin))*radius*.75),.4,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#365d43';ctx.beginPath();ctx.arc(ball.x+Math.sin(spin)*radius*.56,ball.y+Math.cos(spin)*radius*.45,Math.max(.8,radius*.12),0,Math.PI*2);ctx.fill();ctx.restore();}
 },dispose:()=>{canvas.width=1;canvas.height=1;}};
}




