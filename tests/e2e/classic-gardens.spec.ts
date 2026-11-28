import {expect,test,type Page,type Response} from '@playwright/test';
import {HOLES} from '@infini-golf/content';
import {SOLUTIONS} from '../../packages/content/src/solutions';
import type {Draft,HoleSnapshot,Profile} from '@infini-golf/shared';

test.use({serviceWorkers:'block',trace:'off',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
test.beforeEach(async({page,baseURL})=>{
 test.skip(!/^https:\/\/infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(baseURL||''),'Only the isolated protected preview.');
 await page.context().clearCookies({name:'cg_session'});
});
const waterfall=HOLES.find(h=>h.id==='waterfall-walk')!;
const scene=(page:Page)=>page.getByTestId('course-scene');
const holeResponse=(id:string,version:number)=>(response:Response)=>{const url=new URL(response.url());return response.ok()&&url.pathname===`/api/holes/${id}`&&url.searchParams.get('v')===String(version);};
async function ready(page:Page,title:string){await expect(page.locator('.play-heading h1')).toContainText(title);await expect(page.locator('.scene-status')).toHaveCount(0);await expect(scene(page)).toHaveAttribute('data-ball-x',/^-?\d/);await expect(page.locator('.profile-chip')).toContainText('LEVEL');}

test('the hub opens Classic Gardens and earlier links keep their original layout until explicitly upgraded',async({page},info)=>{
 await page.setViewportSize({width:360,height:800});await page.goto('/');const classics=page.getByRole('button',{name:'Start Classic Gardens',exact:true});await expect(classics).toContainText('6 holes');await expect(classics).toContainText('windmills & waterfalls');const first=HOLES.find(h=>h.packId==='classic-gardens')!;await classics.click();await ready(page,first.title);await expect(page.getByTestId('strokes')).toHaveText('0 / 12');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const archivedResponse=page.waitForResponse(holeResponse('hello-cup',2));await page.goto('/h/hello-cup?v=2');const archived:HoleSnapshot=await(await archivedResponse).json();await ready(page,'Hello, Cup');await expect(page.locator('.legacy-course-note')).toContainText('earlier version');expect(archived.version).toBe(2);
 const current=HOLES.find(h=>h.id==='hello-cup')!,newAttempt=page.waitForResponse(response=>{if(new URL(response.url()).pathname!=='/api/attempts/start'||response.request().method()!=='POST')return false;const body=response.request().postDataJSON();return body.holeId===current.id&&body.version===current.version;});await page.getByRole('button',{name:'Play updated course',exact:true}).click();expect((await newAttempt).ok()).toBe(true);const snapshot=await page.request.get(`/api/holes/${current.id}?v=${current.version}`);expect(snapshot.ok()).toBe(true);const updated:HoleSnapshot=await snapshot.json();await ready(page,'Hello, Cup');expect(updated.version).toBe(3);expect(updated.objects).not.toEqual(archived.objects);await expect(page.locator('.legacy-course-note')).toHaveCount(0);await expect(page.getByTestId('strokes')).toHaveText('0 / 12');
 const preserved=await page.request.get('/api/holes/hello-cup?v=2');expect(preserved.ok()).toBe(true);expect(await preserved.json()).toEqual(archived);await info.attach('revised-starter-mobile',{body:await page.screenshot(),contentType:'image/png'});
});

// Observe actual drawing pixels. No simulation state, geometry or aim is injected.
async function currentPixels(page:Page){return scene(page).locator('canvas').evaluate(canvas=>new Promise<{cyan:number;width:number;height:number}>(resolve=>requestAnimationFrame(()=>{
 const surface=canvas as HTMLCanvasElement,mode=surface.parentElement?.dataset.renderer;let pixels:Uint8Array|Uint8ClampedArray;
 if(mode==='canvas')pixels=surface.getContext('2d')!.getImageData(0,0,surface.width,surface.height).data;
 else{const gl=(surface.getContext('webgl2')||surface.getContext('webgl')) as WebGLRenderingContext;pixels=new Uint8Array(surface.width*surface.height*4);gl.readPixels(0,0,surface.width,surface.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);}
 let cyan=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]>200&&pixels[i+1]>pixels[i]+20&&pixels[i+2]>pixels[i]+15&&pixels[i+2]>=pixels[i+1]-30)cyan++;
 resolve({cyan,width:surface.width,height:surface.height});
})));}

