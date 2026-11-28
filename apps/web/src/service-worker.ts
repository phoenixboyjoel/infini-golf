/// <reference lib="webworker" />
import {navigationResponse} from './navigation-response';
declare const self:ServiceWorkerGlobalScope;
declare const __BUILD_ID__:string;
const CACHE='infini-golf-cg1-'+__BUILD_ID__;
self.addEventListener('install',event=>{event.waitUntil((async()=>{const cache=await caches.open(CACHE);const response=await fetch('/');const html=await response.clone().text();await cache.put('/',response);const assets=[...html.matchAll(/(?:src|href)="(\/assets\/[^\"]+)"/g)].map(m=>m[1]);await cache.addAll(['/manifest.webmanifest','/icon.svg',...assets]);})());});
self.addEventListener('activate',event=>{event.waitUntil((async()=>{for(const key of await caches.keys())if((key.startsWith('infini-golf-')||key.startsWith('create-golf-'))&&key!==CACHE)await caches.delete(key);await self.clients.claim();})());});
self.addEventListener('message',event=>{if(event.data==='ACTIVATE_UPDATE')void self.skipWaiting();});
self.addEventListener('fetch',event=>{const request=event.request,url=new URL(request.url);if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname==='/portal'||url.pathname.startsWith('/portal/'))return;if(url.pathname.startsWith('/api/')&&!/^\/api\/(holes\/[^/]+|thumbnails\/)/.test(url.pathname))return;event.respondWith((async()=>{const cache=await caches.open(CACHE);if(request.mode==='navigate')return navigationResponse(request,cache);if(url.pathname.startsWith('/assets/')){const asset=await cache.match(request);if(asset)return asset;}try{const response=await fetch(request);if(response.ok&&(url.pathname.startsWith('/assets/')||url.pathname.startsWith('/api/holes/')||url.pathname.startsWith('/api/thumbnails/')))await cache.put(request,response.clone());return response;}catch{const saved=await cache.match(request);if(saved)return saved;return new Response(JSON.stringify({error:'Offline. Download this hole while connected.'}),{status:503,headers:{'Content-Type':'application/json'}});}})());});
export {};
