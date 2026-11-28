import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {it,expect} from 'vitest';
import * as THREE from 'three';
import {SCENERY_ASSETS} from '@infini-golf/shared';
import {studioProp,isStudioMaterial} from '../apps/web/src/studio-props';

it('ships all twelve original props within their declared placement bounds and a finite texture-free budget',()=>{
  let triangles=0;const materials=new Set<THREE.Material>();
  for(const asset of SCENERY_ASSETS){
    const prop=studioProp(asset.id),bounds=new THREE.Box3().setFromObject(prop),size=bounds.getSize(new THREE.Vector3());
    expect(bounds.min.y,asset.id).toBeCloseTo(0,4);
    expect(size.x,asset.id).toBeLessThanOrEqual(asset.width);expect(size.z,asset.id).toBeLessThanOrEqual(asset.depth);expect(size.y,asset.id).toBeLessThanOrEqual(asset.height);
    expect(Math.abs(bounds.min.x+bounds.max.x),asset.id).toBeLessThan(.0001);expect(Math.abs(bounds.min.z+bounds.max.z),asset.id).toBeLessThan(.0001);
    expect(prop.children.length).toBe(1);
    const mesh=prop.children[0] as THREE.Mesh,geometry=mesh.geometry;
    for(const attribute of Object.values(geometry.attributes))expect(Array.from(attribute.array).every(Number.isFinite),asset.id).toBe(true);
    expect(Array.from(geometry.index!.array).every(i=>i>=0&&i<geometry.attributes.position.count),asset.id).toBe(true);
    triangles+=geometry.index!.count/3;materials.add(mesh.material as THREE.Material);
    expect(isStudioMaterial(mesh.material as THREE.Material)).toBe(true);expect((mesh.material as THREE.MeshStandardMaterial).map).toBeNull();geometry.dispose();
  }
  expect(SCENERY_ASSETS.length).toBe(12);expect(materials.size).toBe(1);expect(triangles).toBeLessThan(25000);
  const bytes=readFileSync('apps/web/src/assets/cozy-garden.json');expect(bytes.length).toBeLessThan(2500000);expect(gzipSync(bytes).length).toBeLessThan(220000);
});

it('isolates scene geometry while retaining cached templates and one shared material',()=>{
  const first=studioProp('tea-cottage'),second=studioProp('tea-cottage'),a=first.children[0] as THREE.Mesh,b=second.children[0] as THREE.Mesh;
  expect(a.geometry).not.toBe(b.geometry);expect(a.material).toBe(b.material);
  const original=b.geometry.getAttribute('position').getX(0);a.geometry.translate(99,0,0);a.geometry.dispose();
  expect(b.geometry.getAttribute('position').getX(0)).toBe(original);expect((studioProp('tea-cottage').children[0] as THREE.Mesh).geometry.getAttribute('position').getX(0)).toBe(original);
  b.geometry.dispose();
});
