import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {Resvg,initWasm} from '@resvg/resvg-wasm';
import {bundledWoffToSfnt} from './share-fonts.ts';

export const SHARE_IMAGE_WIDTH=1200,SHARE_IMAGE_HEIGHT=630;
const require=createRequire(import.meta.url);
const xml=(value:string)=>value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
const lines=(value:string,width:number,maximum:number)=>{
 const words=value.replace(/\s+/g,' ').trim().split(' '),out:string[]=[];let line='';
 for(const word of words){for(let start=0;start<word.length;start+=width){const part=word.slice(start,start+width);if(line&&(line+' '+part).length>width){out.push(line);line='';}line+=(line?' ':'')+part;}}
 if(line)out.push(line);return out.slice(0,maximum).map((line,i)=>i===maximum-1&&out.length>maximum?line.slice(0,-1)+'…':line);
};
export type ShareImageCard={title:string;eyebrow:string;description:string;footer:string;previews:string[]};
/** Only caller-generated course SVGs enter this template; no user URLs or remote assets. */
export function shareImageSvg(card:ShareImageCard){
 const title=lines(card.title,22,3),description=lines(card.description,43,3),single=card.previews.length===1;
 const previews=card.previews.slice(0,4).map((source,index)=>{
  const x=single?694:690+(index%2)*218,y=single?154:154+Math.floor(index/2)*205,w=single?414:202,h=single?376:188;
  return source.replace(/<svg\b[^>]*viewBox="([^"]+)"[^>]*>/,`<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="$1" preserveAspectRatio="xMidYMid meet">`);
 }).join('');
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${SHARE_IMAGE_WIDTH}" height="${SHARE_IMAGE_HEIGHT}" viewBox="0 0 1200 630">
 <rect width="1200" height="630" fill="#f4f1e7"/><circle cx="1190" cy="45" r="190" fill="#e6ebdc"/>
 <rect x="64" y="43" width="43" height="43" rx="11" fill="#e3e9da" stroke="#18342f" stroke-width="2"/><path d="M78 75V53l17 5-17 5" fill="#ee765f" stroke="#18342f" stroke-width="2"/>
 <text x="121" y="78" font-family="Manrope" font-weight="700" font-size="34" fill="#18342f">infini<tspan fill="#ee765f">.golf</tspan></text>
 <text x="65" y="147" font-family="DM Sans" font-size="17" letter-spacing="2" fill="#537664">${xml(card.eyebrow.toUpperCase().slice(0,60))}</text>
 ${title.map((line,i)=>`<text x="61" y="${219+i*61}" font-family="Manrope" font-weight="700" font-size="52" fill="#18342f">${xml(line)}</text>`).join('')}
 ${description.map((line,i)=>`<text x="65" y="${248+title.length*61+i*29}" font-family="DM Sans" font-size="23" fill="#52695d">${xml(line)}</text>`).join('')}
 <rect x="665" y="123" width="473" height="439" rx="28" fill="#e6ebdc" stroke="#c5d2be" stroke-width="2"/>
 ${previews||'<path d="M740 421q73-128 224-101l100 82-116 99-153-12z" fill="#79bc70"/><circle cx="876" cy="428" r="12" fill="#fffdf2" stroke="#18342f" stroke-width="3"/><circle cx="994" cy="376" r="18" fill="#18342f"/><path d="M994 372v-101l53 15-53 20" fill="#ee765f" stroke="#18342f" stroke-width="4"/>'}
 <rect x="64" y="522" width="214" height="54" rx="27" fill="#285b49"/><text x="171" y="557" text-anchor="middle" font-family="Manrope" font-weight="700" font-size="20" fill="#ffffff">Play. Make. Share.</text>
 <text x="303" y="556" font-family="DM Sans" font-size="19" fill="#52695d">${xml(card.footer.slice(0,33))}</text>
 </svg>`;
}

function asset(name:string,localPackage:string){const packaged=new URL('./assets/share/'+name,import.meta.url);return existsSync(packaged)?packaged:require.resolve(localPackage);}
let ready:Promise<Uint8Array[]>|undefined;
async function fonts(){
 return ready??=(async()=>{
  const [wasm,heading,body]=await Promise.all([
   readFile(asset('index_bg.wasm','@resvg/resvg-wasm/index_bg.wasm')),
   readFile(asset('manrope-latin-700-normal.woff','@fontsource/manrope/files/manrope-latin-700-normal.woff')),
   readFile(asset('dm-sans-latin-400-normal.woff','@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff'))
  ]);await initWasm(wasm);return [bundledWoffToSfnt(heading),bundledWoffToSfnt(body)];
 })();
}
async function rasterize(svg:string):Promise<Buffer>{
 const renderer=new Resvg(svg,{font:{fontBuffers:await fonts(),defaultFontFamily:'DM Sans',sansSerifFamily:'DM Sans'},fitTo:{mode:'original'}});
 try{const rendered=renderer.render();try{if(rendered.width!==SHARE_IMAGE_WIDTH||rendered.height!==SHARE_IMAGE_HEIGHT)throw Error('Unexpected social image dimensions.');return Buffer.from(rendered.asPng());}finally{rendered.free();}}finally{renderer.free();}
}
type Cached={body:Buffer;etag:string;expires:number};
const failure=(message:string)=>Object.assign(Error(message),{statusCode:503});
/** A bounded per-instance cache. Routes must recheck visibility BEFORE using it. */
export class ShareImageRenderer {
 private cache=new Map<string,Cached>();private inFlight=new Map<string,Promise<Cached>>();private bytes=0;
 constructor(private options:{maxEntries?:number;maxBytes?:number;maxPending?:number;ttlMs?:number;clock?:()=>number;render?:(svg:string)=>Promise<Buffer>}={}){}
 clear(){this.cache.clear();this.bytes=0;}
 get size(){return this.cache.size;}
 get byteLength(){return this.bytes;}
 async png(svg:string):Promise<Cached>{
  if(Buffer.byteLength(svg)>1500000)throw failure('The share preview is too large.');
  const key=createHash('sha256').update(svg).digest('hex'),now=(this.options.clock??Date.now)(),prior=this.cache.get(key);
  if(prior&&prior.expires>now){this.cache.delete(key);this.cache.set(key,prior);return prior;}
  if(prior){this.cache.delete(key);this.bytes-=prior.body.length;}
  const existing=this.inFlight.get(key);if(existing)return existing;
  if(this.inFlight.size>=(this.options.maxPending??4))throw failure('Share previews are busy. Please retry shortly.');
  const pending=(async()=>{
   const body=await(this.options.render??rasterize)(svg);if(body.length>3000000)throw failure('The rendered share preview is too large.');
   const result={body,etag:'"'+createHash('sha256').update(body).digest('hex')+'"',expires:(this.options.clock??Date.now)()+(this.options.ttlMs??300000)};
   const limit=this.options.maxBytes??8*1024*1024,entries=this.options.maxEntries??32;
   if(body.length<=limit){while(this.cache.size>=entries||this.bytes+body.length>limit){const oldest=this.cache.keys().next().value;if(oldest===undefined)break;this.bytes-=this.cache.get(oldest)!.body.length;this.cache.delete(oldest);}if(entries>0){this.cache.set(key,result);this.bytes+=body.length;}}
   return result;
  })();this.inFlight.set(key,pending);try{return await pending;}finally{this.inFlight.delete(key);}
 }
}
