import {expect,it,vi} from 'vitest';
import * as THREE from 'three';
import {HOLES,starterHole} from '@infini-golf/content';
import {SCENERY_ASSETS,sceneryFootprint,sceneryPlacementIssue,type SceneryPlacement} from '@infini-golf/shared';
import {buildBoard,colorPlacementGhost,isSharedMaterial,sceneryMesh,sceneryPlacementGhost,themeScenery,courseSceneryBaseY,COURSE_GARDEN_Y,COURSE_BOARD_TOP_Y} from '../apps/web/src/geometry';
import {createSceneryPreviewSync,createPointerMotionTracker,projectSceneryPointer,disposeSceneTree} from '../apps/web/src/CourseScene';
import {sceneryProxy} from '../apps/web/src/course-renderer';
import {RANGE_OUTLINE,RANGE_SCENERY,RANGE_GARDEN_Y,makeRangeWorld,disposeRangeWorld} from '../apps/web/src/range-scene-world';

it('dresses all current courses with stable off-floor props without altering published snapshots',()=>{
 for(const hole of HOLES){const original=JSON.stringify(hole),first=themeScenery(hole);expect(first.length,hole.id).toBeGreaterThanOrEqual(3);expect(first.length).toBeLessThanOrEqual(4);expect(themeScenery(hole)).toEqual(first);for(const p of first)expect(sceneryPlacementIssue({...hole,scenery:[...(hole.scenery??[]),...first]},p,p.id),hole.id+' '+p.assetId).toBeUndefined();expect(JSON.stringify(hole)).toBe(original);}
});

it('uses real selectable geometry within each declared rotated and scaled footprint',()=>{
 for(const asset of SCENERY_ASSETS)for(const rotation of [0,45,90]){
  const p:SceneryPlacement={id:'owned-'+asset.id,assetId:asset.id,x:-3,y:4,rotation,scale:1.5},mesh=sceneryMesh(p),bounds=new THREE.Box3().setFromObject(mesh),footprint=sceneryFootprint(p);expect(bounds.min.x).toBeGreaterThanOrEqual(footprint.minX-.003);expect(bounds.max.x).toBeLessThanOrEqual(footprint.maxX+.003);expect(bounds.min.z).toBeGreaterThanOrEqual(footprint.minY-.003);expect(bounds.max.z).toBeLessThanOrEqual(footprint.maxY+.003);expect(bounds.max.y).toBeLessThanOrEqual(asset.height*p.scale+.003);expect(mesh.userData.sceneryId).toBe(p.id);expect(mesh.userData.partId).toBeUndefined();expect(mesh.userData.sceneryPlacement).toEqual(p);disposeSceneTree(mesh);
 }
});

it('keeps automatic decorations out of editor selection and gives authored props their exact scene transform',()=>{
 const hole=starterHole(),p:SceneryPlacement={id:'my-pond',assetId:'lily-pond',x:-2,y:4,rotation:90,scale:1.25};hole.scenery=[p];const before=JSON.stringify(hole),board=buildBoard(hole,true),owned=board.children.find(node=>node.userData.sceneryId===p.id)!;
 expect(owned).toBeDefined();expect(owned.position.toArray()).toEqual([p.x,COURSE_GARDEN_Y,p.y]);expect(owned.rotation.y).toBeCloseTo(-Math.PI/2);expect(owned.scale.toArray()).toEqual([1.25,1.25,1.25]);expect(board.children.filter(node=>node.userData.automaticScenery).every(node=>!node.userData.sceneryId)).toBe(true);expect(JSON.stringify(hole)).toBe(before);
 board.updateMatrixWorld(true);const hits=new THREE.Raycaster(new THREE.Vector3(p.x,20,p.y),new THREE.Vector3(0,-1,0)).intersectObject(owned,true);expect(hits.length).toBeGreaterThan(0);disposeSceneTree(board);
});

