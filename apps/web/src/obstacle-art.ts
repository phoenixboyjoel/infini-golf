import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

type Point=[number,number,number];
export type ArtShape={points:Point[];color:string};
type ArtBox={size:Point;center:Point;color:string;angle?:number};
const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.84});
export const isObstacleArtMaterial=(value:THREE.Material)=>value===material;
const WOOD='#95704f',DARK_WOOD='#765a43',MOSS='#8ca976',STONE='#d4d2b7';

/** Small planar faces shared by the detailed meshes and simpler Canvas art. */
function boxFaces({size:[w,h,d],center:[x,y,z],color,angle=0}:ArtBox):ArtShape[]{
 const c=Math.cos(angle),s=Math.sin(angle);
 const corners:Point[]=[];
 for(const [dx,dy,dz] of [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]])corners.push([x+dx*w/2,y+dy*h/2*c-dz*d/2*s,z+dy*h/2*s+dz*d/2*c]);
 return [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]].map(indices=>({color,points:indices.map(i=>corners[i])}));
}
function artist(){const shapes:ArtShape[]=[];return {shapes,box:(w:number,h:number,d:number,color:string,x=0,y=0,z=0,angle=0)=>shapes.push(...boxFaces({size:[w,h,d],center:[x,y,z],color,angle})),face:(points:Point[],color:string)=>shapes.push({points,color})};}

/** No new collision surfaces: trim stays on the original supports, above or outside the passage. */
export function windmillArchitecture(width:number,cream:string,detailed=true):ArtShape[]{
 const a=artist(),span=Math.max(1.4,width+.22),half=span/2,rise=.58,angle=Math.atan2(rise,half),slope=Math.hypot(half,rise);
 for(const side of [-1,1]){
  const z=side*(width/2+.075);
  a.box(.64,2.3,.12,cream,.12,1.15,z);
  a.box(.67,.18,.14,STONE,.12,.09,z);
  a.box(.67,.07,.14,WOOD,.12,.42,z);
  a.box(.67,.075,.14,WOOD,.12,2.18,z);
  if(detailed){
   for(const x of [-.19,.43])a.box(.035,2.07,.14,WOOD,x,1.23,z);
   for(const x of [-.216,.466]){
    a.box(.018,.37,.07,'#75999a',x,1.57,z);
    a.box(.025,.022,.085,cream,x,1.57,z);
    a.box(.025,.39,.013,cream,x,1.57,z);
   }
  }
 }
 a.box(.69,.2,width+.28,WOOD,.12,2.3);
 a.box(.7,.09,width+.28,cream,.12,2.43);
 // Two gables and a proper pitched terracotta roof replace the floating cone.
 for(const x of [-.23,.47])a.face([[x,2.43,-half],[x,3.01,0],[x,2.43,half]],cream);
 for(const side of [-1,1]){
  a.box(.88,.07,slope+.025,'#bf735a',.03,2.72,side*half/2,side*angle);
  if(detailed)for(let row=0;row<4;row++)for(let col=0;col<3;col++){
   const t=(row+.5)/4;
   a.box(.276,.035,slope/4*.97,['#d98968','#dca080','#c97e61'][(row+col)%3],-.253+col*.283,3.045-rise*t,side*half*t,side*angle);
  }
  a.box(.9,.07,.055,DARK_WOOD,.03,2.415,side*(half-.006));
 }
 a.box(.9,.085,.09,'#db9876',.03,3.065);
 if(detailed){
  // A little mill plaque and crossed timber on both gables, kept above the sails.
  for(const x of [-.247,.474]){
   a.box(.018,.18,.24,WOOD,x,2.6);
   a.box(.022,.10,.15,'#eacb80',x+(x<0?-.013:.013),2.6);
  }
 }
 return a.shapes;
}

