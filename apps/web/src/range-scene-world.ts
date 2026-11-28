import * as THREE from 'three';
import {box,mat,decoration,sceneryMesh,isSharedMaterial} from './geometry';
import type {SceneryPlacement} from '@infini-golf/shared';
import {RANGE_TARGETS} from './range-model';
import {RANGE_GROUND_Y} from './range-camera';
import {rangeMetersToWorld} from './range-space';

// The original landscape control points use ten-meter units; only positions stretch.
const field=(value:number)=>rangeMetersToWorld(value*10);
export const RANGE_GARDEN_Y=-1.07;
export const RANGE_OUTLINE:[number,number][]=[[-4,3],[-6,0],[-9,-5],[-16,-11],[-24,-18],[-30,-24],[-31,-32],[-26,-37],[-13,-39],[0,-39.5],[13,-39],[26,-37],[31,-32],[30,-24],[24,-18],[16,-11],[9,-5],[6,0],[4,3]].map(([x,z])=>[field(x),z>0?z:field(z)]);
export const RANGE_WORLD_BOUNDS={minX:field(-32),maxX:field(32),minZ:field(-40.5),maxZ:4};
export const RANGE_TREES=[[-7.6,-4,1],[7.6,-4,.95],[-13.5,-10,1.1],[13.7,-10,.95],[-22.6,-18,1.2],[22.6,-18,1.15],[-28.5,-27,1.1],[28.8,-28,1],[-22,-35,1.15],[22,-35,1.1],[-8,-38,.95],[8,-38,1.05]].map(([x,z,scale])=>[field(x),field(z),scale]);
export const RANGE_FLOWERS=Array.from({length:34},(_,i)=>{const side=i%2?1:-1,z=-1.8-Math.floor(i/2)*2.1;return {x:field(side*(z> -5?5.1-z*.55:z> -24?8+(-z-5)*1.04:27.6-(-z-24)*.25)),z:field(z),scale:.65+(i%3)*.14};});
export const RANGE_SCENERY:SceneryPlacement[]=[
 {id:'range-tea-cottage',assetId:'tea-cottage',x:-13,y:1.5,rotation:20,scale:1},
 {id:'range-picnic',assetId:'picnic-nook',x:12.5,y:1.3,rotation:340,scale:.9},
 {id:'range-gazebo',assetId:'garden-gazebo',x:field(12.5),y:field(-5.5),rotation:315,scale:1.2},
 {id:'range-lavender',assetId:'lavender-planter',x:-13,y:-1.2,rotation:20,scale:.9},
];
export const RANGE_MOWING_ROWS=Array.from({length:17},(_,i)=>({z:field(-.8-i*2.4),depth:field(1.2),color:i%2?'#75b86b':'#7aba70'}));
type PaintSegment=readonly [number,number,number,number];
const digitStrokes:readonly PaintSegment[]=[[0,0,.4,0],[.4,0,.4,.35],[.4,.35,.4,.7],[0,.7,.4,.7],[0,.35,0,.7],[0,0,0,.35],[0,.35,.4,.35]];
const digitSegments:Record<string,number[]>={'0':[0,1,2,3,4,5],'1':[1,2],'2':[0,1,6,4,3],'3':[0,1,6,2,3],'4':[5,6,1,2],'5':[0,5,6,2,3],'6':[0,5,6,4,2,3],'7':[0,1,2],'8':[0,1,2,3,4,5,6],'9':[0,1,2,3,5,6]};
export const RANGE_DISTANCE_MARKERS=[50,100,150,200,250,300].map(meters=>{
 const radius=rangeMetersToWorld(meters),arc=Array.from({length:33},(_,i)=>{const angle=-.16+i*.32/32;return [Math.sin(angle)*radius,-Math.cos(angle)*radius] as [number,number];}),segments:PaintSegment[]=arc.slice(1).map((point,i)=>[...arc[i],...point] as PaintSegment),label=meters+'m',left=-label.length*.27;
 for(let index=0;index<label.length;index++){const strokes=label[index]==='m'?[[0,.7,0,.25],[0,.25,.36,.25],[.18,.25,.18,.7],[.36,.25,.36,.7]] as PaintSegment[]:digitSegments[label[index]].map(segment=>digitStrokes[segment]);for(const [x,z,xx,zz] of strokes)segments.push([(left+index*.54+x)*2.2,-radius+(-.95+z)*2.2,(left+index*.54+xx)*2.2,-radius+(-.95+zz)*2.2]);}
 return {meters,radius,arc,segments};
});
export function rangeStripOutline(z:number,depth:number){let points=RANGE_OUTLINE.map(point=>[...point] as [number,number]);for(const [edge,sign] of [[z-depth/2,1],[z+depth/2,-1]]){const next:[number,number][]=[];for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],aIn=(a[1]-edge)*sign>=0,bIn=(b[1]-edge)*sign>=0;if(aIn)next.push(a);if(aIn!==bIn){const t=(edge-a[1])/(b[1]-a[1]);next.push([a[0]+(b[0]-a[0])*t,edge]);}}points=next;}return points;}
function outlineShape(){const shape=new THREE.Shape();RANGE_OUTLINE.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();return shape;}
function decalMaterial(color:string){const material=mat(color).clone();material.depthWrite=false;material.depthTest=true;material.polygonOffset=true;material.polygonOffsetFactor=-1;material.polygonOffsetUnits=-2;return material;}
function disc(radius:number,color:string,x:number,y:number,z:number,layer:number){const mesh=new THREE.Mesh(new THREE.CircleGeometry(radius,64),decalMaterial(color));mesh.name='range-target-decal';mesh.renderOrder=layer;mesh.rotation.x=-Math.PI/2;mesh.position.set(x,y,z);mesh.receiveShadow=true;return mesh;}
function flatRing(radius:number,width:number,color:string,x=0,y=0,z=0,layer=6){const mesh=new THREE.Mesh(new THREE.RingGeometry(radius-width,radius+width,64),decalMaterial(color));mesh.name='range-ground-ring';mesh.renderOrder=layer;mesh.rotation.x=-Math.PI/2;mesh.position.set(x,y,z);return mesh;}
function distancePaint(segments:readonly PaintSegment[],arcCount:number){const positions:number[]=[],colors:number[]=[];for(let index=0;index<segments.length;index++){const [x,z,xx,zz]=segments[index],length=Math.hypot(xx-x,zz-z);if(!length)continue;const glyph=index>=arcCount,width=glyph?.032:.016,color=new THREE.Color(glyph?'#fff2c9':'#c2d5a2'),nx=-(zz-z)/length*width,nz=(xx-x)/length*width;for(const [px,pz] of [[x+nx,z+nz],[xx+nx,zz+nz],[x-nx,z-nz],[x-nx,z-nz],[xx+nx,zz+nz],[xx-nx,zz-nz]]){positions.push(px,RANGE_GROUND_Y+.0015,pz);colors.push(color.r,color.g,color.b);}}const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();const material=decalMaterial('#ffffff');material.vertexColors=true;material.side=THREE.DoubleSide;const mesh=new THREE.Mesh(geometry,material);mesh.name='range-distance-paint';mesh.renderOrder=1.5;return mesh;}

