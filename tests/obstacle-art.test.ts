import {expect,it,vi} from 'vitest';
import * as THREE from 'three';
import {object} from '@infini-golf/content';
import {isSharedMaterial,partMesh,placementGhost,colorPlacementGhost} from '../apps/web/src/geometry';
import {disposeSceneTree} from '../apps/web/src/CourseScene';
import {partFootprint} from '../apps/web/src/editor-model';
import {obstacleArtMesh,waterfallArchitecture,windmillArchitecture,windmillSails} from '../apps/web/src/obstacle-art';

it('keeps the richer windmill architecture inside its declared footprint and its passage open',()=>{
 for(const width of [.5,1.8,2.4,4])for(const rotation of [0,45,90,270]){
  const part=object('mill','windmill',0,0,rotation,{width}),shape=obstacleArtMesh(windmillArchitecture(width,'#efe0be'),'test');shape.rotation.y=-rotation*Math.PI/180;
  const bounds=new THREE.Box3().setFromObject(shape),footprint=partFootprint(part);
  expect(Math.max(Math.abs(bounds.min.x),Math.abs(bounds.max.x))).toBeLessThanOrEqual(footprint.x+.00001);expect(Math.max(Math.abs(bounds.min.z),Math.abs(bounds.max.z))).toBeLessThanOrEqual(footprint.y+.00001);
  shape.rotation.y=0;shape.updateMatrixWorld(true);
  for(const z of [-.4,0,.4].map(f=>f*width))expect(new THREE.Raycaster(new THREE.Vector3(-2,.15,z),new THREE.Vector3(1,0,0),0,4).intersectObject(shape)).toHaveLength(0);
  disposeSceneTree(shape);
 }
});

it('keeps stonework outside the passable waterfall at small and large authored dimensions',()=>{
 for(const length of [.25,2.5,8])for(const width of [.5,1.8,4])for(const rise of [.5,4]){
  const p=object('fall','waterfall',0,0,45,{length,width,rise}),mesh=obstacleArtMesh(waterfallArchitecture(length,width,rise,'#efe0be'),'test');mesh.rotation.y=-Math.PI/4;const bounds=new THREE.Box3().setFromObject(mesh),footprint=partFootprint(p);
  expect(Math.max(Math.abs(bounds.min.x),Math.abs(bounds.max.x))).toBeLessThanOrEqual(footprint.x+.00001);expect(Math.max(Math.abs(bounds.min.z),Math.abs(bounds.max.z))).toBeLessThanOrEqual(footprint.y+.00001);
  mesh.rotation.y=0;mesh.updateMatrixWorld(true);for(const z of [-.4,0,.4].map(f=>f*width))expect(new THREE.Raycaster(new THREE.Vector3(-length/2-1,.15,z),new THREE.Vector3(1,0,0),0,length+2).intersectObject(mesh)).toHaveLength(0);disposeSceneTree(mesh);
 }
});

it('adds detail while reducing obstacle mesh and triangle costs, with unchanged animation handles',()=>{
 for(const kind of ['windmill','waterfall'] as const){const root=partMesh(object('feature',kind,0,0,0,{})),meshes:THREE.Mesh[]=[];root.traverse(node=>{if(node instanceof THREE.Mesh)meshes.push(node);});const triangles=meshes.reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.getAttribute('position').count)/3,0);
  expect(meshes.length).toBeLessThanOrEqual(kind==='windmill'?6:37);expect(triangles).toBeLessThan(kind==='windmill'?8805:11477);
  if(kind==='windmill'){const rotor=root.children.filter(n=>n.userData.windmillRotor),gate=root.children.filter(n=>n.userData.windmillGate);expect(rotor).toHaveLength(1);expect(gate).toHaveLength(1);expect(rotor[0].position.toArray()).toEqual([0,1.25,0]);expect(gate[0].position.toArray()).toEqual([0,.15,0]);}
  else for(const [tag,count] of [['waterfallDrop',14],['waterfallFoam',10],['waterfallSplash',6],['waterfallRipple',3]] as const)expect(root.children.filter(n=>n.userData[tag])).toHaveLength(count);
  disposeSceneTree(root);
 }
});

it('uses bounded semantic Canvas shapes instead of expanding the detailed merged geometry',()=>{
 const detailed=windmillArchitecture(2.4,'#efe0be'),simple=windmillArchitecture(2.4,'#efe0be',false);
 const sails=windmillSails('#efe0be').flatMap(shape=>shape.points);
 expect(Math.max(...sails.map(([x])=>Math.abs(x)))).toBeLessThan(.5);
 expect(sails.some(([x])=>x<-.4)).toBe(true);expect(sails.some(([x])=>x>.4)).toBe(true);
 expect(simple.length).toBeLessThan(detailed.length);expect(simple.length).toBeLessThan(110);expect(windmillSails('#efe0be',false).length).toBeLessThanOrEqual(192);expect(waterfallArchitecture(8,4,4,'#efe0be',false).length).toBeLessThan(60);
 for(const shapes of [detailed,simple,waterfallArchitecture(.25,.5,.5,'#ebc765')])expect(shapes.every(shape=>shape.points.length<=4&&shape.points.flat().every(Number.isFinite))).toBe(true);
});

it('keeps merged palette ownership isolated from ghosts and other course instances',()=>{
 const p=object('mill','windmill',0,0,0,{}),first=partMesh(p),second=partMesh(p),ghost=placementGhost(p),mesh=first.children.find(n=>n.userData.obstacleArt) as THREE.Mesh,other=second.children.find(n=>n.userData.obstacleArt) as THREE.Mesh,palette=mesh.material as THREE.MeshStandardMaterial;
 const paletteDispose=vi.spyOn(palette,'dispose'),otherDispose=vi.spyOn(other.geometry,'dispose');
 try{expect(isSharedMaterial(palette)).toBe(true);expect(other.material).toBe(palette);expect(mesh.geometry).not.toBe(other.geometry);colorPlacementGhost(ghost,false);ghost.traverse(node=>{if(node instanceof THREE.Mesh){const material=node.material as THREE.MeshStandardMaterial;expect(material.vertexColors).toBe(false);expect(material).not.toBe(palette);}});disposeSceneTree(ghost);disposeSceneTree(first);expect(paletteDispose).not.toHaveBeenCalled();expect(otherDispose).not.toHaveBeenCalled();expect(palette.vertexColors).toBe(true);}finally{paletteDispose.mockRestore();otherDispose.mockRestore();disposeSceneTree(second);}
});
