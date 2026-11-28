import {test,expect,type Page,type Request} from '@playwright/test';
import {RANGE_SAVE_KEY} from '../../apps/web/src/range-save';

type LoadDiagnostics={startedAt:number;events:unknown[];requests:Map<Request,{path:string;type:string;startedMs:number;status?:number;finishedMs?:number;failure?:string}>};
const loads=new WeakMap<Page,LoadDiagnostics>();
const safePath=(value:string)=>{try{return new URL(value).pathname;}catch{return '[invalid URL]';}};
const safeError=(value:string)=>value.replace(/https?:\/\/[^\s"'<>]+/g,url=>safePath(url)).slice(0,1000);
async function diagnosticCheckpoint(page:Page,label:string){
 const load=loads.get(page);if(!load)return;
 const state=await page.evaluate(()=>({
  registration:(window as any).__rangeUpdate?.diagnostics(),visibility:document.visibilityState,
  loading:!!document.querySelector('.loading'),heading:document.querySelector('main h1')?.textContent,
  preloads:[...document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"],link[rel="stylesheet"]')].map(link=>({path:new URL(link.href).pathname,rel:link.rel,sheet:!!link.sheet})),
  resources:performance.getEntriesByType('resource').map(entry=>{const resource=entry as PerformanceResourceTiming;return {path:new URL(resource.name,location.href).pathname,type:resource.initiatorType,startMs:resource.startTime,durationMs:resource.duration,responseEndMs:resource.responseEnd,bytes:resource.decodedBodySize};})
 })).catch(error=>({evaluationError:safeError(String(error))}));
 load.events.push({type:'checkpoint',label,atMs:Date.now()-load.startedAt,state});
}

// Controlled registration exercises the real update UI/save lifecycle, not browser SW installation.
test.use({serviceWorkers:'block',trace:'off',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
test.beforeEach(async({page,baseURL})=>{
 test.skip(!/^https:\/\/infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(baseURL||''),'Only the isolated protected preview.');
 const load:LoadDiagnostics={startedAt:Date.now(),events:[],requests:new Map()};loads.set(page,load);
 const event=(type:string,details:object)=>load.events.push({type,atMs:Date.now()-load.startedAt,...details});
 page.on('request',request=>{const record={path:safePath(request.url()),type:request.resourceType(),startedMs:Date.now()-load.startedAt};load.requests.set(request,record);event('request',record);});
 page.on('response',response=>{const record=load.requests.get(response.request());if(record)record.status=response.status();event('response',{path:safePath(response.url()),status:response.status()});});
 page.on('requestfinished',request=>{const record=load.requests.get(request);if(record)record.finishedMs=Date.now()-load.startedAt;event('finished',{path:safePath(request.url()),timing:request.timing()});});
 page.on('requestfailed',request=>{const record=load.requests.get(request),failure=safeError(request.failure()?.errorText||'unknown');if(record){record.finishedMs=Date.now()-load.startedAt;record.failure=failure;}event('failed',{path:safePath(request.url()),failure});});
 page.on('pageerror',error=>event('pageerror',{message:safeError(error.message)}));
 page.on('console',message=>{if(message.type()==='error')event('consoleerror',{message:safeError(message.text())});});
 page.on('framenavigated',frame=>{if(frame===page.mainFrame())event('navigation',{path:safePath(frame.url())});});
 page.on('domcontentloaded',()=>event('domcontentloaded',{path:safePath(page.url())}));
 await page.route('**/api/**',route=>{
  const path=new URL(route.request().url()).pathname;
  const body=path==='/api/session'?{id:'range-update-test',name:'Update test',isGuest:true,role:'player',xp:0,coins:0,level:1,entitlements:[],cosmetics:[],equipped:{},editions:[],firstClears:[]}:path==='/api/saved-courses'?{viewerId:'range-update-test',items:[],limit:100}:['/api/discover','/api/courses'].includes(path)?[]:undefined;
  return route.fulfill({status:body===undefined?503:200,contentType:'application/json',body:JSON.stringify(body??{error:'Read-only update test'})});
 });
 await page.addInitScript(()=>{
  const realNow=Date.now;let offset=0,available=false,checks=0,registrations=0;const events:unknown[]=[];
  Date.now=()=>realNow()+offset;
  class MockWorker extends EventTarget{
   state='installing';
   postMessage(message:string){
    if(message!=='ACTIVATE_UPDATE')throw Error('Unexpected update message');
    sessionStorage.setItem('range-update-activations',String(Number(sessionStorage.getItem('range-update-activations')||0)+1));
    this.state='activated';registration.waiting=null;registration.active=this;container.controller=this;
    this.dispatchEvent(new Event('statechange'));container.dispatchEvent(new Event('controllerchange'));
   }
  }
  const active=new MockWorker();active.state='activated';
  const registration=Object.assign(new EventTarget(),{installing:null as MockWorker|null,waiting:null as MockWorker|null,active,update:async()=>{checks++;events.push({type:'update',now:Date.now(),available});if(available&&!registration.waiting)install();return registration;}});
  const container=Object.assign(new EventTarget(),{controller:active,register:async()=>{registrations++;events.push({type:'register',now:Date.now()});return registration;}});
  const install=()=>{events.push({type:'install',now:Date.now()});const worker=new MockWorker();registration.installing=worker;registration.dispatchEvent(new Event('updatefound'));registration.installing=null;registration.waiting=worker;worker.state='installed';worker.dispatchEvent(new Event('statechange'));};
  Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:container});
  (window as any).__rangeUpdate={offerOnCheck:()=>{available=true;offset+=61_000;events.push({type:'offer',now:Date.now()});},install,snapshot:()=>({checks,registrations,activations:Number(sessionStorage.getItem('range-update-activations')||0)}),diagnostics:()=>({events,now:Date.now(),offset,available,checks,registrations,waiting:registration.waiting?.state,controller:container.controller?.state,visibility:document.visibilityState,path:location.pathname})};
 });
});
test.afterEach(async({page},info)=>{
 const load=loads.get(page);if(!load)return;
 await diagnosticCheckpoint(page,'test end');
 await info.attach('controlled-update-load-diagnostics',{body:JSON.stringify({scope:'Synthetic registration; real preview lazy assets and UI. Paths only, no request headers or query strings.',status:info.status,elapsedMs:Date.now()-load.startedAt,pending:[...load.requests.values()].filter(request=>request.finishedMs===undefined),requests:[...load.requests.values()],events:load.events},null,2),contentType:'application/json'});
});
const ready=async(page:Page,label:string)=>test.step(label,async()=>{await diagnosticCheckpoint(page,label+' start');try{await expect(page.getByRole('heading',{name:'Meadow Range Driver practice',exact:true})).toBeVisible();await expect(page.getByTestId('range-field')).toBeVisible();}finally{await diagnosticCheckpoint(page,label+' end');}});
const snapshot=(page:Page)=>page.evaluate(()=>(window as any).__rangeUpdate.snapshot());
const basket=(page:Page)=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),RANGE_SAVE_KEY);
async function explicitReload(page:Page){await diagnosticCheckpoint(page,'before explicit reload');const loaded=page.waitForEvent('domcontentloaded');await page.getByRole('button',{name:'Save & reload',exact:true}).click();await loaded;await diagnosticCheckpoint(page,'after explicit reload');}

test('controlled registration discovers an update on range entry and waits for an explicit idle reload',async({page},info)=>{
 try{
 await page.goto('/');await expect(page.getByRole('button',{name:'Play driving range',exact:true})).toBeVisible();
 await expect.poll(async()=>(await snapshot(page)).registrations).toBe(1);
 await page.evaluate(()=>(window as any).__rangeUpdate.offerOnCheck());
 await page.getByRole('button',{name:'Play driving range',exact:true}).click();await ready(page,'initial homepage to range');
 await expect(page.getByRole('button',{name:'Save & reload',exact:true})).toBeVisible();
 expect(await snapshot(page)).toEqual({checks:1,registrations:1,activations:0});
 await page.evaluate(()=>{document.dispatchEvent(new Event('visibilitychange'));document.dispatchEvent(new Event('visibilitychange'));});
 expect((await snapshot(page)).checks).toBe(1);
 const saved=await basket(page);await explicitReload(page);await ready(page,'range after explicit reload');
 expect((await snapshot(page)).activations).toBe(1);expect(await basket(page)).toEqual(saved);
 await info.attach('controlled-update-scope',{body:'Real app/UI/save flow with synthetic ServiceWorker events; not an installed-old-worker reproduction.',contentType:'text/plain'});
 }finally{await info.attach('controlled-registration-events',{body:JSON.stringify(await page.evaluate(()=>(window as any).__rangeUpdate.diagnostics()),null,2),contentType:'application/json'});}
});

test('controlled update stays hidden during aiming and a paused shot, then preserves the pending basket through a safe homepage reload',async({page})=>{
 await page.goto('/range');await ready(page,'initial direct range');
 await page.getByRole('button',{name:'Aim controls',exact:true}).click();await page.evaluate(()=>(window as any).__rangeUpdate.install());
 await expect(page.getByRole('button',{name:'Save & reload',exact:true})).toHaveCount(0);
 await page.getByRole('spinbutton',{name:'Power (%)',exact:true}).fill('80');await page.getByRole('button',{name:'Swing driver',exact:true}).click();
 await expect(page.getByTestId('range-field')).toHaveAttribute('data-flight','flying');await expect(page.getByRole('button',{name:'Save & reload',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Pause',exact:true}).click();await expect(page.getByRole('button',{name:'Resume range',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Save & reload',exact:true})).toHaveCount(0);expect((await snapshot(page)).activations).toBe(0);
 const saved=await basket(page);expect(saved.round.pending).toBeTruthy();
 await page.getByRole('button',{name:'Back to play',exact:true}).click();await expect(page.getByRole('button',{name:'Save & reload',exact:true})).toBeVisible();
 await explicitReload(page);await page.getByRole('button',{name:'Play driving range',exact:true}).click();await ready(page,'paused basket after homepage reload');
 await expect(page.getByRole('button',{name:'Resume range',exact:true})).toBeVisible();expect(await basket(page)).toEqual(saved);expect((await snapshot(page)).activations).toBe(1);
});

test('controlled update is not offered as safe when the range save write fails',async({page})=>{
 await page.addInitScript(key=>{const write=Storage.prototype.setItem;Storage.prototype.setItem=function(name,value){if(name===key)throw new DOMException('Full storage','QuotaExceededError');return write.call(this,name,value);};},RANGE_SAVE_KEY);
 await page.goto('/range');await ready(page,'initial direct range with storage denied');await expect(page.getByText(/Saving is unavailable/)).toBeVisible();
 await page.evaluate(()=>(window as any).__rangeUpdate.install());await expect(page.getByRole('button',{name:'Save & reload',exact:true})).toHaveCount(0);expect((await snapshot(page)).activations).toBe(0);
});
