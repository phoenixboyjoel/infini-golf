import {describe, expect, it} from 'vitest';
import * as THREE from 'three';
import {starterHole} from '@infini-golf/content';
import {LEGACY_PHYSICS_VERSION, type PlacedPart} from '@infini-golf/shared';
import {buildBoard, partMesh} from '../apps/web/src/geometry';

const part = (partId: PlacedPart['partId'], config: PlacedPart['config'] = {}): PlacedPart => ({id: partId, partId, x: 4, y: 4, rotation: 0, config});
function hitsAt(root: THREE.Object3D, x: number, z: number) {root.updateMatrixWorld(true); return new THREE.Raycaster(new THREE.Vector3(x, 20, z), new THREE.Vector3(0,-1,0)).intersectObject(root, true).filter(hit=>hit.object instanceof THREE.Mesh);}
function release(root: THREE.Object3D) {const seen = new Set<THREE.BufferGeometry>();root.traverse(o => {const geometry = (o as THREE.Mesh).geometry; if (geometry && !seen.has(geometry)) {geometry.dispose();seen.add(geometry);}});}

describe('raised terrain and feature rendering contracts', () => {
  it('renders 4096 elevated tiles with a bounded batch count and matching terrain heights', () => {
    const hole = {...starterHole(), width: 64, height: 64, objects: [], surfaces: Array.from({length: 4096}, (_, i) => ({x: i % 64, y: Math.floor(i / 64), kind: 'fairway' as const, elevation: i % 8}))};
    const board = buildBoard(hole, true), batches = board.children.filter(o => o instanceof THREE.InstancedMesh) as THREE.InstancedMesh[];
    expect(batches.length).toBeLessThanOrEqual(4);
    expect(batches.filter(o => o.userData.terrainSurface).reduce((n,o) => n + o.count, 0)).toBe(4096);
    expect(hitsAt(board, 7.5, 30.5)[0].point.y).toBeCloseTo(7.025, 3);
    expect(hitsAt(board, .5, 30.5)[0].point.y).toBeCloseTo(.025, 3);
    expect(batches.some(o => o.userData.terrainSupports && o.count === 3584)).toBe(true);
    release(board);
  });

  it('ramp deck climbs along the rotated local +X axis with the requested rise', () => {
    for (const rotation of [0,90,180,270]) {
      const ramp = partMesh({...part('ramp', {length: 4, width: 2, rise: 2}), rotation, elevation: 1}), angle = rotation * Math.PI / 180;
      const low = hitsAt(ramp, 4-Math.cos(angle), 4-Math.sin(angle))[0], high = hitsAt(ramp, 4+Math.cos(angle), 4+Math.sin(angle))[0];
      expect(low.point.y).toBeCloseTo(1.55, 1); expect(high.point.y).toBeCloseTo(2.55, 1);
      expect(high.point.y-low.point.y).toBeCloseTo(1, 5); release(ramp);
    }
  });

  it('parts follow elevated floor unless they carry an explicit height and old cups keep their size', () => {
    const hole = starterHole();hole.surfaces = [{x:4,y:4,kind:'fairway',elevation:3}];
    const inherited = partMesh(part('bumper'),hole), fixed = partMesh({...part('bumper'),elevation:0},hole);
    expect(inherited.position.y).toBe(3);expect(fixed.position.y).toBe(0);
    const current = partMesh(part('cup'),hole), legacy = partMesh(part('cup'),{...hole,physicsVersion:LEGACY_PHYSICS_VERSION});
    expect(((current.children[0] as THREE.Mesh).geometry as THREE.CylinderGeometry).parameters.radiusTop).toBe(.36);
    expect(((legacy.children[0] as THREE.Mesh).geometry as THREE.CylinderGeometry).parameters.radiusTop).toBe(.24);
    [inherited,fixed,current,legacy].forEach(release);
  });

  it('windmill rotor keeps its travel-axis plane while loop height and cat animation handles are real geometry', () => {
    const windmill = partMesh({...part('windmill'),rotation:90}), rotor = windmill.children.find(o=>o.userData.windmillRotor)!;
    windmill.updateMatrixWorld(true);const normal = new THREE.Vector3(1,0,0).applyQuaternion(rotor.getWorldQuaternion(new THREE.Quaternion()));
    expect(normal.x).toBeCloseTo(0);expect(normal.z).toBeCloseTo(1);expect(windmill.children.some(o=>o.userData.windmillGate)).toBe(true);
    const loop = partMesh(part('loop',{rise:4,width:1.2})), bounds = new THREE.Box3().setFromObject(loop);
    expect(bounds.max.y).toBeGreaterThan(4);expect(bounds.max.y).toBeLessThan(4.2);
    const cat = partMesh(part('cat')), handles = new Set<string>();cat.traverse(o=>{for(const key of ['catBody','catHead','catEyes','catTail'])if(o.userData[key]&&o.children.length)handles.add(key);});
    expect(handles.size).toBe(4);[windmill,loop,cat].forEach(release);
  });

  it('a cup and rail on a ramp render at its support height without lifting the ramp by its own midpoint', () => {
    const hole = starterHole(), ramp = {...part('ramp',{length:4,width:2,rise:2}),rotation:90};
    hole.surfaces = [{x:4,y:4,kind:'fairway',elevation:1}];
    const cup = part('cup'), rail = {...part('rail'),y:5};hole.objects=[ramp,cup,rail];
    const board = buildBoard(hole), placed = (id:string) => board.children.find(o=>o.userData.partId===id)!;
    expect(placed('ramp').position.y).toBe(1);
    expect(placed('cup').position.y).toBeCloseTo(2);
    expect(placed('rail').position.y).toBeCloseTo(2.5);
    release(board);
  });
});
