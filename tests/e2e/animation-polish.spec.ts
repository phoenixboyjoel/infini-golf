import {expect,test,type Page} from '@playwright/test';
import {HOLES} from '@infini-golf/content';
import windmillRoute from '../../packages/content/src/windmill-welcome-safe.json' with {type:'json'};

test.use({serviceWorkers:'block',trace:'off',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
type BrowserMessage={kind:'pageerror'|'console';message:string};
const browserMessages=new WeakMap<Page,BrowserMessage[]>();
test.beforeEach(async({page,baseURL})=>{
 test.skip(!/^https:\/\/infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(baseURL||''),'Only the isolated protected preview.');
 const messages:BrowserMessage[]=[];browserMessages.set(page,messages);
 page.on('pageerror',error=>messages.push({kind:'pageerror',message:error.message}));
 page.on('console',message=>{if(message.type()==='error')messages.push({kind:'console',message:message.text()});});
 await page.context().clearCookies({name:'cg_session'});
 await page.emulateMedia({reducedMotion:'no-preference'});
});
test.afterEach(async({page},info)=>{
 const messages=browserMessages.get(page);if(!messages)return;
 await info.attach('animation-browser-errors',{body:JSON.stringify(messages,null,2),contentType:'application/json'});
 // These two renderer initialization failures are intentionally induced only
 // by the Canvas cases. Preserve them in evidence while rejecting other errors.
 const unexpected=messages.filter(message=>!(info.title.startsWith('Canvas')&&message.kind==='console'&&/THREE\.WebGLRenderer: Error creating WebGL context/.test(message.message)));
 expect(unexpected,'Unexpected browser errors during the animation journey.').toEqual([]);
});

const scene=(page:Page)=>page.getByTestId('course-scene');
async function frames(page:Page,count=3){await page.evaluate(count=>new Promise<void>(resolve=>{let remaining=count;const next=()=>--remaining?requestAnimationFrame(next):resolve();requestAnimationFrame(next);}),count);}
async function forceCanvas(page:Page){await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(this:HTMLCanvasElement,type:string,...args:unknown[]){if(['webgl','webgl2','experimental-webgl'].includes(type))return null;return Reflect.apply(original,this,[type,...args]);} as typeof original;});}
async function open(page:Page,id:string,compatibility:boolean){
 if(compatibility)await forceCanvas(page);
 const hole=HOLES.find(hole=>hole.id===id)!;await page.goto(`/h/${hole.id}?v=${hole.version}`);
 await expect(page.locator('.play-heading h1')).toContainText(hole.title);await expect(page.locator('.scene-status')).toHaveCount(0);
 await expect(scene(page)).toHaveAttribute('data-renderer',compatibility?'canvas':/^(webgl|compatible-webgl)$/);
 await expect(scene(page)).toHaveAttribute('data-animation-time',/^\d+\.\d+$/);await expect(page.getByTestId('strokes')).toHaveText('0 / 12');
 await scene(page).scrollIntoViewIfNeeded();await frames(page);
}

