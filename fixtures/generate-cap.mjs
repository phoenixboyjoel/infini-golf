import {writeFileSync} from 'node:fs';
// Reproducible original cap: a twelve-sided closed cylinder, no downloaded art.
const vertices=[],indices=[],n=12;
for(const y of [0,.28])for(let i=0;i<n;i++){const a=i*2*Math.PI/n;vertices.push(Math.cos(a)*.42,y,Math.sin(a)*.42);}
vertices.push(0,0,0,0,.28,0);
for(let i=0;i<n;i++){const j=(i+1)%n;indices.push(i,j,n+i,j,n+j,n+i,24,j,i,25,n+i,n+j);}
const pos=Buffer.alloc(vertices.length*4);vertices.forEach((v,i)=>pos.writeFloatLE(v,i*4));const ind=Buffer.alloc(indices.length*2);indices.forEach((v,i)=>ind.writeUInt16LE(v,i*2));const bin=Buffer.concat([pos,ind]);
const doc={asset:{version:'2.0',generator:'infini.golf original fixture generator'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0},indices:1,material:0}]}],materials:[{pbrMetallicRoughness:{baseColorFactor:[.933,.463,.373,1],metallicFactor:.2,roughnessFactor:.55}}],buffers:[{byteLength:bin.length}],bufferViews:[{buffer:0,byteOffset:0,byteLength:pos.length},{buffer:0,byteOffset:pos.length,byteLength:ind.length}],accessors:[{bufferView:0,componentType:5126,count:vertices.length/3,type:'VEC3',min:[-.42,0,-.42],max:[.42,.28,.42]},{bufferView:1,componentType:5123,count:indices.length,type:'SCALAR'}]};
const json=Buffer.from(JSON.stringify(doc)),jsonPadded=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]),binPadded=Buffer.concat([bin,Buffer.alloc((4-bin.length%4)%4)]),header=Buffer.alloc(12),jh=Buffer.alloc(8),bh=Buffer.alloc(8);header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(12+8+jsonPadded.length+8+binPadded.length,8);jh.writeUInt32LE(jsonPadded.length);jh.writeUInt32LE(0x4e4f534a,4);bh.writeUInt32LE(binPadded.length);bh.writeUInt32LE(0x004e4942,4);writeFileSync(new URL('./original-cap.glb',import.meta.url),Buffer.concat([header,jh,jsonPadded,bh,binPadded]));
console.log(`Generated original cap: ${indices.length/3} triangles.`);
