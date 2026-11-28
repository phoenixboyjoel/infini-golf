import {expect,test,type Page,type Locator} from '@playwright/test';
import {readableClearOfAim} from './charge-assertions';

test.use({serviceWorkers:'block',trace:'off',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
test.beforeEach(async({page,baseURL})=>{
 test.skip(!/^https:\/\/infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(baseURL||''),'Only the isolated protected preview.');
 await page.context().clearCookies({name:'cg_session'});
});

async function cancelPull(page:Page,bubble:Locator){await page.keyboard.press('Escape');await page.mouse.up();await expect(bubble).toBeHidden();}
async function pull(page:Page,scene:Locator,range=false){
 await scene.scrollIntoViewIfNeeded();
 if(range)await expect(scene).toHaveAttribute('data-camera-phase',/^(tee|overview)$/);
 await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 const box=(await scene.boundingBox())!,data=await scene.evaluate(element=>({...((element as HTMLElement).dataset)})),x=box.x+Number(data.ballX),y=box.y+Number(data.ballY),distance=6+Math.min(112,Math.max(72,Math.min(box.width,box.height)*.224))*.85;
 const direction=range?{x:Number(data.pullX),y:Number(data.pullY)}:{x:Number(data.ballX)<box.width/2?1:-1,y:0};
 await page.mouse.move(Math.round(x),Math.round(y));await page.mouse.down();await page.mouse.move(Math.round(x+direction.x*distance),Math.round(y+direction.y*distance),{steps:8});
}

for(const width of [1366,360]){
 test(`${width}px putting power stays clear across shot directions and rotated top-down cameras`,async({page},info)=>{
  await page.setViewportSize({width,height:800});await page.goto('/h/hello-cup?v=2');const scene=page.getByTestId('course-scene'),bubble=page.locator('.charge-bubble');await expect(scene).toHaveAttribute('data-ball-x',/^-?\d/);await expect(page.locator('.scene-status')).toHaveCount(0);
  for(const topDown of [false,true]){
   if(topDown){await page.getByRole('button',{name:'Top-down view',exact:true}).click();await page.getByRole('button',{name:'Rotate view right',exact:true}).click();}
   await page.getByRole('button',{name:'Aim controls',exact:true}).click();await page.getByLabel('Power percent',{exact:true}).fill('85');
   for(const direction of [-180,-135,-90,-45,0,45,90,135]){await page.getByLabel('Aim degrees',{exact:true}).fill(String(direction));await scene.scrollIntoViewIfNeeded();await readableClearOfAim(page,scene,bubble);await expect(bubble).toHaveAttribute('data-warning','true');}
   await info.attach(`putting-charge-${width}-${topDown?'top':'angled'}`,{body:await page.screenshot(),contentType:'image/png'});
   await page.getByRole('button',{name:'Cancel shot',exact:true}).click();await expect(bubble).toBeHidden();await expect(page.getByTestId('strokes')).toHaveText('0 / 12');
  }
 });

 test(`${width}px range drag power clears the arrow in driver, rotated and overview cameras`,async({page},info)=>{
  await page.setViewportSize({width,height:800});await page.goto('/range');const scene=page.getByTestId('range-field'),bubble=page.locator('.range-charge-bubble');await expect(scene).toHaveAttribute('data-renderer',/^(webgl|compatible-webgl|canvas)$/);
  for(const mode of ['driver','rotated','overview']){
   if(mode==='rotated')await page.getByRole('button',{name:'Rotate view right',exact:true}).click();
   if(mode==='overview')await page.getByRole('button',{name:'Overview',exact:true}).click();
   await pull(page,scene,true);await readableClearOfAim(page,scene,bubble);await expect(bubble).toHaveAttribute('data-warning','true');await info.attach(`range-charge-${width}-${mode}`,{body:await page.screenshot(),contentType:'image/png'});await cancelPull(page,bubble);await expect(page.getByTestId('range-balls')).toHaveText('10 / 10');
  }
 });
}

test('360px standalone Canvas practice keeps rotated drag power clear without firing',async({page},info)=>{
 await page.setViewportSize({width:360,height:800});await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(this:HTMLCanvasElement,type:string,...args:unknown[]){if(type==='webgl'||type==='webgl2'||type==='experimental-webgl')return null;return Reflect.apply(original,this,[type,...args]);} as typeof original;});
 await page.goto('/portal/');await page.getByRole('button',{name:'Play now',exact:true}).click();const scene=page.getByTestId('course-scene'),bubble=page.locator('.charge-bubble');await expect(scene).toHaveAttribute('data-renderer','canvas');await expect(page.locator('.scene-status')).toHaveCount(0);
 for(const mode of ['angled','top']){
  if(mode==='top'){await page.getByRole('button',{name:'Top-down',exact:true}).click();await page.getByRole('button',{name:'Rotate view right',exact:true}).click();}
  await pull(page,scene);await readableClearOfAim(page,scene,bubble);await info.attach(`portal-charge-${mode}`,{body:await page.screenshot(),contentType:'image/png'});await cancelPull(page,bubble);await expect(page.locator('.portal-score > span').filter({hasText:/^Strokes/}).locator('strong')).toHaveText('0');
 }
});
