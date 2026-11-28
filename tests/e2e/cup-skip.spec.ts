import {expect,test,type Page} from '@playwright/test';

test.use({serviceWorkers:'block',trace:'off',screenshot:'off',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
test.beforeEach(async({page,baseURL})=>{
 test.skip(!/^https:\/\/infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(baseURL||'')||process.env.E2E_CUP_WRITES!=='1','Only the explicitly enabled protected validation preview (E2E_CUP_WRITES=1).');
 await page.context().clearCookies({name:'cg_session'});
});
const scene=(page:Page)=>page.getByTestId('course-scene');
const hint=(page:Page)=>page.getByText('Skipped the cup. Try a softer putt.',{exact:true});
async function open(page:Page,version:number){
 await page.goto(`/h/hello-cup?v=${version}`);await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();await expect(page.locator('.scene-status')).toHaveCount(0);await expect(scene(page)).toHaveAttribute('data-cup-skip-count','0');await expect(hint(page)).toBeHidden();
 await page.getByRole('button',{name:'Aim controls',exact:true}).click();await page.getByLabel('Aim degrees',{exact:true}).fill('-90');await page.getByLabel('Power percent',{exact:true}).fill('75');
}
async function frames(page:Page,count:number){await page.evaluate(count=>new Promise<void>(resolve=>{let remaining=count;const frame=()=>{if(--remaining<=0)resolve();else requestAnimationFrame(frame);};requestAnimationFrame(frame);}),count);}

for(const version of [2,1])test(`a real fast version${version} cup crossing hops, explains the miss, and freezes its feedback when paused`,async({page},info)=>{
 if(version===1)await page.setViewportSize({width:360,height:800});
 await open(page,version);
 // Read the real renderer on its frame boundary. Do not install a result or
 // modify simulation time:75% genuinely crosses this published cup twice.
 const crossing=page.waitForFunction(()=>Number(document.querySelector<HTMLElement>('[data-testid="course-scene"]')?.dataset.cupHop)>0.08,{},{polling:'raf'});
 await page.getByRole('button',{name:'Shoot',exact:true}).click();await crossing;await expect(scene(page)).toHaveAttribute('data-cup-feedback','skip');await expect(hint(page)).toBeVisible();await expect(page.getByTestId('strokes')).toHaveText(/^1\s*\/\s*12$/);
 const pause=page.getByRole('button',{name:'Pause',exact:true});await pause.focus();await pause.press('Enter');await expect(page.getByRole('button',{name:'Resume',exact:true})).toBeVisible();await frames(page,2);const count=await scene(page).getAttribute('data-cup-skip-count'),hop=await scene(page).getAttribute('data-cup-hop');
 await frames(page,40);await expect(scene(page)).toHaveAttribute('data-cup-skip-count',count!);await expect(scene(page)).toHaveAttribute('data-cup-hop',hop!);await expect(scene(page)).toHaveAttribute('data-cup-feedback','skip');
 // The pause overlay owns pointer input; its primary resume action is also
 // the reachable control on a narrow phone viewport.
 await page.getByRole('button',{name:'Back to the green',exact:true}).click();await expect(hint(page)).toBeVisible();const cue=await hint(page).boundingBox(),actions=await page.locator('.stage-actions').boundingBox();expect(cue).not.toBeNull();expect(actions).not.toBeNull();expect(cue!.y+cue!.height).toBeLessThanOrEqual(actions!.y);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await info.attach(`cup-skip-v${version}`,{body:await page.screenshot(),contentType:'image/png'});
 await expect(scene(page)).toHaveAttribute('data-cup-skip-count','2');await expect(scene(page)).toHaveAttribute('data-cup-feedback','none');await expect(scene(page)).toHaveAttribute('data-cup-hop','0');await expect(hint(page)).toBeHidden();await expect(page.getByTestId('strokes')).toHaveText(/^1\s*\/\s*12$/);await expect(page.getByRole('button',{name:'Shoot',exact:true})).toBeEnabled();
});

test('reduced-motion Canvas fallback explains the same fast pass without a cosmetic jump',async({page},info)=>{
 await page.emulateMedia({reducedMotion:'reduce'});await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(this:HTMLCanvasElement,type:string,...args:unknown[]){if(type==='webgl'||type==='webgl2'||type==='experimental-webgl')return null;return Reflect.apply(original,this,[type,...args]);} as typeof original;});
 await open(page,2);await expect(scene(page)).toHaveAttribute('data-renderer','canvas');const crossing=page.waitForFunction(()=>document.querySelector<HTMLElement>('[data-testid="course-scene"]')?.dataset.cupFeedback==='skip',{},{polling:'raf'});await page.getByRole('button',{name:'Shoot',exact:true}).click();await crossing;await expect(scene(page)).toHaveAttribute('data-cup-hop','0');await expect(hint(page)).toBeVisible();await info.attach('cup-skip-reduced-canvas',{body:await page.screenshot(),contentType:'image/png'});
 await expect(scene(page)).toHaveAttribute('data-cup-skip-count','2');await expect(scene(page)).toHaveAttribute('data-cup-feedback','none');await expect(scene(page)).toHaveAttribute('data-cup-hop','0');await expect(page.getByTestId('strokes')).toHaveText(/^1\s*\/\s*12$/);await expect(page.getByRole('button',{name:'Shoot',exact:true})).toBeEnabled();
});
