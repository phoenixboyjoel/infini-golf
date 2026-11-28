import {describe,expect,it} from 'vitest';
import * as THREE from 'three';
import {starterHole} from '@infini-golf/content';
import {brushCells,contentKey,paintStroke,placementFeedback,placementTemplate,pushHistory,stamp,undoHistory} from '../apps/web/src/editor-model';
import {colorPlacementGhost,isSharedMaterial,mat,placementGhost} from '../apps/web/src/geometry';
import {disposeSceneTree} from '../apps/web/src/CourseScene';

describe('previewed placement and whole-stroke editing',()=>{
  it('uses snapped, bounded previews and distinguishes new overlaps from moving the same part',()=>{
    let h=starterHole();const template=placementTemplate('rail',0,45);
    expect(placementFeedback(h,{...template,x:5.38,y:5.63})).toMatchObject({valid:true,x:5.5,y:5.75});
    expect(placementFeedback(h,{...template,x:.1,y:4}).valid).toBe(false);
    h=stamp(h,'rail',5.5,5.75,'existing');
    expect(placementFeedback(h,{...template,x:5.5,y:5.75}).reason).toContain('already has a part');
    expect(placementFeedback(h,{...h.objects.find(p=>p.id==='existing')!},'existing').valid).toBe(true);
    expect(placementFeedback(h,{...placementTemplate('cup'),x:.5,y:.5}).reason).toContain('dry floor');
    expect(placementFeedback(h,{...placementTemplate('ramp',8),x:6,y:6}).reason).toContain('height 8');
  });

  it('fills fast brush motion continuously and stores one undo command for the complete stroke',()=>{
    const original=starterHole(),before=contentKey(original),cells=brushCells({x:2.2,y:2.2},{x:8.8,y:7.8});
    expect(cells[0]).toEqual({x:2,y:2});expect(cells.at(-1)).toEqual({x:8,y:7});
    for(let i=1;i<cells.length;i++)expect(Math.abs(cells[i].x-cells[i-1].x)+Math.abs(cells[i].y-cells[i-1].y)).toBe(1);
    const painted=paintStroke(original,[...cells,...cells,{x:-1,y:2}], 'fairway',2);
    expect(painted.surfaces.filter(s=>s.elevation===2)).toHaveLength(cells.length);
    const history=pushHistory({past:[],present:original,future:[]},painted);expect(history.past).toHaveLength(1);
    expect(contentKey(undoHistory(history).present)).toBe(before);expect(contentKey(original)).toBe(before);
  });

  it('erases a brush region atomically and refuses to remove the last floor',()=>{
    const original=starterHole(),cells=[{x:3,y:3},{x:3,y:4},{x:3,y:4}];
    expect(paintStroke(original,cells,'fairway',0,true).surfaces.length).toBe(original.surfaces.length-2);
    expect(()=>paintStroke(original,original.surfaces,'fairway',0,true)).toThrow('at least one floor');
    expect(paintStroke(original,[{x:-1,y:4}],'fairway',0)).toBe(original);
  });

  it('keeps ghost orientation and validity tint separate from the authored palette',()=>{
    const palette=mat('#efe0be'),before=palette.color.getHexString(),ghost=placementGhost(placementTemplate('rail',0,90));
    ghost.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(ghost);expect(box.max.z-box.min.z).toBeGreaterThan(box.max.x-box.min.x);
    let materials=0;ghost.traverse(o=>{const mesh=o as THREE.Mesh;for(const material of Array.isArray(mesh.material)?mesh.material:mesh.material?[mesh.material]:[]){expect(isSharedMaterial(material)).toBe(false);materials++;}});expect(materials).toBeGreaterThan(1);
    colorPlacementGhost(ghost,false);expect(palette.color.getHexString()).toBe(before);expect(ghost.children.some(o=>o.userData.placementFootprint)).toBe(true);
    disposeSceneTree(ghost);expect(palette.color.getHexString()).toBe(before);
  });
});
