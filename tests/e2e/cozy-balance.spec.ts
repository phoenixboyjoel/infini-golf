import {expect,test,type Page} from '@playwright/test';
import {HOLES} from '@infini-golf/content';
import {SOLUTIONS} from '../../packages/content/src/solutions';

test.use({serviceWorkers:'block',trace:'off',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
test.beforeEach(async({page,baseURL})=>{
 test.skip(!/^https:\/\/infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(baseURL||''),'Isolated preview only.');
 await page.context().clearCookies({name:'cg_session'});
});
const scene=(page:Page)=>page.getByTestId('course-scene');
async function ready(page:Page,title:string){await expect(page.locator('.play-heading h1')).toContainText(title);await expect(page.locator('.scene-status')).toHaveCount(0);await expect(scene(page)).toHaveAttribute('data-ball-x',/^-?\d/);}

test('scenery stays usable across course, range, rotation and narrow views without model requests',async({page},info)=>{
 const errors:string[]=[],requests:string[]=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>requests.push(new URL(request.url()).pathname));
 await page.goto('/h/hello-cup?v=3');await ready(page,'Hello, Cup');await expect(scene(page)).toHaveAttribute('data-renderer',/^(webgl|compatible-webgl)$/);await scene(page).scrollIntoViewIfNeeded();
 await info.attach('cozy-course-desktop',{body:await scene(page).screenshot(),contentType:'image/png'});
 const rotation=await scene(page).getAttribute('data-camera-rotation');await page.getByRole('button',{name:'Rotate view right',exact:true}).click();await expect(scene(page)).not.toHaveAttribute('data-camera-rotation',rotation!);await expect(page.getByTestId('strokes')).toHaveText('0 / 12');
 await page.goto('/h/timing-is-everything?v=1');await ready(page,'Timing Is Everything');await scene(page).scrollIntoViewIfNeeded();await info.attach('cozy-clockwork-windmill',{body:await scene(page).screenshot(),contentType:'image/png'});
 await page.goto('/range');const range=page.getByTestId('range-field');await expect(range).toHaveAttribute('data-renderer',/^(webgl|compatible-webgl)$/);await expect(range).toHaveAttribute('data-flight','ready');await range.scrollIntoViewIfNeeded();await info.attach('cozy-range-desktop',{body:await range.screenshot(),contentType:'image/png'});
 await page.setViewportSize({width:360,height:800});await expect(range).toHaveAttribute('data-ball-x',/^-?\d/);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await info.attach('cozy-range-mobile',{body:await page.screenshot(),contentType:'image/png'});
 await page.goto('/h/hello-cup?v=3');await ready(page,'Hello, Cup');await scene(page).scrollIntoViewIfNeeded();await info.attach('cozy-course-mobile',{body:await page.screenshot(),contentType:'image/png'});
 expect(requests.filter(path=>/\.(obj|mtl|glb|gltf)$|colormap\.png/.test(path))).toEqual([]);expect(errors).toEqual([]);
 const credits=await page.request.get('/ASSET_CREDITS.txt');expect(credits.ok()).toBe(true);expect(await credits.text()).toContain('CC0 1.0');
});

for(const id of ['skybridge','cascade-crossing'])test(`${id} preserves its previous version, upgrades explicitly and verifies a real clear`,async({page},info)=>{
 test.setTimeout(120000);const hole=HOLES.find(h=>h.id===id)!;
 await page.goto(`/h/${id}?v=1`);await ready(page,hole.title);await expect(page.locator('.legacy-course-note')).toContainText('earlier version');
 const original=await(await page.request.get(`/api/holes/${id}?v=1`)).json();
 await page.getByRole('button',{name:'Play updated course',exact:true}).click();await ready(page,hole.title);await expect(page.locator('.legacy-course-note')).toHaveCount(0);
 const current=await(await page.request.get(`/api/holes/${id}?v=2`)).json();expect(current.version).toBe(2);expect(current).not.toEqual(original);
 await scene(page).scrollIntoViewIfNeeded();await info.attach(`${id}-recovery-room`,{body:await scene(page).screenshot(),contentType:'image/png'});
 const finish=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/attempts/finish'&&response.request().method()==='POST',{timeout:90000});
 for(const [index,command] of SOLUTIONS[id].commands.entries()){
  await expect(page.locator('.stage-caption')).toContainText('YOUR LITTLE MOMENT OF GREEN');
  if(!await page.getByLabel('Aim degrees',{exact:true}).isVisible())await page.getByRole('button',{name:'Aim controls',exact:true}).click();
  await page.getByLabel('Aim degrees',{exact:true}).fill(String(Math.atan2(command.y,command.x)*180/Math.PI));await page.getByLabel('Power percent',{exact:true}).fill(String(Math.hypot(command.x,command.y)/10));
  await page.getByRole('button',{name:'Shoot',exact:true}).click();await expect(page.getByTestId('strokes')).toHaveText(`${index+1} / 12`);
 }
 await expect(page.locator('.reward-row')).toContainText('Verified',{timeout:45000});const response=await finish;expect(response.ok()).toBe(true);expect((await response.json()).completed).toBe(true);
 expect(await(await page.request.get(`/api/holes/${id}?v=1`)).json()).toEqual(original);
});