export function makeRangeWorld(){
 const scene=new THREE.Scene(),world=new THREE.Group();scene.add(world);
 scene.add(new THREE.HemisphereLight('#fff5df','#819475',1.8));
 const sun=new THREE.DirectionalLight('#fff5e0',2.2);sun.position.set(field(-24),field(46),field(15));sun.target.position.set(0,0,field(-18));sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:field(-43),right:field(43),top:field(44),bottom:field(-43),near:.5,far:field(130)});sun.shadow.normalBias=.045;sun.shadow.bias=-.00015;scene.add(sun,sun.target);
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(250,250),new THREE.ShadowMaterial({opacity:.12}));floor.rotation.x=-Math.PI/2;floor.position.y=RANGE_GARDEN_Y;floor.receiveShadow=true;scene.add(floor);
 const base=new THREE.Mesh(new THREE.ExtrudeGeometry(outlineShape(),{depth:.65,bevelEnabled:true,bevelThickness:.17,bevelSize:.22,bevelSegments:3,steps:1}),mat('#efe0be'));base.rotation.x=-Math.PI/2;base.position.y=-.83;base.castShadow=true;base.receiveShadow=true;world.add(base);
 const turf=new THREE.Mesh(new THREE.ShapeGeometry(outlineShape()),mat('#73b76a'));turf.name='range-turf';turf.rotation.x=-Math.PI/2;turf.position.y=RANGE_GROUND_Y;turf.scale.set(.982,.982,1);turf.receiveShadow=true;world.add(turf);
 // Wide tonal strips read as freshly cut turf without changing any landing rules.
 for(const row of RANGE_MOWING_ROWS){const shape=new THREE.Shape(),points=rangeStripOutline(row.z,row.depth);points.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();const strip=new THREE.Mesh(new THREE.ShapeGeometry(shape),decalMaterial(row.color));strip.name='range-mowing-strip';strip.renderOrder=1;strip.rotation.x=-Math.PI/2;strip.position.y=RANGE_GROUND_Y+.001;strip.scale.set(.982,.982,1);strip.receiveShadow=true;world.add(strip);}
 for(const marker of RANGE_DISTANCE_MARKERS){const paint=distancePaint(marker.segments,marker.arc.length-1);paint.userData.distanceMeters=marker.meters;world.add(paint);}
 const targetRims:THREE.Mesh[]=[];
 for(const target of RANGE_TARGETS){const x=rangeMetersToWorld(target.x),z=-rangeMetersToWorld(target.y),r=rangeMetersToWorld(target.radius);
  world.add(disc(r+.1,'#b7ce8f',x,RANGE_GROUND_Y+.002,z,2),disc(r,'#609f5f',x,RANGE_GROUND_Y+.003,z,3),disc(r*2/3,'#82ba72',x,RANGE_GROUND_Y+.004,z,4),disc(r/3,'#a8cb85',x,RANGE_GROUND_Y+.005,z,5));
  for(const fraction of [1,2/3,1/3])world.add(flatRing(r*fraction,.011,'#f3edc7',x,.101,z));
  const rim=flatRing(r+.17,.024,'#eac765',x,.106,z,7);rim.visible=false;targetRims.push(rim);world.add(rim);
 }
 world.add(box(3.7,.15,2.15,'#efe0be',0,.1,.75,.2),box(3.38,.08,1.84,'#44785a',0,.2,.75,.12),box(2.8,.018,1.33,'#669665',0,.248,.75,.06));
 world.add(flatRing(.29,.03,'#fff7dc',0,.275,0));
 const tee=new THREE.Mesh(new THREE.CylinderGeometry(.045,.065,.17,12),mat('#fff8e0'));tee.position.set(0,.32,0);world.add(tee);
 for(const [x,z,scale] of RANGE_TREES)world.add(decoration('tree',x,z,scale));
 for(const flower of RANGE_FLOWERS)world.add(decoration('flower',flower.x,flower.z,flower.scale));
 world.add(decoration('bench',3.4,1.8,1.25),decoration('planter',-3.4,.5,1.1));
 for(const scenery of RANGE_SCENERY)world.add(sceneryMesh(scenery,true,RANGE_GARDEN_Y));
 // A little club next to the tee makes the driver range immediately readable.
 const club=new THREE.Group();club.position.set(-1.25,.28,.45);club.rotation.z=-.18;club.add(box(.065,1.45,.065,'#8c9b91',0,.72,0,.015),box(.11,.44,.11,'#234638',0,1.52,0,.03),box(.42,.21,.25,'#244b3b',.12,.08,0,.08));world.add(club);
 const ball=new THREE.Mesh(new THREE.SphereGeometry(.22,24,16),mat('#fffef7'));ball.castShadow=true;const seam=new THREE.Mesh(new THREE.TorusGeometry(.2205,.008,6,48),mat('#729582')),mark=new THREE.Mesh(new THREE.SphereGeometry(.035,10,8),mat('#365d43'));mark.position.set(.07,.06,.2);ball.add(seam,mark);scene.add(ball);
 const shadow=new THREE.Mesh(new THREE.CircleGeometry(.24,32),new THREE.MeshBasicMaterial({color:'#365d43',transparent:true,opacity:.26,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.108;scene.add(shadow);
 const halo=flatRing(.46,.025,'#fff0c2',0,.28,0);scene.add(halo);
 const aim=new THREE.ArrowHelper(new THREE.Vector3(0,0,-1),new THREE.Vector3(0,.3,0),1,'#fff8dc',.32,.21);scene.add(aim);
 const landing=flatRing(.35,.028,'#fff7d0');landing.position.y=.23;scene.add(landing);
 const path=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineDashedMaterial({color:'#fff8dc',transparent:true,opacity:.46,dashSize:.13,gapSize:.18}));scene.add(path);
 const rollPath=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineDashedMaterial({color:'#d5e7b4',transparent:true,opacity:.8,dashSize:.2,gapSize:.12}));scene.add(rollPath);
 const firstTouch=flatRing(.16,.016,'#fff8dc');firstTouch.position.y=.12;scene.add(firstTouch);
 const trail=Array.from({length:12},(_,i)=>{const dot=new THREE.Mesh(new THREE.SphereGeometry(.065,8,6),new THREE.MeshBasicMaterial({color:'#fff3c6',transparent:true,opacity:.62*(1-i/12)}));dot.visible=false;scene.add(dot);return dot;});
 const scoreMarks=Array.from({length:10},()=>{const mark=flatRing(.14,.027,'#f9e9bb');mark.visible=false;mark.position.y=.12;scene.add(mark);return mark;});
 return {scene,sun,ball,shadow,halo,aim,landing,path,rollPath,firstTouch,trail,scoreMarks,targetRims};
}
export type RangeWorld=ReturnType<typeof makeRangeWorld>;
export function disposeRangeWorld(scene:THREE.Scene){const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();scene.traverse(object=>{const mesh=object as THREE.Mesh;if(mesh.geometry)geometries.add(mesh.geometry);for(const material of Array.isArray(mesh.material)?mesh.material:mesh.material?[mesh.material]:[])if(!isSharedMaterial(material))materials.add(material);});geometries.forEach(item=>item.dispose());materials.forEach(item=>item.dispose());}

