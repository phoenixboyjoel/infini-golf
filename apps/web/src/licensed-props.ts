import * as THREE from 'three';
import data from './assets/kenney-props.json' with {type:'json'};

export type LicensedProp = keyof typeof data;
const material = new THREE.MeshStandardMaterial({vertexColors:true, roughness:.86});
const cached = new Map<string, THREE.BufferGeometry>();
export const isLicensedMaterial = (value:THREE.Material) => value === material;

/** Selected Kenney CC0 meshes, baked locally. Each scene owns its geometry. */
export function licensedProp(name:LicensedProp, height=1) {
  const root=new THREE.Group();root.name='kenney-'+name;root.userData.licensedProp=name;root.scale.setScalar(height);
  data[name].pieces.forEach((piece,i)=>{
    const key=name+':'+i;let geometry=cached.get(key);
    if(!geometry){geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(piece.positions,3));geometry.setAttribute('normal',new THREE.Float32BufferAttribute(piece.normals,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(piece.colors,3));geometry.setIndex(piece.indices);geometry.computeBoundingBox();geometry.computeBoundingSphere();cached.set(key,geometry);}
    const mesh=new THREE.Mesh(geometry.clone(),material);mesh.name=piece.name;mesh.castShadow=true;mesh.receiveShadow=true;
    if(name==='structure-windmill'&&piece.name==='blades'){
      const pivot=geometry.boundingBox!.getCenter(new THREE.Vector3());mesh.geometry.translate(-pivot.x,-pivot.y,-pivot.z);mesh.position.copy(pivot);mesh.userData.windmill=true;
    }
    root.add(mesh);
  });
  return root;
}