it('owns ghost geometry and tint materials without recoloring or disposing the shared studio palette',()=>{
 const p:SceneryPlacement={id:'ghost',assetId:'tea-cottage',x:10,y:8,rotation:45,scale:1.2},real=sceneryMesh(p),realMesh=real.children[0] as THREE.Mesh,realMaterial=realMesh.material as THREE.MeshStandardMaterial,realColor=realMaterial.color.getHex(),sharedDispose=vi.spyOn(realMaterial,'dispose'),ghost=sceneryPlacementGhost(p),clones:THREE.Material[]=[];
 try{ghost.traverse(node=>{const material=(node as THREE.Mesh).material;if(material&&!Array.isArray(material)){clones.push(material);expect(isSharedMaterial(material)).toBe(false);}});expect(clones.length).toBeGreaterThan(0);colorPlacementGhost(ghost,false);expect(realMaterial.color.getHex()).toBe(realColor);expect(ghost.userData.sceneryPreview).toBe(true);expect(ghost.children.some(node=>node.userData.placementFootprint)).toBe(true);const disposed=clones.map(material=>vi.spyOn(material,'dispose'));disposeSceneTree(ghost);disposed.forEach(spy=>expect(spy).toHaveBeenCalledOnce());expect(sharedDispose).not.toHaveBeenCalled();}finally{sharedDispose.mockRestore();disposeSceneTree(real);}
});

it('provides distinct bounded Canvas silhouettes for all twelve catalog assets',()=>{
 const signatures=new Set<string>();for(const asset of SCENERY_ASSETS){const shapes=sceneryProxy(asset.id);expect(shapes.length).toBeGreaterThan(2);expect(shapes.length).toBeLessThan(70);const points=shapes.flatMap(s=>s.points);expect(points.every(p=>p.every(Number.isFinite))).toBe(true);for(const [x,y,z] of points){expect(Math.abs(x)).toBeLessThanOrEqual(asset.width/2+.001);expect(Math.abs(z)).toBeLessThanOrEqual(asset.depth/2+.001);expect(y).toBeGreaterThanOrEqual(-.001);expect(y).toBeLessThanOrEqual(asset.height+.001);}signatures.add(JSON.stringify(shapes));}expect(signatures.size).toBe(12);
});

it('places the range props beyond the field boundary and instantiates the same bounded catalog',()=>{
 const inside=(x:number,z:number)=>{let result=false;for(let i=0,j=RANGE_OUTLINE.length-1;i<RANGE_OUTLINE.length;j=i++){const a=RANGE_OUTLINE[i],b=RANGE_OUTLINE[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])result=!result;}return result;};
 for(const p of RANGE_SCENERY){const b=sceneryFootprint(p);for(const x of [b.minX,p.x,b.maxX])for(const z of [b.minY,p.y,b.maxY])expect(inside(x,z),p.id).toBe(false);}
 const world=makeRangeWorld(),placed:THREE.Object3D[]=[];world.scene.traverse(node=>{if(node.userData.sceneryAsset)placed.push(node);});expect(placed.map(node=>node.userData.sceneryAsset).sort()).toEqual(RANGE_SCENERY.map(p=>p.assetId).sort());expect(placed.every(node=>node.position.y===RANGE_GARDEN_Y)).toBe(true);disposeRangeWorld(world.scene);
});

