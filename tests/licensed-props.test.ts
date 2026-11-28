import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {expect,it} from 'vitest';
import * as THREE from 'three';
import data from '../apps/web/src/assets/kenney-props.json';
import {licensedProp,type LicensedProp} from '../apps/web/src/licensed-props';
import {isSharedMaterial} from '../apps/web/src/geometry';
import {disposeRangeWorld} from '../apps/web/src/range-scene-world';

it('keeps imported scenery finite, normalized and within the texture-free payload budget',()=>{
 let triangles=0;const materials=new Set<THREE.Material>();
 for(const name of Object.keys(data) as LicensedProp[]){
  const prop=licensedProp(name,2),bounds=new THREE.Box3().setFromObject(prop);
  expect(bounds.min.y,name).toBeCloseTo(0,4);expect(bounds.max.y,name).toBeCloseTo(2,4);
  prop.traverse(child=>{if(!(child instanceof THREE.Mesh))return;
   const geometry=child.geometry as THREE.BufferGeometry;triangles+=geometry.index!.count/3;
   for(const attribute of Object.values(geometry.attributes))expect(Array.from(attribute.array).every(Number.isFinite),name).toBe(true);
   const material=child.material as THREE.MeshStandardMaterial;materials.add(material);expect(material.vertexColors).toBe(true);expect(material.map).toBeNull();
  });disposeRangeWorld(new THREE.Scene().add(prop));
 }
 expect(triangles).toBeLessThanOrEqual(2000);expect(materials.size).toBe(1);
 const bytes=readFileSync('apps/web/src/assets/kenney-props.json');expect(bytes.length).toBeLessThan(225000);expect(gzipSync(bytes).length).toBeLessThan(23000);
});

it('disposing one scene does not dispose another scene geometry or the shared scenery material',()=>{
 const first=licensedProp('tree_oak'),second=licensedProp('tree_oak');
 const a=first.children[0] as THREE.Mesh,b=second.children[0] as THREE.Mesh;let disposed=0,other=0,materialDisposals=0;
 expect(a.geometry).not.toBe(b.geometry);expect(a.material).toBe(b.material);expect(isSharedMaterial(a.material as THREE.Material)).toBe(true);
 a.geometry.addEventListener('dispose',()=>disposed++);b.geometry.addEventListener('dispose',()=>other++);
 const listener=()=>materialDisposals++;(a.material as THREE.Material).addEventListener('dispose',listener);
 try{disposeRangeWorld(new THREE.Scene().add(first));expect(disposed).toBe(1);expect(other).toBe(0);expect(materialDisposals).toBe(0);expect(b.geometry.attributes.position.count).toBeGreaterThan(0);}
 finally{(a.material as THREE.Material).removeEventListener('dispose',listener);disposeRangeWorld(new THREE.Scene().add(second));}
});
