import {expect,test,type Page} from '@playwright/test';
import {SCENERY_ASSETS,type Draft} from '@infini-golf/shared';

type Diagnostic={start:number;actions:{name:string;at:number;duration:number;ok:boolean}[];network:{path:string;method:string;at:number;status?:number;duration?:number;error?:string}[]};
const diagnostics=new WeakMap<Page,Diagnostic>();
async function timed<T>(page:Page,name:string,action:()=>Promise<T>):Promise<T>{const state=diagnostics.get(page)!,start=performance.now();let ok=false;try{const value=await action();ok=true;return value;}finally{state.actions.push({name,at:Math.round(start-state.start),duration:Math.round(performance.now()-start),ok});}}
test.use({serviceWorkers:'block',trace:'off',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
test.beforeEach(async({page,baseURL})=>{
 test.skip(!/^https:\/\/infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(baseURL||''),'Only the isolated protected validation preview.');
 const state:Diagnostic={start:performance.now(),actions:[],network:[]};diagnostics.set(page,state);const requests=new Map<object,Diagnostic['network'][number]>();
 page.on('request',request=>{if(state.network.length>=300)return;const entry={path:new URL(request.url()).pathname,method:request.method(),at:Math.round(performance.now()-state.start)};requests.set(request,entry);state.network.push(entry);});
 page.on('response',response=>{const entry=requests.get(response.request());if(entry)entry.status=response.status();});
 page.on('requestfinished',request=>{const entry=requests.get(request);if(entry)entry.duration=Math.round(performance.now()-state.start-entry.at);});
 page.on('requestfailed',request=>{const entry=requests.get(request);if(entry){entry.duration=Math.round(performance.now()-state.start-entry.at);entry.error=request.failure()?.errorText;}});
 await page.context().clearCookies({name:'cg_session'});await page.emulateMedia({reducedMotion:'reduce'});
 await page.addInitScript(()=>{
  const entries:unknown[]=[];(window as any).__cozyEvents=entries;
  const record=(kind:string,data:Record<string,unknown>)=>{entries.push({at:Math.round(performance.now()),kind,scrollY,...data});if(entries.length>220)entries.shift();};
  for(const name of ['pointermove','pointerdown','input','change','focusin','scroll'])document.addEventListener(name,event=>{
   const target=event.target instanceof Element?event.target:null,label=target?.getAttribute('aria-label');
   const pointer=event instanceof PointerEvent?{x:event.clientX,y:event.clientY,dx:event.movementX,dy:event.movementY}:{};
   record(name,{target:target?.tagName,label,...pointer,...(label?.startsWith('Scenery placement')&&target instanceof HTMLInputElement?{value:target.value}:{}),active:document.activeElement?.getAttribute('aria-label')});
  },true);
  new MutationObserver(records=>{for(const recordEntry of records){const target=recordEntry.target as HTMLElement;if(target.matches?.('.course-scene'))record('preview',{x:target.dataset.previewX,y:target.dataset.previewY,valid:target.dataset.previewValid});}}).observe(document,{subtree:true,attributes:true,attributeFilter:['data-preview-x','data-preview-y','data-preview-valid']});
 });
});
test.afterEach(async({page},info)=>{if(info.status!==info.expectedStatus||process.env.COZY_DIAGNOSTIC==='1'){await info.attach('scenery-pointer-diagnostics',{body:JSON.stringify(await page.evaluate(()=>(window as any).__cozyEvents||[]).catch(()=>[])),contentType:'application/json'});await info.attach('scenery-action-network-diagnostics',{body:JSON.stringify(diagnostics.get(page)),contentType:'application/json'});}});
const scene=(page:Page)=>page.getByTestId('course-scene');
const selected=(page:Page)=>page.getByRole('region',{name:'Selected scenery controls',exact:true});
async function enterBuilder(page:Page){
 // Every test starts a fresh guest. LEVEL also renders before the session arrives.
 await expect(page.locator('.profile-chip')).toContainText(/^Golfer /);
 await page.getByRole('button',{name:'Create',exact:true}).click();await expect(page.getByRole('region',{name:'Course builder',exact:true})).toBeVisible();await expect(page.locator('.scene-status')).toHaveCount(0);await expect(page.getByLabel('Hole title',{exact:true})).toBeEnabled();
}
async function save(page:Page,title:string):Promise<Draft>{
 await page.getByLabel('Hole title',{exact:true}).fill(title);const button=page.getByTitle('Save draft now');await expect(button).toBeEnabled();await button.click();await expect(button).toHaveText('Saved');
 const response=await page.request.get('/api/drafts');expect(response.ok()).toBe(true);const draft=(await response.json() as Draft[]).find(d=>d.hole.title===title);expect(draft,'The UI save must be retained by this player’s server draft.').toBeTruthy();return draft!;
}
async function place(page:Page,x:number,y:number){
 const preview=page.getByRole('region',{name:'Scenery placement',exact:true});await timed(page,'placement visible',()=>expect(preview).toBeVisible());await timed(page,'fill placement X',()=>preview.getByLabel('Scenery placement X',{exact:true}).fill(String(x)));await timed(page,'fill placement Y',()=>preview.getByLabel('Scenery placement Y',{exact:true}).fill(String(y)));await timed(page,'assert ghost X',()=>expect(scene(page)).toHaveAttribute('data-preview-x',String(x)));await timed(page,'assert ghost Y',()=>expect(scene(page)).toHaveAttribute('data-preview-y',String(y)));await timed(page,'assert ghost valid',()=>expect(scene(page)).toHaveAttribute('data-preview-valid','true'));await timed(page,'click Place scenery',()=>preview.getByRole('button',{name:'Place scenery',exact:true}).click());await timed(page,'selected controls visible',()=>expect(selected(page)).toBeVisible());
}
async function typeNegativeCoordinate(page:Page){
 const preview=page.getByRole('region',{name:'Scenery placement',exact:true}),x=preview.getByLabel('Scenery placement X',{exact:true}),placeButton=preview.getByRole('button',{name:'Place scenery',exact:true});
 await preview.getByLabel('Scenery placement Y',{exact:true}).fill('3');await x.click();await x.press('ControlOrMeta+A');await x.pressSequentially('-');await expect(placeButton).toBeDisabled();await expect(preview).toContainText('Enter a complete X and Y position before placing.');
 await x.pressSequentially('3');await expect(x).toHaveValue('-3');await expect(placeButton).toBeEnabled();await x.fill('');await expect(placeButton).toBeDisabled();await x.pressSequentially('-3');await expect(x).toHaveValue('-3');await expect(placeButton).toBeEnabled();
}
async function checkPlacementLayout(page:Page,mobile:boolean){
 const placement=page.getByRole('region',{name:'Scenery placement',exact:true}),library=page.getByRole('region',{name:'Scenery library',exact:true}),gallery=page.getByRole('region',{name:'Scenery choices',exact:true});
 await expect(library.getByRole('region',{name:'Scenery placement',exact:true})).toHaveCount(0);
 expect(await placement.evaluate(node=>node.closest('.editor-board-column')!==null)).toBe(true);
 const gap=await placement.evaluate(node=>{const board=document.querySelector('.editor-board')!;return node.getBoundingClientRect().top-board.getBoundingClientRect().bottom;});
 expect(gap,'The active placement card should sit beside the course, before messages and the gallery.').toBeGreaterThanOrEqual(0);expect(gap).toBeLessThan(120);
 const dimensions=await gallery.evaluate(node=>({height:node.clientHeight,contents:node.scrollHeight,overflow:getComputedStyle(node).overflowY}));expect(dimensions.height).toBeLessThanOrEqual(mobile?342:462);expect(dimensions.contents).toBeGreaterThan(dimensions.height);expect(dimensions.overflow).toMatch(/auto|scroll/);
 const back=placement.getByRole('button',{name:'Return to course',exact:true});if(mobile)await back.tap();else await back.click();
 await expect(scene(page).locator('canvas')).toBeFocused();const board=await scene(page).boundingBox();expect(board).toBeTruthy();expect(board!.y).toBeGreaterThanOrEqual(0);expect(board!.y+board!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
}
async function nudgeAndUndo(page:Page,title:string,mobile:boolean){
 const controls=selected(page),start=await save(page,title),piece=start.hole.scenery![0];
 let x=piece.x,y=piece.y;
 for(const [direction,dx,dy] of [['left',-.25,0],['up',0,-.25],['down',0,.25],['right',.25,0]] as const){
  const button=controls.getByRole('button',{name:`Move scenery ${direction} a quarter tile`,exact:true}),bounds=await button.boundingBox();expect(bounds).toBeTruthy();expect(bounds!.height).toBeGreaterThanOrEqual(44);expect(bounds!.width).toBeGreaterThanOrEqual(44);
  if(mobile)await button.tap();else await button.click();x+=dx;y+=dy;
  await expect(controls.getByLabel('Selected scenery X',{exact:true})).toHaveValue(String(x));await expect(controls.getByLabel('Selected scenery Y',{exact:true})).toHaveValue(String(y));
 }
 expect((await save(page,title)).hole.scenery).toEqual(start.hole.scenery);
 const undo=page.getByRole('button',{name:'Undo',exact:true});if(mobile)await undo.tap();else await undo.click();
 expect((await save(page,title)).hole.scenery).toEqual([{...piece,x:piece.x-.25}]);
 const redo=page.getByRole('button',{name:'Redo',exact:true});if(mobile)await redo.tap();else await redo.click();expect((await save(page,title)).hole.scenery).toEqual(start.hole.scenery);
 // Undo/Redo finishes the active tool; select once before continuing this edit.
 await page.getByRole('tab',{name:'Objects',exact:true}).click();await page.getByRole('button',{name:'Select Tea cottage 1',exact:true}).click();
}
async function savedLocalSelection(page:Page,profileId:string){
 // Read persisted recovery only; the browser still has to restore selection
 // through its normal boot path. Never inject editor state or change the save.
 return page.evaluate(id=>new Promise<string|undefined>((resolve,reject)=>{const open=indexedDB.open('create-golf-builder-v1');open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,read=db.transaction('recovery').objectStore('recovery').get(id);read.onerror=()=>{db.close();reject(read.error);};read.onsuccess=()=>{db.close();resolve(read.result?.selectedSceneryId);};};}),profileId);
}
async function forceCanvas(page:Page){await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(this:HTMLCanvasElement,type:string,...args:unknown[]){if(['webgl','webgl2','experimental-webgl'].includes(type))return null;return Reflect.apply(original,this,[type,...args]);} as typeof original;});}
async function placeOnCanvas(page:Page){
 const canvas=scene(page).locator('canvas');await canvas.scrollIntoViewIfNeeded();const box=await canvas.boundingBox();expect(box).toBeTruthy();
 // Use the visible editor preview's validity, never injected scene or editor state.
 for(const fy of [.2,.35,.5,.65,.8])for(const fx of [.12,.25,.4,.6,.75,.88]){
  const x=box!.x+box!.width*fx,y=box!.y+box!.height*fy;
  const exposed=await canvas.evaluate((node,p)=>document.elementFromPoint(p.x,p.y)===node,{x,y});if(!exposed)continue;
  await page.mouse.move(x,y);await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  if(await scene(page).getAttribute('data-preview-valid')==='true'){await page.mouse.click(x,y);await expect(selected(page)).toBeVisible();return;}
 }
 throw Error('No visible valid garden placement was offered by the canvas preview.');
}

