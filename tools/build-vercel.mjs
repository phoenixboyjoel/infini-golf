import {build} from 'esbuild';
import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const output=resolve('.vercel/output'),func=resolve(output,'functions/game.func');
await mkdir(func,{recursive:true});
await cp(resolve('dist/web'),resolve(output,'static'),{recursive:true});
await cp(resolve('dist/portal'),resolve(output,'static/portal'),{recursive:true});
await mkdir(resolve(func,'assets/share'),{recursive:true});
for(const [source,name]of [
 ['node_modules/@resvg/resvg-wasm/index_bg.wasm','index_bg.wasm'],
 ['node_modules/@fontsource/manrope/files/manrope-latin-700-normal.woff','manrope-latin-700-normal.woff'],
 ['node_modules/@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff','dm-sans-latin-400-normal.woff']
])await cp(resolve(source),resolve(func,'assets/share',name));
await mkdir(resolve(func,'dist/web'),{recursive:true});
await cp(resolve('dist/web/index.html'),resolve(func,'dist/web/index.html'));
const settings={bundle:true,platform:'node',target:'node24',format:'esm',external:['pg-native'],banner:{js:"import {createRequire as __createRequire} from 'node:module'; const require = __createRequire(import.meta.url);"},logLevel:'info'};
await build({...settings,entryPoints:['apps/server/src/vercel.ts'],outfile:resolve(func,'handler.mjs')});
await build({...settings,entryPoints:['apps/server/src/verification-worker.mjs'],outfile:resolve(func,'verification-worker.mjs')});
await writeFile(resolve(func,'package.json'),JSON.stringify({type:'module'}));
await writeFile(resolve(func,'.vc-config.json'),JSON.stringify({runtime:'nodejs24.x',handler:'handler.mjs',launcherType:'Nodejs',shouldAddHelpers:false,maxDuration:60,supportsResponseStreaming:true}));
await writeFile(resolve(output,'config.json'),JSON.stringify({version:3,routes:[
 {src:'/assets/(.*)',headers:{'cache-control':'public,max-age=31536000,immutable'},continue:true},
 {src:'/sw.js',headers:{'cache-control':'no-cache'},continue:true},
 {src:'/portal',headers:{location:'/portal/'},status:308},
 {src:'/portal/',dest:'/portal/index.html'},
 {handle:'filesystem'},
 {src:'/(.*)',dest:'/game'}
]}));
const forbidden=['DATABASE_URL=','postgresql://infinigolf_owner:'];
for(const file of ['handler.mjs','verification-worker.mjs']){const source=await readFile(resolve(func,file),'utf8');if(forbidden.some(key=>source.includes(key)))throw Error('Unexpected credential material in function bundle');}
console.log('Vercel output ready: static game, API, metadata pages, and replay worker.');