it('shows suggested scenery coordinates, preserves pointer hover, and resyncs explicit fields without replacing the ghost',()=>{
 const hole=starterHole(),initial:SceneryPlacement={id:'preview',assetId:'lily-pond',x:-2,y:4,rotation:0,scale:1},ghost=sceneryPlacementGhost(initial),present=vi.fn((p:SceneryPlacement)=>{ghost.position.set(p.x,courseSceneryBaseY(hole,p),p.y);colorPlacementGhost(ghost,!sceneryPlacementIssue(hole,p));}),sync=createSceneryPreviewSync(present);
 try{
  sync(initial);expect(ghost.position.toArray()).toEqual([-2,COURSE_GARDEN_Y,4]);expect(sceneryPlacementIssue(hole,initial)).toBeUndefined();
  // A user hovering over the fairway keeps that pointer preview until a field changes.
  ghost.position.set(4,-.08,4);sync({...initial});expect(ghost.position.toArray()).toEqual([4,-.08,4]);expect(present).toHaveBeenCalledTimes(1);
  const moved={...initial,x:-3,y:6};sync(moved);expect(ghost.position.toArray()).toEqual([-3,COURSE_GARDEN_Y,6]);expect(present).toHaveBeenCalledTimes(2);
  ghost.position.set(5,-.08,5);sync({...moved,rotation:90});expect(ghost.position.toArray()).toEqual([-3,COURSE_GARDEN_Y,6]);
  ghost.position.set(5,-.08,5);sync({...moved,rotation:90,scale:1.25});expect(ghost.position.toArray()).toEqual([-3,COURSE_GARDEN_Y,6]);
  // Leaving the tool and choosing the same card again presents its planned spot.
  sync();ghost.position.set(5,-.08,5);sync(initial);expect(ghost.position.toArray()).toEqual([-2,COURSE_GARDEN_Y,4]);
 }finally{disposeSceneTree(ghost);}
});

it('grounds outside scenery on the garden while preserving the wooden cap under empty board cells and edge overhangs',()=>{
 const hole=starterHole(),template:SceneryPlacement={id:'cottage',assetId:'tea-cottage',x:-3,y:4,rotation:0,scale:1};hole.surfaces=hole.surfaces.filter(cell=>cell.x<2||cell.x>7||cell.y<2||cell.y>7);
 for(const [x,expected] of [[-3,COURSE_GARDEN_Y],[4,COURSE_BOARD_TOP_Y],[-.3,COURSE_BOARD_TOP_Y]]){const p={...template,x};expect(courseSceneryBaseY(hole,p)).toBe(expected);const mesh=sceneryMesh(p,false,courseSceneryBaseY(hole,p));expect(new THREE.Box3().setFromObject(mesh).min.y).toBeCloseTo(expected,3);disposeSceneTree(mesh);}
 hole.scenery=[template];const board=buildBoard(hole);for(const node of board.children.filter(n=>n.userData.sceneryAsset||n.userData.decorationKind)){expect(node.position.y).toBe(COURSE_GARDEN_Y);}disposeSceneTree(board);
 expect(RANGE_GARDEN_Y).not.toBe(COURSE_GARDEN_Y);
});

it('projects scenery placement through its real support plane, including a hover across board/garden contexts',()=>{
 const hole=starterHole(),template:SceneryPlacement={id:'preview',assetId:'lily-pond',x:4,y:4,rotation:0,scale:1};
 for(const [x,baseY] of [[-3,COURSE_GARDEN_Y],[4,COURSE_BOARD_TOP_Y]]){const target=new THREE.Vector3(x,baseY,4),direction=new THREE.Vector3(-.4,-1,-.5).normalize(),ray=new THREE.Ray(target.clone().addScaledVector(direction,-20),direction),project=(height:number)=>ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-height),new THREE.Vector3())!;
  const point=projectSceneryPointer(hole,{...template,x:x<0?4:-3},project);expect(point.distanceTo(target)).toBeLessThan(.00001);expect(courseSceneryBaseY(hole,{...template,x:point.x,y:point.z})).toBe(baseY);
 }
});

it('does not treat scroll/reflow pointer events as a new hover after field edits, but accepts real movement',()=>{
 const moved=createPointerMotionTracker(),pointer=(x:number,y:number,pointerId=1)=>({pointerId,clientX:x,clientY:y});
 expect(moved(pointer(600,320))).toBe(false);expect(moved(pointer(500,440))).toBe(true);
 // A pointer down on a numeric field is observed globally, even outside the canvas.
 expect(moved(pointer(280,700))).toBe(true);for(let i=0;i<6;i++)expect(moved(pointer(280,700))).toBe(false);
 expect(moved(pointer(281,700))).toBe(true);expect(moved(pointer(281,700))).toBe(false);
 expect(moved(pointer(40,50,2))).toBe(false);expect(moved(pointer(281,701))).toBe(true);
});