test('360px recovered Canvas notice clears the footer and real cup-skip feedback',async({page},info)=>{
 await page.setViewportSize({width:360,height:800});await page.goto('/h/hello-cup?v=2');await expect(page.locator('.scene-status')).toHaveCount(0);await expect(scene(page)).toHaveAttribute('data-renderer',/^(webgl|compatible-webgl)$/);
 // Trigger a real renderer replacement. Its longer recovery notice wraps on
 // mobile, and the course must preserve the same zero-stroke round.
 await scene(page).locator('canvas').evaluate(canvas=>canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true})));await expect(scene(page)).toHaveAttribute('data-renderer','canvas');
 const notice=scene(page).locator('.scene-notice');await expect(notice).toContainText('graphics recovered');await expect(page.getByTestId('strokes')).toHaveText('0 / 12');
 await expect.poll(()=>scene(page).evaluate(node=>{const notice=node.querySelector<HTMLElement>('.scene-notice')!;return Number.parseFloat(node.style.getPropertyValue('--scene-notice-height'))>=notice.getBoundingClientRect().height;})).toBe(true);
 const readLayout=()=>page.evaluate(()=>{const rect=(selector:string)=>{const box=document.querySelector(selector)!.getBoundingClientRect();return {top:box.top,bottom:box.bottom,left:box.left,right:box.right,height:box.height};};return {host:rect('.course-scene'),caption:rect('.stage-caption'),notice:rect('.scene-notice'),actions:rect('.stage-actions'),credit:rect('.course-credit'),dock:rect('.camera-tools'),cup:rect('.course-scene>[aria-live="polite"]')};});
 const checkEveryOverlay=(layout:Awaited<ReturnType<typeof readLayout>>)=>{
  const names=['caption','notice','actions','credit','dock','cup'] as const;
  for(let i=0;i<names.length;i++)for(let j=i+1;j<names.length;j++){
   const a=layout[names[i]],b=layout[names[j]];if(!a.height||!b.height)continue;
   expect(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top,`${names[i]} must not cover ${names[j]}`).toBe(true);
  }
 };
 let layout=await readLayout();expect(layout.notice.bottom).toBeLessThanOrEqual(layout.actions.top-4);expect(layout.notice.bottom).toBeLessThanOrEqual(layout.credit.top-4);expect(layout.notice.right).toBeLessThanOrEqual(layout.dock.left-4);checkEveryOverlay(layout);
 await scene(page).scrollIntoViewIfNeeded();await info.attach('garden-polish-mobile-notice-clearance',{body:await page.screenshot(),contentType:'image/png'});
 await page.getByRole('button',{name:'Aim controls',exact:true}).click();await page.getByLabel('Aim degrees',{exact:true}).fill('-90');await page.getByLabel('Power percent',{exact:true}).fill('75');
 const crossing=page.waitForFunction(()=>document.querySelector<HTMLElement>('[data-testid="course-scene"]')?.dataset.cupFeedback==='skip',{},{polling:'raf'});
 await page.getByRole('button',{name:'Shoot',exact:true}).click();await crossing;await expect(page.getByText('Skipped the cup. Try a softer putt.',{exact:true})).toBeVisible();layout=await readLayout();
 expect(layout.cup.bottom).toBeLessThanOrEqual(layout.notice.top-6);expect(layout.cup.top).toBeGreaterThanOrEqual(layout.host.top+4);expect(layout.cup.top).toBeGreaterThanOrEqual(layout.caption.bottom+4);expect(layout.cup.right).toBeLessThanOrEqual(layout.dock.left-4);expect(layout.notice.bottom).toBeLessThanOrEqual(layout.actions.top-4);expect(layout.notice.right).toBeLessThanOrEqual(layout.dock.left-4);expect(layout.cup.height).toBeGreaterThan(0);checkEveryOverlay(layout);await expect(page.getByTestId('strokes')).toHaveText('1 / 12');
 await info.attach('garden-polish-mobile-active-cup-feedback',{body:await scene(page).screenshot(),contentType:'image/png'});await expect(page.getByText('Skipped the cup. Try a softer putt.',{exact:true})).toBeVisible();
 await info.attach('garden-polish-notice-cup-rectangles',{body:JSON.stringify(layout),contentType:'application/json'});
});

