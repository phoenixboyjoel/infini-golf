import {expect,test,type Page} from '@playwright/test';

const runEvents=new WeakMap<Page,{started:number;events:unknown[]}>();
async function probePhase(page:Page,label:string){
 const run=runEvents.get(page);run?.events.push({type:'phase',label,atMs:Date.now()-run.started});
 await page.evaluate(value=>(window as any).__rangeFlightProbe?.mark(value),label);
}
test.use({serviceWorkers:'block',trace:'off',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
test.beforeEach(async({page,baseURL})=>{
 test.skip(!/^https:\/\/infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(baseURL||''),'Isolated preview only.');
 const run={started:Date.now(),events:[] as unknown[]};runEvents.set(page,run);
 const clean=(value:string)=>value.replace(/https?:\/\/[^\s"'<>]+/g,url=>{try{return new URL(url).pathname;}catch{return '[URL]';}}).slice(0,1000);
 page.on('pageerror',error=>run.events.push({type:'pageerror',atMs:Date.now()-run.started,message:clean(error.message)}));
 page.on('requestfailed',request=>run.events.push({type:'requestfailed',atMs:Date.now()-run.started,path:new URL(request.url()).pathname,message:clean(request.failure()?.errorText||'unknown')}));
 await page.context().clearCookies({name:'cg_session'});
 await page.addInitScript(()=>{if(!sessionStorage.getItem('range-flight-started')){localStorage.removeItem('infini-golf-meadow-range-v2');sessionStorage.setItem('range-flight-started','1');}});
 await page.addInitScript(()=>{
  let phase='navigation',frames=0,lastFrame=0,maxGap=0,lastSample=0;const samples:unknown[]=[],events:unknown[]=[];
  const append=(list:unknown[],value:unknown)=>{if(list.length===1800)list.shift();list.push(value);};
  const state=()=>{
   const field=document.querySelector<HTMLElement>('[data-testid="range-field"]'),button=document.querySelector<HTMLButtonElement>('.range-view-toggle');
   const rect=button?.getBoundingClientRect(),style=button?getComputedStyle(button):null;
   const hit=rect?document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2):null;
   return {phase,now:performance.now(),frames,lastFrame,maxGap,visibility:document.visibilityState,focused:document.hasFocus(),scroll:{x:scrollX,y:scrollY},viewport:{width:innerWidth,height:innerHeight,visualWidth:visualViewport?.width,visualHeight:visualViewport?.height,offsetTop:visualViewport?.offsetTop,scale:visualViewport?.scale},field:field?{flight:field.dataset.flight,cameraMode:field.dataset.cameraMode,cameraPhase:field.dataset.cameraPhase,cameraX:field.dataset.cameraX,cameraY:field.dataset.cameraY,cameraZ:field.dataset.cameraZ}:null,button:button?{name:button.getAttribute('aria-label'),disabled:button.disabled,connected:button.isConnected,rect:rect?{x:rect.x,y:rect.y,width:rect.width,height:rect.height}:null,display:style?.display,visibility:style?.visibility,opacity:style?.opacity,transform:style?.transform,animation:style?.animationName,receivesCenterHit:!!hit&&button.contains(hit),centerHit:hit?{tag:hit.tagName,className:hit.getAttribute('class')}:null}:null};
  };
  const sample=(now:number)=>{frames++;if(lastFrame)maxGap=Math.max(maxGap,now-lastFrame);lastFrame=now;if(phase.includes('click')||now-lastSample>=100){append(samples,state());lastSample=now;}requestAnimationFrame(sample);};requestAnimationFrame(sample);
  for(const type of ['visibilitychange','focus','blur','resize','scroll','pointerdown','pointerup','click'])addEventListener(type,event=>{const target=event.target instanceof Element?event.target.closest('button'):null;append(events,{type,now:performance.now(),phase,button:target?.getAttribute('aria-label')||target?.textContent?.trim().slice(0,60),visibility:document.visibilityState});},true);
  (window as any).__rangeFlightProbe={mark:(value:string)=>{phase=value;append(events,{type:'phase',now:performance.now(),phase});append(samples,state());},snapshot:()=>({state:state(),samples,events})};
 });
});
test.afterEach(async({page},info)=>{
 const run=runEvents.get(page);if(!run)return;
 const browser=await page.evaluate(()=>(window as any).__rangeFlightProbe?.snapshot()).catch(()=>({unavailable:true}));
 await info.attach('range-flight-interaction-diagnostics',{body:JSON.stringify({status:info.status,elapsedMs:Date.now()-run.started,events:run.events,browser},null,2),contentType:'application/json'});
});
const field=(page:Page)=>page.getByTestId('range-field');
async function ready(page:Page){await page.goto('/range');await expect(field(page)).toHaveAttribute('data-camera-mode','behind-ball');await expect(field(page)).toHaveAttribute('data-camera-phase','tee');}
async function camera(page:Page){return field(page).evaluate(element=>{const d=(element as HTMLElement).dataset;return{x:Number(d.cameraX),y:Number(d.cameraY),z:Number(d.cameraZ),phase:d.cameraPhase};});}
async function launch(page:Page,power=83.2){const controls=page.getByRole('button',{name:'Aim controls',exact:true});if(await controls.getAttribute('aria-expanded')!=='true')await controls.click();await page.getByRole('spinbutton',{name:'Direction (degrees)',exact:true}).fill('-4');await page.getByRole('spinbutton',{name:'Power (%)',exact:true}).fill(String(power));await page.getByRole('button',{name:'Swing driver',exact:true}).click();}

for(const width of [1366,360])test(`${width}px driver view follows a real drive, pauses, and returns to the tee`,async({page},info)=>{
 await page.setViewportSize({width,height:width===360?800:768});await ready(page);
 await probePhase(page,'ready');
 const initial=await camera(page);expect(initial.z).toBeGreaterThan(0);expect(initial.y).toBeLessThan(12);
 const samples:{phase:string|undefined;z:number;ballX:number;ballY:number;width:number;height:number}[]=[];
 await page.evaluate(()=>{
  (window as any).__rangeFlightSamples=[];
  const scene=document.querySelector('[data-testid="range-field"]') as HTMLElement;
  const sample=()=>{if(!scene.isConnected)return;const d=scene.dataset;if(d.flight==='flying')(window as any).__rangeFlightSamples.push({phase:d.cameraPhase,z:Number(d.cameraZ),ballX:Number(d.ballX),ballY:Number(d.ballY),width:scene.clientWidth,height:scene.clientHeight});requestAnimationFrame(sample);};requestAnimationFrame(sample);
 });
 await probePhase(page,'launch');await launch(page);await expect(field(page)).toHaveAttribute('data-camera-phase','following');
 await expect.poll(async()=>(await camera(page)).z).toBeLessThan(initial.z-2);
 await probePhase(page,'pause click');await page.getByRole('button',{name:'Pause',exact:true}).click();await probePhase(page,'paused');const paused=await camera(page);await expect(page.getByRole('button',{name:'Resume range',exact:true})).toBeVisible();
 await page.evaluate(()=>new Promise<void>(resolve=>{let remaining=8;const tick=()=>--remaining?requestAnimationFrame(tick):resolve();requestAnimationFrame(tick);}));
 expect(await camera(page)).toEqual(paused);await info.attach(`range-flight-${width}`,{body:await page.screenshot(),contentType:'image/png'});
 await probePhase(page,'resume click');await page.getByRole('button',{name:'Resume range',exact:true}).click();await probePhase(page,'resumed flight');
 await expect(page.getByTestId('range-balls')).toHaveText('9 / 10');await expect(field(page)).toHaveAttribute('data-flight','ready');
 await expect(field(page)).toHaveAttribute('data-camera-phase','tee');const returned=await camera(page);expect(returned.x).toBeCloseTo(initial.x,1);expect(returned.z).toBeCloseTo(initial.z,1);
 samples.push(...await page.evaluate(()=>(window as any).__rangeFlightSamples));expect(samples.length).toBeGreaterThan(5);
 expect(Math.min(...samples.map(s=>s.z))).toBeLessThan(initial.z-8);
 const outside=samples.filter(s=>s.ballX<0||s.ballX>s.width||s.ballY<0||s.ballY>s.height);expect(outside,'The live ball stays on screen throughout the sampled flight.').toEqual([]);
 await info.attach('range-flight-camera-samples',{body:JSON.stringify({initial,returned,samples},null,2),contentType:'application/json'});
 await probePhase(page,'overview click');await page.getByRole('button',{name:'Overview',exact:true}).click();await probePhase(page,'overview clicked');await expect(field(page)).toHaveAttribute('data-camera-mode','overview');await expect(field(page)).toHaveAttribute('data-camera-phase','overview');
 await probePhase(page,'behind ball click');await page.getByRole('button',{name:'Behind ball',exact:true}).click();await probePhase(page,'behind ball clicked');await expect(field(page)).toHaveAttribute('data-camera-mode','behind-ball');await expect(field(page)).toHaveAttribute('data-camera-phase','tee');
 await info.attach(`range-tee-${width}`,{body:await page.screenshot(),contentType:'image/png'});
});

test('reduced motion keeps a stationary camera and an ordinary scoring result',async({page})=>{
 await ready(page);await page.getByRole('checkbox',{name:'Reduced motion',exact:true}).check();const initial=await camera(page);
 await launch(page,83.2);await expect(page.getByTestId('range-score')).toHaveText('300');await expect(field(page)).toHaveAttribute('data-flight','ready');
 expect(await camera(page)).toEqual(initial);await expect(page.getByTestId('range-balls')).toHaveText('9 / 10');
});

test('another numeric drive during the landing hold starts with the new ball on screen',async({page})=>{
 await ready(page);await launch(page);await expect(field(page)).toHaveAttribute('data-camera-phase','landing');
 // Do not edit the controls or wait for the return: this exercises a new shot
 // from exactly the post-landing pose which previously risked hiding the tee.
 await page.getByRole('button',{name:'Swing driver',exact:true}).click();await expect(field(page)).toHaveAttribute('data-flight','flying');
 const visible=await field(page).evaluate(element=>{const host=element as HTMLElement,x=Number(host.dataset.ballX),y=Number(host.dataset.ballY);return x>=0&&x<=host.clientWidth&&y>=0&&y<=host.clientHeight;});expect(visible).toBe(true);
 await expect(page.getByTestId('range-score')).toHaveText('600');await expect(page.getByTestId('range-balls')).toHaveText('8 / 10');
});