// Read drawing pixels on the next real render frame. No renderer, simulation,
// event list, clock or transform is replaced/injected by this observer.
async function pixels(page:Page){return scene(page).locator('canvas').evaluate(canvas=>new Promise<{hash:string;opaque:number;width:number;height:number}>(resolve=>requestAnimationFrame(()=>{
 const surface=canvas as HTMLCanvasElement,mode=surface.parentElement?.dataset.renderer;let data:Uint8Array|Uint8ClampedArray;
 if(mode==='canvas')data=surface.getContext('2d')!.getImageData(0,0,surface.width,surface.height).data;
 else{const gl=(surface.getContext('webgl2')||surface.getContext('webgl')) as WebGLRenderingContext;data=new Uint8Array(surface.width*surface.height*4);gl.readPixels(0,0,surface.width,surface.height,gl.RGBA,gl.UNSIGNED_BYTE,data);}
 let hash=2166136261,opaque=0;for(let index=0;index<data.length;index++){hash=Math.imul(hash^data[index],16777619);if(index%4===3&&data[index]>200)opaque++;}
 resolve({hash:(hash>>>0).toString(16),opaque,width:surface.width,height:surface.height});
})));}
async function pause(page:Page){const button=page.getByRole('button',{name:'Pause',exact:true});await button.focus();await button.press('Enter');await expect(page.getByRole('button',{name:'Resume',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Back to the green',exact:true})).toBeVisible();await frames(page);}
async function resume(page:Page){await page.getByRole('button',{name:'Back to the green',exact:true}).click();await expect(page.getByRole('button',{name:'Pause',exact:true})).toBeVisible();await frames(page);}
async function reducedMotion(page:Page,enabled:boolean){
 await page.getByRole('button',{name:'Settings',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Make yourself comfortable.',exact:true});
 const toggle=dialog.locator('.settings-row').filter({has:page.getByText('Reduced motion',{exact:true})}).getByRole('button');
 if(await toggle.innerText()!==(enabled?'On':'Off'))await toggle.click();await expect(toggle).toHaveText(enabled?'On':'Off');
 await dialog.getByRole('button',{name:'Close',exact:true}).click();await frames(page);
}
async function setShot(page:Page,x:number,y:number){
 await expect(page.locator('.stage-caption')).toContainText('YOUR LITTLE MOMENT OF GREEN');
 if(!await page.getByLabel('Aim degrees',{exact:true}).isVisible())await page.getByRole('button',{name:'Aim controls',exact:true}).click();
 await page.getByLabel('Aim degrees',{exact:true}).fill(String(Math.atan2(y,x)*180/Math.PI));await page.getByLabel('Power percent',{exact:true}).fill(String(Math.hypot(x,y)/10));await expect(page.getByRole('button',{name:'Shoot',exact:true})).toBeEnabled();
}

function firstUncoveredCupFrame(page:Page){return page.waitForFunction(()=>{
 const scene=document.querySelector<HTMLElement>('[data-testid="course-scene"]'),result=document.querySelector<HTMLElement>('[role="region"][aria-label="Round result"]'),scale=Number(scene?.dataset.ballScale),canvas=scene?.querySelector('canvas');
 if(!result||!canvas||!(scale>0&&scale<1))return false;
 const style=getComputedStyle(result);
 // Capture inside the observing RAF, not after a remote round-trip. The result
 // may already have revealed by the time Playwright receives this frame.
 return {scale,animationTime:scene!.dataset.animationTime,visibility:style.visibility,opacity:Number(style.opacity),reducedMotion:result.dataset.reducedMotion,hasRevealClass:result.classList.contains('cup-result-reveal'),png:canvas.toDataURL('image/png')};
},undefined,{polling:'raf'});}

for(const compatibility of [false,true]){
 const label=compatibility?'Canvas':'WebGL';
 test(`${label} waterfall animation changes visible pixels, freezes paused, and resets to a static reduced-motion view`,async({page},info)=>{
  await open(page,'waterfall-walk',compatibility);const before=await pixels(page);expect(before.opaque).toBeGreaterThan(100);
  const initialTime=Number(await scene(page).getAttribute('data-animation-time'));
  await expect.poll(async()=>Number(await scene(page).getAttribute('data-animation-time'))).toBeGreaterThan(initialTime);
  await expect.poll(async()=>(await pixels(page)).hash,{message:'Idle waterfall/scenery animation must actually change drawing pixels.'}).not.toBe(before.hash);
  await info.attach(`${label.toLowerCase()}-waterfall-normal`,{body:await scene(page).screenshot(),contentType:'image/png'});
  await pause(page);const pausedTime=await scene(page).getAttribute('data-animation-time'),pausedPixels=await pixels(page);await frames(page,20);
  expect(await scene(page).getAttribute('data-animation-time')).toBe(pausedTime);expect(await pixels(page)).toEqual(pausedPixels);await expect(page.getByTestId('strokes')).toHaveText('0 / 12');
  await info.attach(`${label.toLowerCase()}-waterfall-paused`,{body:await page.screenshot(),contentType:'image/png'});
  await resume(page);await expect.poll(async()=>Number(await scene(page).getAttribute('data-animation-time'))).toBeGreaterThan(Number(pausedTime));
  await reducedMotion(page,true);const reducedPixels=await pixels(page),reducedTime=Number(await scene(page).getAttribute('data-animation-time'));await frames(page,24);
  expect(await pixels(page)).toEqual(reducedPixels);expect(Number(await scene(page).getAttribute('data-animation-time'))).toBeGreaterThan(reducedTime);await expect(scene(page)).toHaveAttribute('data-feedback-count','0');await expect(scene(page)).toHaveAttribute('data-ball-scale','1.000');
  await info.attach(`${label.toLowerCase()}-waterfall-reduced`,{body:await scene(page).screenshot(),contentType:'image/png'});
  await reducedMotion(page,false);await expect.poll(async()=>(await pixels(page)).hash).not.toBe(reducedPixels.hash);
 });

 test(`${label} actual putts emit pausable feedback, clear transients in reduced motion, and visibly settle a verified cup`,async({page},info)=>{
  test.setTimeout(120000);await open(page,'windmill-welcome',compatibility);expect(windmillRoute.commands).toHaveLength(3);
  const finish=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/attempts/finish'&&response.request().method()==='POST',{timeout:100000});
  for(const [index,command] of windmillRoute.commands.entries()){
   await setShot(page,command.x,command.y);
   const feedback=index===0?page.waitForFunction(()=>Number(document.querySelector<HTMLElement>('[data-testid="course-scene"]')?.dataset.feedbackCount)>0,undefined,{polling:'raf'}):undefined;
   const cupFrame=index===windmillRoute.commands.length-1?firstUncoveredCupFrame(page):undefined;
   await page.getByRole('button',{name:'Shoot',exact:true}).click();if(feedback)await feedback;await expect(page.getByTestId('strokes')).toHaveText(`${index+1} / 12`);
   if(cupFrame){
    const handle=await cupFrame,capture=await handle.jsonValue();await handle.dispose();expect(capture).toBeTruthy();if(!capture)throw Error('No rendered cup frame was captured.');
    const {png,...observed}=capture;await info.attach(`${label.toLowerCase()}-cup-before-result`,{body:Buffer.from(png.split(',')[1],'base64'),contentType:'image/png'});await info.attach(`${label.toLowerCase()}-cup-reveal-state`,{body:JSON.stringify(observed,null,2),contentType:'application/json'});
    expect(observed.scale).toBeLessThan(1);expect(observed.hasRevealClass).toBe(true);expect(observed.reducedMotion).toBe('false');expect(observed.visibility==='hidden'||observed.opacity===0,'The real result already exists, but must leave the settling cup visible.').toBe(true);
    const result=page.getByRole('region',{name:'Round result',exact:true});await expect(result).toBeVisible();await expect(result).toHaveCSS('visibility','visible');await expect(result).toHaveCSS('opacity','1');await expect(result.locator('h2')).toBeFocused();
   }
   if(index===0){
    await pause(page);const at=await scene(page).getAttribute('data-animation-time'),count=await scene(page).getAttribute('data-feedback-count'),pausedPixels=await pixels(page);await frames(page,16);
    expect(await scene(page).getAttribute('data-animation-time')).toBe(at);expect(await scene(page).getAttribute('data-feedback-count')).toBe(count);expect(await pixels(page)).toEqual(pausedPixels);
    await info.attach(`${label.toLowerCase()}-putt-feedback-paused`,{body:await page.screenshot(),contentType:'image/png'});
    await reducedMotion(page,true);await expect(scene(page)).toHaveAttribute('data-feedback-count','0');await expect(scene(page)).toHaveAttribute('data-ball-scale','1.000');
    await reducedMotion(page,false);await expect(scene(page)).toHaveAttribute('data-feedback-count','0');await resume(page);
   }
  }
  await expect(page.locator('.reward-row')).toContainText('Verified',{timeout:45000});const response=await finish;expect(response.ok()).toBe(true);expect(await response.json()).toMatchObject({completed:true,strokes:3,penalties:0});
  await expect(scene(page)).toHaveAttribute('data-ball-scale','0.300');await expect(scene(page)).toHaveAttribute('data-feedback-count','1');expect((await pixels(page)).opaque).toBeGreaterThan(100);
  await info.attach(`${label.toLowerCase()}-verified-cup-settled`,{body:await page.screenshot(),contentType:'image/png'});
  // Ordinary public holes start a fresh round on reload. Daily restoration is
  // covered separately; this checks that the prior celebration cannot leak in.
  await page.reload();await expect(page.locator('.scene-status')).toHaveCount(0);await expect(page.getByTestId('strokes')).toHaveText('0 / 12');await expect(scene(page)).toHaveAttribute('data-ball-scale','1.000');await expect(scene(page)).toHaveAttribute('data-feedback-count','0');await frames(page,20);await expect(scene(page)).toHaveAttribute('data-feedback-count','0');
 });
}