for(const compatibility of [false,true])for(const reduced of [false,true])test(`${compatibility?'Canvas':'WebGL'} waterfall is visibly drawn with ${reduced?'reduced':'normal'} motion`,async({page},info)=>{
 await page.emulateMedia({reducedMotion:reduced?'reduce':'no-preference'});
 if(compatibility)await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(this:HTMLCanvasElement,type:string,...args:unknown[]){if(type==='webgl'||type==='webgl2'||type==='experimental-webgl')return null;return Reflect.apply(original,this,[type,...args]);} as typeof original;});
 await page.goto(`/h/${waterfall.id}?v=${waterfall.version}`);await ready(page,waterfall.title);await scene(page).scrollIntoViewIfNeeded();await expect(scene(page)).toHaveAttribute('data-renderer',compatibility?'canvas':/^(webgl|compatible-webgl)$/);const snapshot:HoleSnapshot=await(await page.request.get(`/api/holes/${waterfall.id}?v=${waterfall.version}`)).json();expect(snapshot.objects.some(p=>p.partId==='waterfall')).toBe(true);
 await expect.poll(async()=>(await currentPixels(page)).cyan,{message:'The shallow turquoise current has visible pixels in the actual drawing surface.'}).toBeGreaterThan(40);
 await info.attach(`waterfall-${compatibility?'canvas':'webgl'}-${reduced?'reduced':'normal'}`,{body:await scene(page).screenshot(),contentType:'image/png'});await info.attach('waterfall-visible-pixels',{body:JSON.stringify(await currentPixels(page)),contentType:'application/json'});await expect(page.getByTestId('strokes')).toHaveText('0 / 12');
});

test('a real waterfall lesson clear earns its part, then the builder rotates, configures and saves it',async({page},info)=>{
 test.setTimeout(120000);await page.goto(`/h/${waterfall.id}?v=${waterfall.version}`);await ready(page,waterfall.title);const before:Profile=await(await page.request.get('/api/collection')).json();expect(before.entitlements.some(e=>e.partId==='waterfall')).toBe(false);
 const proof=SOLUTIONS[waterfall.id];expect(proof,'The release includes a pinned legal clear for the new lesson.').toBeTruthy();expect(proof.commands.every(c=>c.type==='shot')).toBe(true);
 const finish=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/attempts/finish'&&response.request().method()==='POST');
 for(const [index,command] of proof.commands.entries()){
  await expect(page.locator('.stage-caption')).toContainText('YOUR LITTLE MOMENT OF GREEN');if(!await page.getByLabel('Aim degrees',{exact:true}).isVisible())await page.getByRole('button',{name:'Aim controls',exact:true}).click();await page.getByLabel('Aim degrees',{exact:true}).fill(String(Math.atan2(command.y,command.x)*180/Math.PI));await page.getByLabel('Power percent',{exact:true}).fill(String(Math.hypot(command.x,command.y)/10));const shoot=page.getByRole('button',{name:'Shoot',exact:true});await expect(shoot).toBeEnabled();await shoot.click();await expect(page.getByTestId('strokes')).toHaveText(`${index+1} / 12`);
 }
 await expect(page.locator('.reward-row')).toContainText('Verified');const accepted=await finish;expect(accepted.ok()).toBe(true);const result=await accepted.json();expect(result.completed).toBe(true);expect(result.reward.partIds).toContain('waterfall');const earned:Profile=await(await page.request.get('/api/collection')).json();expect(earned.entitlements.some(e=>e.partId==='waterfall')).toBe(true);
 await page.getByRole('button',{name:'Build with earned pieces',exact:true}).click();await expect(page.getByRole('region',{name:'Course builder'})).toBeVisible();await expect(page.locator('.scene-status')).toHaveCount(0);await page.getByRole('tab',{name:'Parts',exact:true}).click();await page.getByRole('button',{name:'Waterfall, owned',exact:true}).click();
 const placement=page.locator('.editor-coordinate-place');await placement.locator('summary').click();await page.getByLabel('Placement X',{exact:true}).fill('6');await page.getByLabel('Placement Y',{exact:true}).fill('6');await placement.getByRole('button',{name:'Place',exact:true}).click();await expect(page.locator('.editor-selected-name')).toContainText('Waterfall');await page.getByRole('button',{name:'Rotate selected part',exact:true}).click();await expect(page.getByLabel('Feature direction',{exact:true})).toHaveValue('45');
 await page.getByLabel('Stream length',{exact:true}).fill('4');await page.getByLabel('Stream width',{exact:true}).fill('2.4');await page.getByLabel('Waterfall height',{exact:true}).fill('3');await page.getByRole('combobox',{name:'Current strength',exact:true}).selectOption('fast');await expect(page.locator('.editor-feature-controls')).toContainText('height changes the curtain only');const title=`Waterfall garden ${info.project.name} ${Date.now()}`;await page.getByLabel('Hole title',{exact:true}).fill(title);const save=page.getByTitle('Save draft now');await expect(save).toBeEnabled();await save.click();await expect(save).toHaveText('Saved');
 const drafts=await page.request.get('/api/drafts');expect(drafts.ok()).toBe(true);const draft=(await drafts.json() as Draft[]).find(d=>d.hole.title===title);expect(draft).toBeTruthy();expect(draft!.hole.objects).toEqual(expect.arrayContaining([expect.objectContaining({partId:'waterfall',x:6,y:6,rotation:45,config:expect.objectContaining({length:4,width:2.4,rise:3,speed:'fast'})})]));await info.attach('earned-waterfall-builder',{body:await page.screenshot({fullPage:true}),contentType:'image/png'});await info.attach('earned-waterfall-saved-config',{body:JSON.stringify(draft!.hole.objects.find(p=>p.partId==='waterfall')),contentType:'application/json'});
});