export function windmillSails(cream:string,detailed=true):ArtShape[]{
 const a=artist();
 // Matching sails on the two outer faces stay readable from either approach.
 // Both turn on the existing simulation-driven axle; the gate is unchanged.
 for(const side of [-1,1])for(let arm=0;arm<4;arm++){
  const angle=arm*Math.PI/2+Math.PI/4,c=Math.cos(angle),s=Math.sin(angle);
  const box=(w:number,h:number,d:number,color:string,x:number,y:number,z:number)=>a.box(w,h,d,color,side*(.39-x),y*c-z*s,y*s+z*c,angle);
  box(.075,1.1,.095,WOOD,0,.57,0);
  box(.035,.68,.26,cream,-.055,.78,.055);
  for(const side of [-1,1])box(.045,.71,.023,DARK_WOOD,-.076,.78,.055+side*.131);
  if(detailed)for(let row=0;row<4;row++)box(.047,.022,.26,'#c4a37d',-.08,.48+row*.2,.055);
 }
 return a.shapes;
}

export function waterfallArchitecture(length:number,width:number,height:number,cream:string,detailed=true):ArtShape[]{
 const a=artist(),source=-length/2+.15,rows=Math.min(8,Math.max(2,Math.ceil(height/.34))),step=(height+.18)/rows;
 a.box(length,.025,width,'#79c5cb',0,.02);
 for(const side of [-1,1]){
  const z=side*(width/2+.16);
  a.box(.32,height+.18,.26,'#a4aa92',source,height/2,z);
  if(detailed)for(let row=0;row<rows;row++){
   a.box(row%2?.35:.33,step*.9,.275,[cream,STONE,'#bec6aa'][row%3],source+(row%2?.006:-.006),-.08+(row+.5)*step,z);
   if(row%3===1)a.box(.012,step*.42,.2,MOSS,source+.183,-.08+(row+.6)*step,z);
  }
  a.box(.38,.1,.3,cream,source,height+.11,z);
  // Tufts are planted on the lintel rather than stretching into the stream.
  if(detailed)for(let i=0;i<3;i++)a.box(.065,.1+(i%2)*.06,.04,i%2?MOSS:'#b0bc8a',source-.09+i*.09,height+.22,side*(width/2+.21),side*.18);
 }
 a.box(.38,.16,width+.6,cream,source,height+.1);
 a.box(.3,.055,width,'#9ddcdd',source,height+.207);
 if(detailed){
  const stones=Math.max(2,Math.min(12,Math.ceil((width+.6)/.3)));
  for(let i=0;i<stones;i++)a.box(.018,.125,(width+.6)/stones*.91,i%2?STONE:cream,source+.199,height+.095,((i+.5)/stones-.5)*(width+.6));
 }
 return a.shapes;
}

/** One shared material and draw call per assembly; the scene owns the merged geometry. */
export function obstacleArtMesh(shapes:ArtShape[],name:string):THREE.Mesh{
 const positions:number[]=[],colors:number[]=[];
 for(const {points,color} of shapes){const tint=new THREE.Color(color);for(let i=1;i<points.length-1;i++)for(const point of [points[0],points[i],points[i+1]]){positions.push(...point);colors.push(tint.r,tint.g,tint.b);}}
 const front=new THREE.BufferGeometry();front.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));front.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));front.computeVertexNormals();
 // The flat gables can be seen from either side. Merge reversed faces instead
 // of a double-sided material so shadows and Canvas keep consistent geometry.
 const back=front.clone(),p=back.getAttribute('position'),c=back.getAttribute('color');
 for(let i=0;i<p.count;i+=3)for(const attribute of [p,c])for(let axis=0;axis<3;axis++){const values=attribute.array,index=(i+1)*3+axis,temp=values[index];values[index]=values[(i+2)*3+axis];values[(i+2)*3+axis]=temp;}
 back.computeVertexNormals();const geometry=mergeGeometries([front,back])!;front.dispose();back.dispose();geometry.computeBoundingBox();geometry.computeBoundingSphere();
 const mesh=new THREE.Mesh(geometry,material);mesh.name=name;mesh.userData.obstacleArt=name;mesh.castShadow=true;mesh.receiveShadow=true;return mesh;
}
