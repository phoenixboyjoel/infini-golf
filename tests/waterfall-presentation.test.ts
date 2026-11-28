import {expect,it} from 'vitest';
import * as THREE from 'three';
import {starterHole} from '@infini-golf/content';
import {LEGACY_PHYSICS_VERSION,validateHole} from '@infini-golf/shared';
import {animateWaterfall,partMesh} from '../apps/web/src/geometry';
import {partFootprint,placementFeedback,placementTemplate,stamp} from '../apps/web/src/editor-model';
import {thumbnail} from '../apps/server/src/pages';
import {createSceneryAnimator} from '../apps/web/src/scenery-animation';

it('waterfall flow rotates with the authored part and reduced motion returns to static marks',()=>{
 const part={...placementTemplate('waterfall',0,90),x:5,y:5},root=partMesh(part),drop=root.children.find(o=>o.userData.waterfallDrop)!,foam=root.children.find(o=>o.userData.waterfallFoam)!;
 const first={drop:drop.position.y,foam:foam.position.x};animateWaterfall(root,.6);
 expect(drop.position.y).not.toBe(first.drop);expect(foam.position.x).not.toBe(first.foam);
 root.updateMatrixWorld(true);const direction=new THREE.Vector3(1,0,0).transformDirection(root.matrixWorld);
 expect(direction.x).toBeCloseTo(0);expect(direction.z).toBeCloseTo(1);
 animateWaterfall(root,600,true);expect(drop.position.y).toBeCloseTo(first.drop);expect(foam.position.x).toBeCloseTo(first.foam);
 for(const child of root.children){if(child.userData.waterfallDrop)expect(child.position.y).toBeGreaterThanOrEqual(.12);if(child.userData.waterfallFoam)expect(Math.abs(child.position.x)).toBeLessThanOrEqual(1.25);}
});

it('builder exposes stream dimensions, constrains its rotated footprint and shares the animated-part budget',()=>{
 const hole=starterHole(),p={...placementTemplate('waterfall'),x:5,y:5};
 expect(p.config).toEqual({length:2.5,width:1.8,rise:2,speed:'medium'});
 const unrotated=partFootprint(p),rotated=partFootprint({...p,rotation:90});expect(rotated.x).toBeCloseTo(unrotated.y);expect(rotated.y).toBeCloseTo(unrotated.x);
 for(const length of [.25,2.5,8])for(const rotation of [0,45,90]){const placed={...p,x:0,y:0,rotation,config:{...p.config,length}},bounds=new THREE.Box3().setFromObject(partMesh(placed)),footprint=partFootprint(placed);expect(Math.max(Math.abs(bounds.min.x),Math.abs(bounds.max.x))).toBeLessThanOrEqual(footprint.x);expect(Math.max(Math.abs(bounds.min.z),Math.abs(bounds.max.z))).toBeLessThanOrEqual(footprint.y);}
 expect(placementFeedback(hole,p).valid).toBe(true);expect(placementFeedback(hole,{...p,x:.25}).valid).toBe(false);
 const full={...hole,objects:[...hole.objects,...Array.from({length:12},(_,i)=>({...p,id:'flow'+i}))]};
 expect(placementFeedback(full,p).reason).toContain('12');expect(stamp(full,'waterfall',5,5,'extra')).toBe(full);
});

it('published waterfall thumbnails show direction and legacy replays reject the new part',()=>{
 const hole=starterHole();hole.objects.push({...placementTemplate('waterfall',0,90),id:'current',x:5,y:5});
 expect(validateHole(hole).errors).toEqual([]);expect(validateHole({...hole,physicsVersion:LEGACY_PHYSICS_VERSION}).errors.length).toBeGreaterThan(0);
 const svg=thumbnail(hole);expect(svg).toContain('data-part="waterfall"');expect(svg).toContain('rotate(90)');expect(svg).toContain('#79C5CB');
});

it('waterfall streaks, foam and splash loops remain visible and return to their authored resting transforms',()=>{
 const root=partMesh({...placementTemplate('waterfall'),config:{length:4,width:2.2,rise:2,speed:'fast'}}),nodes=root.children,rest=nodes.map(node=>({position:node.position.clone(),scale:node.scale.clone(),quaternion:node.quaternion.clone()})),animator=createSceneryAnimator(root),drops=nodes.filter(n=>n.userData.waterfallDrop),foam=nodes.filter(n=>n.userData.waterfallFoam),splashes=nodes.filter(n=>n.userData.waterfallSplash),ripples=nodes.filter(n=>n.userData.waterfallRipple);
 expect(drops).toHaveLength(14);expect(foam).toHaveLength(10);expect(splashes).toHaveLength(6);expect(ripples).toHaveLength(3);
 for(const t of [.1,.4,.9,1.7,4.1]){animator.update(t,false);expect(splashes.some(n=>n.position.y>.18)).toBe(true);for(const node of drops){expect(node.position.y).toBeGreaterThanOrEqual(.12);expect(node.position.y).toBeLessThan(2.12);expect(node.visible).toBe(true);}for(const node of foam)expect(Math.abs(node.position.x)).toBeLessThanOrEqual(2);for(const node of ripples){expect(node.scale.x).toBeGreaterThan(0);expect(node.visible).toBe(true);}}
 animator.update(90,true);nodes.forEach((node,i)=>{expect(node.position.equals(rest[i].position)).toBe(true);expect(node.scale.equals(rest[i].scale)).toBe(true);expect(node.quaternion.equals(rest[i].quaternion)).toBe(true);});animator.dispose();
});
