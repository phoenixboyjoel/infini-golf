import {expect,it,vi} from 'vitest';
import * as THREE from 'three';
import {object} from '@infini-golf/content';
import {partMesh,mat} from '../apps/web/src/geometry.ts';
import {disposeSceneTree} from '../apps/web/src/CourseScene.tsx';

it('the visible windmill barrier stays on the authoritative collision plane in every rotation',()=>{
 for(const rotation of [0,90,180,270]){
  const root=partMesh(object('mill','windmill',3,4,rotation,{width:1.8}));root.updateMatrixWorld(true);
  const gate=root.children.find(c=>c.userData.windmillGate)!,rotor=root.children.find(c=>c.userData.windmillRotor)!;
  const center=root.getWorldPosition(new THREE.Vector3()),normal=new THREE.Vector3(1,0,0).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()));
  expect(gate.getWorldPosition(new THREE.Vector3()).sub(center).dot(normal)).toBeCloseTo(0,6);
  expect(rotor.getWorldPosition(new THREE.Vector3()).sub(center).dot(normal)).toBeCloseTo(0,6);disposeSceneTree(root);
 }
});

it('all force arrows and the portal exit point along the same world direction as simulation',()=>{
 for(const part of ['boost','conveyor','fan','portal'] as const)for(const degrees of [0,90,180,270]){
  const root=partMesh(object('example',part,3,4,part==='portal'?degrees:15,part==='portal'?{}:{direction:degrees}));
  root.updateMatrixWorld(true);const arrow=root.children.find(child=>child instanceof THREE.Group&&!child.userData.fan)!;
  const heading=new THREE.Vector3(0,0,1).applyQuaternion(arrow.getWorldQuaternion(new THREE.Quaternion()));
  expect(heading.x,part).toBeCloseTo(Math.cos(degrees*Math.PI/180),6);expect(heading.z,part).toBeCloseTo(Math.sin(degrees*Math.PI/180),6);disposeSceneTree(root);
 }
});

it('scene cleanup frees unique meshes, line resources and bitmap textures once while retaining the shared palette',()=>{
 const root=new THREE.Group(),geometry=new THREE.BoxGeometry(1,1,1),bitmap={close:vi.fn()},texture=new THREE.Texture(bitmap as any),material=new THREE.MeshBasicMaterial({map:texture}),palette=mat('#123456');
 root.add(new THREE.Mesh(geometry,material),new THREE.Mesh(geometry,material),new THREE.Mesh(geometry,palette));
 const lineGeometry=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3(1,0,0)]),lineMaterial=new THREE.LineBasicMaterial();root.add(new THREE.Line(lineGeometry,lineMaterial));
 const meshDispose=vi.spyOn(geometry,'dispose'),materialDispose=vi.spyOn(material,'dispose'),textureDispose=vi.spyOn(texture,'dispose'),paletteDispose=vi.spyOn(palette,'dispose'),lineDispose=vi.spyOn(lineGeometry,'dispose'),lineMaterialDispose=vi.spyOn(lineMaterial,'dispose');
 disposeSceneTree(root);expect(meshDispose).toHaveBeenCalledTimes(1);expect(materialDispose).toHaveBeenCalledTimes(1);expect(textureDispose).toHaveBeenCalledTimes(1);expect(bitmap.close).toHaveBeenCalledTimes(1);expect(lineDispose).toHaveBeenCalledTimes(1);expect(lineMaterialDispose).toHaveBeenCalledTimes(1);expect(paletteDispose).not.toHaveBeenCalled();
});