for(const compatibility of [false,true])test.describe(compatibility?'Touch scenery':'Desktop scenery',()=>{
 test.use({hasTouch:compatibility});
 test(`${compatibility?'360px Canvas':'Desktop WebGL'} scenery previews and editing persist without changing the playable course`,async({page},info)=>{
 test.setTimeout(120000);const errors:string[]=[],failedArt:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));page.on('response',response=>{const path=new URL(response.url()).pathname;if(path.startsWith('/art/scenery/')&&!response.ok()&&response.status()!==304)failedArt.push(path+' '+response.status());});
 if(compatibility){await page.setViewportSize({width:360,height:800});await forceCanvas(page);}else await page.setViewportSize({width:1366,height:900});
 await page.goto('/h/hello-cup?v=3');await expect(page.locator('.profile-chip')).toContainText('LEVEL');await expect(page.locator('.scene-status')).toHaveCount(0);await enterBuilder(page);
 await expect(scene(page)).toHaveAttribute('data-renderer',compatibility?'canvas':/^(webgl|compatible-webgl)$/);
 const title=`Cozy kit ${info.project.name} ${compatibility?'mobile':'desktop'} ${Date.now()}`,original=await save(page,title);
 await page.getByRole('tab',{name:'Scenery',exact:true}).click();const library=page.getByRole('region',{name:'Scenery library',exact:true});await expect(library).toBeVisible();await expect(library.getByRole('button',{name:/^Choose /})).toHaveCount(12);
 for(const asset of SCENERY_ASSETS){
  const card=library.getByRole('button',{name:'Choose '+asset.name,exact:true}),preview=card.locator(`img[src$="/art/scenery/${asset.id}.png"]`);await card.scrollIntoViewIfNeeded();await expect(preview).toBeVisible();await expect.poll(async()=>preview.evaluate(image=>(image as HTMLImageElement).complete&&(image as HTMLImageElement).naturalWidth>0)).toBe(true);await expect(preview).toHaveAttribute('width','320');await expect(preview).toHaveAttribute('height','280');const imageBox=await preview.boundingBox();expect(imageBox!.width/imageBox!.height).toBeCloseTo(8/7,1);
  await card.click();const placement=page.getByRole('region',{name:'Scenery placement',exact:true});await expect(placement).toContainText(asset.name);await expect(page.locator('.scene-status')).toHaveCount(0);
  // A new selection initializes local text buffers in an effect. Read both live
  // values on every poll so a transient empty field cannot become the expectation.
  await expect.poll(async()=>{const [x,y,ghostX,ghostY,valid]=await Promise.all([placement.getByLabel('Scenery placement X',{exact:true}).inputValue(),placement.getByLabel('Scenery placement Y',{exact:true}).inputValue(),scene(page).getAttribute('data-preview-x'),scene(page).getAttribute('data-preview-y'),scene(page).getAttribute('data-preview-valid')]);return x.trim()!==''&&y.trim()!==''&&Number.isFinite(Number(x))&&Number.isFinite(Number(y))&&ghostX===String(Number(x))&&ghostY===String(Number(y))&&valid==='true';},{message:`${asset.name} ghost must match its complete live position fields.`}).toBe(true);
 }
 await checkPlacementLayout(page,compatibility);await info.attach('garden-polish-nearby-controls-'+(compatibility?'mobile-canvas':'desktop-webgl'),{body:await page.screenshot(),contentType:'image/png'});
 await info.attach('garden-polish-scenery-library-'+(compatibility?'mobile-canvas':'desktop-webgl'),{body:await library.screenshot(),contentType:'image/png'});
 await library.getByRole('button',{name:'Choose Lantern post',exact:true}).click();await placeOnCanvas(page);await expect(selected(page)).toContainText('Lantern post');const pointerPlaced=await save(page,title);expect(pointerPlaced.hole.scenery).toEqual([expect.objectContaining({assetId:'lantern-post'})]);
 await library.getByRole('button',{name:'Choose Bunny topiary',exact:true}).click();await scene(page).locator('canvas').focus();await page.keyboard.press('Escape');await expect(page.getByRole('region',{name:'Scenery placement',exact:true})).toHaveCount(0);expect((await save(page,title)).hole.scenery).toEqual(pointerPlaced.hole.scenery);
 await page.getByRole('button',{name:'Erase',exact:true}).click();await page.getByRole('tab',{name:'Objects',exact:true}).click();await page.getByRole('button',{name:'Select Lantern post 1',exact:true}).click();expect((await save(page,title)).hole.scenery).toBeUndefined();
 await page.getByRole('button',{name:'Undo',exact:true}).click();expect((await save(page,title)).hole.scenery).toEqual(pointerPlaced.hole.scenery);await page.getByRole('button',{name:'Redo',exact:true}).click();expect((await save(page,title)).hole.scenery).toBeUndefined();
 await page.getByRole('tab',{name:'Scenery',exact:true}).click();await library.getByRole('button',{name:'Choose Tea cottage',exact:true}).click();await page.getByLabel('Scenery size',{exact:true}).selectOption('1');await typeNegativeCoordinate(page);await place(page,-3,3);
 await expect(selected(page)).toContainText('Tea cottage');await nudgeAndUndo(page,title,compatibility);await info.attach('garden-polish-touch-nudges-'+(compatibility?'mobile-canvas':'desktop-webgl'),{body:await selected(page).screenshot(),contentType:'image/png'});await selected(page).getByLabel('Selected scenery X',{exact:true}).fill('-3');await selected(page).getByLabel('Selected scenery Y',{exact:true}).fill('7');await selected(page).getByRole('button',{name:'Apply scenery position',exact:true}).click();await selected(page).getByRole('button',{name:'Rotate selected scenery',exact:true}).click();
 const moved=await save(page,title);expect(moved.hole.scenery).toEqual([expect.objectContaining({assetId:'tea-cottage',x:-3,y:7,rotation:45,scale:1})]);
 await selected(page).getByRole('button',{name:'Duplicate selected scenery',exact:true}).click();await place(page,-3,3);const copied=await save(page,title);expect(copied.hole.scenery).toHaveLength(2);expect(new Set(copied.hole.scenery!.map(p=>p.id)).size).toBe(2);expect(copied.hole.scenery).toEqual(expect.arrayContaining([expect.objectContaining({x:-3,y:7,rotation:45}),expect.objectContaining({x:-3,y:3,rotation:45})]));
 await page.getByRole('button',{name:'Undo',exact:true}).click();const undone=await save(page,title);expect(undone.hole.scenery).toEqual(moved.hole.scenery);expect(undone.hole.surfaces).toEqual(original.hole.surfaces);expect(undone.hole.objects).toEqual(original.hole.objects);expect(undone.hole.physicsVersion).toBe(original.hole.physicsVersion);
 await scene(page).scrollIntoViewIfNeeded();await info.attach('garden-polish-custom-cottage-'+(compatibility?'mobile-canvas':'desktop-webgl'),{body:await scene(page).screenshot(),contentType:'image/png'});
 await page.getByRole('tab',{name:'Objects',exact:true}).click();await page.getByRole('button',{name:'Select Tea cottage 1',exact:true}).click();const profile=await(await page.request.get('/api/session')).json();await expect.poll(()=>savedLocalSelection(page,profile.id)).toBe(undone.hole.scenery![0].id);
 await page.reload();await expect(page.getByRole('button',{name:'Create',exact:true})).toBeVisible();await enterBuilder(page);await expect(page.getByLabel('Hole title',{exact:true})).toHaveValue(title);
 // No Objects tab or manual reselection: the local recovery must restore it.
 await expect(selected(page)).toBeVisible();await expect(selected(page).getByLabel('Selected scenery X',{exact:true})).toHaveValue('-3');await expect(selected(page).getByLabel('Selected scenery Y',{exact:true})).toHaveValue('7');await expect(selected(page)).toContainText('45°');
 await info.attach('garden-polish-restored-selection-'+(compatibility?'mobile-canvas':'desktop-webgl'),{body:await selected(page).screenshot(),contentType:'image/png'});
 // Keep the separate server-draft reopening coverage as well.
 await page.getByRole('tab',{name:'Details',exact:true}).click();await page.getByRole('button',{name:'My drafts',exact:true}).click();await page.locator('.editor-drafts').getByRole('button').filter({hasText:title}).click();await expect(page.getByLabel('Hole title',{exact:true})).toHaveValue(title);
 const reopened=await save(page,title);expect(reopened.hole.scenery).toEqual(undone.hole.scenery);expect(reopened.hole.objects).toEqual(original.hole.objects);expect(reopened.hole.surfaces).toEqual(original.hole.surfaces);
 await page.getByRole('tab',{name:'Objects',exact:true}).click();await page.getByRole('button',{name:'Select Tea cottage 1',exact:true}).click();await expect(selected(page)).toBeVisible();await expect(selected(page).getByLabel('Selected scenery X',{exact:true})).toHaveValue('-3');await expect(selected(page).getByLabel('Selected scenery Y',{exact:true})).toHaveValue('7');await expect(selected(page)).toContainText('45°');
 await page.getByRole('tab',{name:'Scenery',exact:true}).click();await expect(library).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await info.attach('garden-polish-custom-scenery-reopened-'+(compatibility?'mobile-canvas':'desktop-webgl'),{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
 await info.attach('garden-polish-saved-custom-scenery',{body:JSON.stringify({id:reopened.id,revision:reopened.revision,scenery:reopened.hole.scenery}),contentType:'application/json'});expect(failedArt).toEqual([]);expect(errors).toEqual([]);
 });
});
