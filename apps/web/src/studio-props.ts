import * as THREE from 'three';
import {type SceneryAssetId} from '@infini-golf/shared';
import data from './assets/cozy-garden.json' with {type:'json'};

const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.84});
const templates=new Map<SceneryAssetId,THREE.BufferGeometry>();
export const isStudioMaterial=(value:THREE.Material)=>value===material;

/** Original Blender-authored art. One material/draw call per prop, zero textures. */
export function studioProp(id:SceneryAssetId):THREE.Group {
  let geometry=templates.get(id);
  if(!geometry){
    const model=data[id];geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(model.positions.map(v=>v/1000),3));
    geometry.setAttribute('normal',new THREE.Int8BufferAttribute(model.normals,3,true));
    geometry.setAttribute('color',new THREE.Uint8BufferAttribute(model.colors,3,true));
    geometry.setIndex(model.indices);geometry.computeBoundingBox();geometry.computeBoundingSphere();templates.set(id,geometry);
  }
  const root=new THREE.Group();root.name='cozy-'+id;root.userData.studioProp=id;
  const mesh=new THREE.Mesh(geometry.clone(),material);mesh.castShadow=true;mesh.receiveShadow=true;root.add(mesh);
  return root;
}
