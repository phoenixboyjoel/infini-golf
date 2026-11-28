import {describe,it,expect} from 'vitest';
import {RANGE_TARGETS,resolveShot,sampleFlight} from '../apps/web/src/range-model';
import {RANGE_OUTLINE,RANGE_MOWING_ROWS,RANGE_DISTANCE_MARKERS,rangeStripOutline,makeRangeWorld,disposeRangeWorld} from '../apps/web/src/range-scene-world';
import {rangeBallPosition,RANGE_BALL_RADIUS,RANGE_GROUND_Y} from '../apps/web/src/range-camera';
import {rangeMetersToWorld} from '../apps/web/src/range-space';
import {isSharedMaterial,mat} from '../apps/web/src/geometry';
import * as THREE from 'three';

function onTurf(x:number,z:number){x/=.97;z/=.97;let inside=false;for(let i=0,j=RANGE_OUTLINE.length-1;i<RANGE_OUTLINE.length;j=i++){const a=RANGE_OUTLINE[i],b=RANGE_OUTLINE[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;}return inside;}
describe('expanded range meadow',()=>{
 it('contains the complete legal flight and roll envelope with an edge margin',()=>{
  for(let angle=-50;angle<=50;angle+=5)for(const power of [1,20,50,80,100]){const shot=resolveShot({angle,power});for(let t=0;t<=shot.duration;t+=.1){const f=sampleFlight(shot,t);expect(onTurf(rangeMetersToWorld(f.x),-rangeMetersToWorld(f.y)),`${angle}° ${power}% at ${t}`).toBe(true);}expect(onTurf(rangeMetersToWorld(shot.landing.x),-rangeMetersToWorld(shot.landing.y))).toBe(true);}
 });
 it('contains every target outer edge and clips mowing rows to the field',()=>{
  for(const target of RANGE_TARGETS)for(let angle=0;angle<Math.PI*2;angle+=Math.PI/24)expect(onTurf(rangeMetersToWorld(target.x+Math.cos(angle)*target.radius),-rangeMetersToWorld(target.y+Math.sin(angle)*target.radius)),target.name).toBe(true);
  for(const row of RANGE_MOWING_ROWS){const polygon=rangeStripOutline(row.z,row.depth);expect(polygon.length).toBeGreaterThanOrEqual(3);for(const [,z] of polygon){expect(z).toBeGreaterThanOrEqual(row.z-row.depth/2-1e-8);expect(z).toBeLessThanOrEqual(row.z+row.depth/2+1e-8);}}
 });
 it('has flat target rings without any cup or flag parts and a visible ball rotation mark',()=>{
  const world=makeRangeWorld(),partKinds:string[]=[];try{world.scene.traverse(object=>{if(object.userData.partKind)partKinds.push(object.userData.partKind);});expect(partKinds).toEqual([]);expect(world.targetRims).toHaveLength(5);expect(world.targetRims.every(rim=>rim.position.y<.12)).toBe(true);expect(world.ball.children).toHaveLength(2);}finally{disposeRangeWorld(world.scene);world.scene.clear();}
 });
 it('puts the rolling ball on the shared turf height and keeps painted targets above it',()=>{
  const world=makeRangeWorld(),shot=resolveShot({angle:0,power:100}),frame=sampleFlight(shot,shot.rollStartTime+.4);try{
   const turf=world.scene.getObjectByName('range-turf')!;expect(turf.position.y).toBe(RANGE_GROUND_Y);expect(rangeBallPosition(frame).y-RANGE_BALL_RADIUS).toBeCloseTo(turf.position.y,12);
   let decals=0;world.scene.traverse(object=>{if(object.name==='range-target-decal'){decals++;expect(object.position.y).toBeGreaterThan(turf.position.y);expect(object.position.y-turf.position.y).toBeLessThan(.006);}if(object.name==='range-mowing-strip')expect(object.position.y-turf.position.y).toBeCloseTo(.001,12);});expect(decals).toBe(20);
  }finally{disposeRangeWorld(world.scene);world.scene.clear();}
 });
 it('orders private ground materials without changing or disposing the shared palette',()=>{
  const shared=mat('#609f5f'),sharedState={depthWrite:shared.depthWrite,polygonOffset:shared.polygonOffset},world=makeRangeWorld(),materials=new Set<THREE.Material>(),disposed=new Set<THREE.Material>();let sharedDisposals=0;const onSharedDispose=()=>sharedDisposals++;shared.addEventListener('dispose',onSharedDispose);
  try{world.scene.traverse(object=>{if(!['range-target-decal','range-mowing-strip','range-ground-ring','range-distance-paint'].includes(object.name))return;const material=(object as THREE.Mesh).material as THREE.Material;expect(isSharedMaterial(material)).toBe(false);expect(materials.has(material)).toBe(false);materials.add(material);material.addEventListener('dispose',()=>disposed.add(material));expect(material.depthWrite).toBe(false);expect(material.depthTest).toBe(true);expect(material.polygonOffset).toBe(true);expect(material.polygonOffsetFactor).toBeLessThan(0);if(object.name==='range-target-decal')expect([2,3,4,5]).toContain(object.renderOrder);if(object.name==='range-ground-ring')expect(object.renderOrder).toBeGreaterThanOrEqual(6);});disposeRangeWorld(world.scene);expect(disposed.size).toBe(materials.size);expect(sharedDisposals).toBe(0);expect({depthWrite:shared.depthWrite,polygonOffset:shared.polygonOffset}).toEqual(sharedState);}finally{shared.removeEventListener('dispose',onSharedDispose);world.scene.clear();}
 });
 it('uses true radial meter markings and stretches target positions while keeping the ball size',()=>{
  expect(RANGE_DISTANCE_MARKERS.map(marker=>marker.meters)).toEqual([50,100,150,200,250,300]);for(const marker of RANGE_DISTANCE_MARKERS)for(const [x,z] of marker.arc){expect(Math.hypot(x,z)).toBeCloseTo(rangeMetersToWorld(marker.meters),10);expect(onTurf(x,z)).toBe(true);}
  const world=makeRangeWorld();try{world.targetRims.forEach((rim,i)=>{expect(rim.position.x).toBeCloseTo(rangeMetersToWorld(RANGE_TARGETS[i].x),10);expect(rim.position.z).toBeCloseTo(-rangeMetersToWorld(RANGE_TARGETS[i].y),10);});expect(world.ball.geometry.parameters.radius).toBe(.22);expect(world.scene.getObjectsByProperty('name','range-distance-paint')).toHaveLength(6);}finally{disposeRangeWorld(world.scene);world.scene.clear();}
 });
});
