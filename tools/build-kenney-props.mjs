import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {inflateSync, gzipSync} from 'node:zlib';
import {OBJLoader} from 'three/addons/loaders/OBJLoader.js';
import {Box3, Vector3, Color, SRGBColorSpace} from 'three';

// Bake only the selected CC0 meshes into a small, texture-free browser payload.
// Source OBJ/MTL files and original licenses stay beside the reproducible importer.
const selection = JSON.parse(readFileSync('assets/sources/kenney-models.json', 'utf8'));
const palette = {leafsGreen:'#70976a',leafsDark:'#466f57',woodBark:'#a87a51',woodBarkDark:'#806347',grass:'#719666',colorRed:'#d97e67',colorYellow:'#e9bf68',colorPurple:'#aaa0c6',dirt:'#9a9d89',_defaultMat:'#eee3c9'};
function png(path) {
  const file=readFileSync(path), chunks=[]; let width=0,height=0,channels=0,palette;
  for(let pos=8;pos<file.length;){const n=file.readUInt32BE(pos),type=file.toString('ascii',pos+4,pos+8),body=file.subarray(pos+8,pos+8+n);pos+=12+n;
    if(type==='IHDR'){width=body.readUInt32BE(0);height=body.readUInt32BE(4);channels=body[9]===6?4:body[9]===2?3:body[9]===3?1:0;if(body[8]!==8||!channels||body[12]!==0)throw Error('Unsupported atlas format');}
    if(type==='PLTE')palette=body;
    if(type==='IDAT')chunks.push(body);
  }
  const data=inflateSync(Buffer.concat(chunks)),stride=width*channels,pixels=Buffer.alloc(stride*height);let pos=0;
  const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
  for(let y=0;y<height;y++){const filter=data[pos++];if(filter>4)throw Error('Unknown PNG filter');for(let x=0;x<stride;x++){const at=y*stride+x,a=x>=channels?pixels[at-channels]:0,b=y?pixels[at-stride]:0,c=y&&x>=channels?pixels[at-stride-channels]:0;pixels[at]=(data[pos++]+(filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):filter===4?paeth(a,b,c):0))&255;}}
  return (u,v)=>{const x=Math.min(width-1,Math.max(0,Math.floor(u*width))),y=Math.min(height-1,Math.max(0,Math.floor((1-v)*height))),at=(y*width+x)*channels;const rgb=channels===1?palette.subarray(pixels[at]*3,pixels[at]*3+3):pixels.subarray(at,at+3);return Array.from(rgb).map(v=>v/255);};
}
const round=n=>Math.round(n*100000)/100000, models={},manifest=[];
for(const [pack,names] of Object.entries(selection))for(const name of names){
  const root='assets/sources/kenney-'+pack,source=readFileSync(root+'/'+name+'.obj','utf8'),mtl=readFileSync(root+'/'+name+'.mtl','utf8'),diffuse={};let current='';
  for(const line of mtl.split(/\r?\n/)){if(line.startsWith('newmtl '))current=line.slice(7).trim();if(line.startsWith('Kd '))diffuse[current]=line.slice(3).trim().split(/\s+/).map(Number);}
  const sample=pack==='minigolf'?png(root+'/Textures/colormap.png'):null,object=new OBJLoader().parse(source),bounds=new Box3().setFromObject(object),center=bounds.getCenter(new Vector3()),height=bounds.max.y-bounds.min.y;
  const pieces=[];let triangles=0;
  for(const child of object.children){if(!child.geometry)continue;const geo=child.geometry,positions=[],normals=[],colors=[],indices=[],vertices=new Map(),materials=[child.material].flat(),uv=geo.attributes.uv,p=geo.attributes.position,n=geo.attributes.normal;
    for(let i=0;i<p.count;i++){
      const group=geo.groups.find(g=>i>=g.start&&i<g.start+g.count),material=materials[group?.materialIndex??0],mapped=palette[material.name];
      const color=mapped?new Color(mapped):new Color().setRGB(...(sample?sample(uv.getX(i),uv.getY(i)):diffuse[material.name]??[.8,.8,.8]),SRGBColorSpace);
      // Warm the stock atlas a little to sit with our sage greens and cream trim.
      if(sample){color.lerp(new Color('#f0dfbf'),.12);}
      const vertex=[(p.getX(i)-center.x)/height,(p.getY(i)-bounds.min.y)/height,(p.getZ(i)-center.z)/height,n.getX(i),n.getY(i),n.getZ(i),color.r,color.g,color.b].map(round),key=vertex.join(',');
      let index=vertices.get(key);if(index===undefined){index=positions.length/3;vertices.set(key,index);positions.push(...vertex.slice(0,3));normals.push(...vertex.slice(3,6));colors.push(...vertex.slice(6));}indices.push(index);
    }
    triangles+=indices.length/3;pieces.push({name:child.name,positions,normals,colors,indices});
  }
  models[name]={pieces};manifest.push({pack,name,triangles,materials:1,sourceSha256:createHash('sha256').update(source).digest('hex'),originalBounds:{min:bounds.min.toArray(),max:bounds.max.toArray()},license:'CC0-1.0'});
}
mkdirSync('apps/web/src/assets',{recursive:true});const payload=JSON.stringify(models);writeFileSync('apps/web/src/assets/kenney-props.json',payload+'\n');
const report={sources:{nature:'https://kenney.nl/assets/nature-kit',minigolf:'https://kenney.nl/assets/minigolf-kit'},models:manifest,totalTriangles:manifest.reduce((n,m)=>n+m.triangles,0),jsonBytes:Buffer.byteLength(payload),gzipBytes:gzipSync(payload).length,runtimeTextureRequests:0};
writeFileSync('assets/sources/kenney-manifest.json',JSON.stringify(report,null,2)+'\n');console.log(report);
