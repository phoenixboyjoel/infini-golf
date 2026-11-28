import {expect,test,type Page} from '@playwright/test';
import {HOLES} from '@infini-golf/content';
import route from '../../packages/content/src/windmill-welcome-safe.json' with {type:'json'};

test.use({serviceWorkers:'block',trace:'off',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
test.beforeEach(async({page,baseURL})=>{
 test.skip(!/^https:\/\/infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(baseURL||''),'Isolated protected preview only.');
 await page.context().clearCookies({name:'cg_session'});
});
const scene=(page:Page)=>page.getByTestId('course-scene');
async function ready(page:Page){await expect(page.locator('.play-heading h1')).toContainText('Windmill Welcome');await expect(page.locator('.scene-status')).toHaveCount(0);await expect(scene(page)).toHaveAttribute('data-ball-x',/^-?\d/);}
async function relaxedClear(page:Page){
 const finish=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/attempts/finish'&&r.request().method()==='POST');
 for(const [index,command] of route.commands.entries()){
  await expect(page.locator('.stage-caption')).toContainText('YOUR LITTLE MOMENT OF GREEN');
  if(!await page.getByLabel('Aim degrees',{exact:true}).isVisible())await page.getByRole('button',{name:'Aim controls',exact:true}).click();
  await page.getByLabel('Aim degrees',{exact:true}).fill(String(Math.atan2(command.y,command.x)*180/Math.PI));await page.getByLabel('Power percent',{exact:true}).fill(String(Math.hypot(command.x,command.y)/10));await page.getByRole('button',{name:'Shoot',exact:true}).click();await expect(page.getByTestId('strokes')).toHaveText(`${index+1} / 12`);
 }
 await expect(page.locator('.reward-row')).toContainText('Verified');const response=await finish;expect(response.ok()).toBe(true);expect(await response.json()).toMatchObject({completed:true,strokes:3,penalties:0});
}

test('the old windmill code opts into the easier revision and its untimed route earns the part',async({page},info)=>{
 const hole=HOLES.find(h=>h.id==='windmill-welcome')!;
 const shared=await page.request.get('/api/holes/windmill-welcome/share?v=1');expect(shared.ok()).toBe(true);await page.goto((await shared.json()).path);await ready(page);await expect(page.locator('.legacy-course-note')).toContainText('earlier version');
 const old=await(await page.request.get('/api/holes/windmill-welcome?v=1')).json();const before=await(await page.request.get('/api/collection')).json();expect(before.entitlements.some((p:{partId:string})=>p.partId==='windmill')).toBe(false);
 await page.getByRole('button',{name:'Play updated course',exact:true}).click();await ready(page);await expect(page.locator('.legacy-course-note')).toHaveCount(0);await expect(page.locator('.play-heading')).toContainText('around the fence');
 const current=await(await page.request.get(`/api/holes/windmill-welcome?v=${hole.version}`)).json();expect(current.version).toBe(2);expect(current.objects).not.toEqual(old.objects);await scene(page).scrollIntoViewIfNeeded();await info.attach('windmill-relaxed-route-desktop',{body:await scene(page).screenshot(),contentType:'image/png'});
 // Review the functional sails on both visible faces, then restore the default
 // camera before the same server-verified route. No gameplay state is injected.
 for(let index=0;index<5;index++)await page.getByRole('button',{name:'Zoom in',exact:true}).click();
 for(const rotation of [0,180]){
  if(rotation)for(let index=0;index<4;index++)await page.getByRole('button',{name:'Rotate view right',exact:true}).click();
  await expect(scene(page)).toHaveAttribute('data-camera-rotation',String(rotation));await scene(page).scrollIntoViewIfNeeded();
  await info.attach(`garden-polish-final-windmill-close-${rotation}`,{body:await scene(page).screenshot(),contentType:'image/png'});
 }
 for(let index=0;index<4;index++)await page.getByRole('button',{name:'Rotate view right',exact:true}).click();
 for(let index=0;index<5;index++)await page.getByRole('button',{name:'Zoom out',exact:true}).click();await expect(scene(page)).toHaveAttribute('data-camera-rotation','0');
 await relaxedClear(page);const earned=await(await page.request.get('/api/collection')).json();expect(earned.entitlements.some((p:{partId:string})=>p.partId==='windmill')).toBe(true);expect(await(await page.request.get('/api/holes/windmill-welcome?v=1')).json()).toEqual(old);
});

test('360px compatibility view rotates and clears the relaxed windmill route',async({page},info)=>{
 await page.setViewportSize({width:360,height:800});await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(this:HTMLCanvasElement,type:string,...args:unknown[]){if(['webgl','webgl2','experimental-webgl'].includes(type))return null;return Reflect.apply(original,this,[type,...args]);} as typeof original;});
 await page.goto('/h/windmill-welcome?v=2');await ready(page);await expect(scene(page)).toHaveAttribute('data-renderer','canvas');await page.getByRole('button',{name:'Rotate view right',exact:true}).click();await expect(scene(page)).toHaveAttribute('data-camera-rotation','45');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await scene(page).scrollIntoViewIfNeeded();await info.attach('windmill-relaxed-route-mobile-canvas',{body:await page.screenshot(),contentType:'image/png'});await relaxedClear(page);
});
