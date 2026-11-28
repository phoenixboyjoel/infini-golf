import {expect, test, type Page} from '@playwright/test';
import {RANGE_TARGETS, RANGE_LIMITS, resolveShot} from '../../apps/web/src/range-model';
const KEY='infini-golf-meadow-range-v2', OLD_KEY='infini-golf-meadow-range-v1';
test.use({serviceWorkers:'block',trace:'off',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
test.beforeEach(async({page,baseURL})=>{
 test.skip(!/^https:\/\/infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(baseURL||''),'Protected preview only.');
 await page.context().clearCookies({name:'cg_session'});
});
const field=(page:Page)=>page.getByTestId('range-field');
async function ready(page:Page){await page.goto('/range');await expect(field(page)).toHaveAttribute('data-camera-mode','behind-ball');await expect(field(page)).toHaveAttribute('data-camera-phase','tee');}
async function launch(page:Page){await page.getByRole('button',{name:'Aim controls',exact:true}).click();const target=RANGE_TARGETS[4];await page.getByRole('spinbutton',{name:'Direction (degrees)',exact:true}).fill(String(Math.atan2(target.x,target.y)*180/Math.PI));await page.getByRole('spinbutton',{name:'Power (%)',exact:true}).fill(String(Math.hypot(target.x,target.y)/RANGE_LIMITS.maxTotalDistance*100));await page.getByRole('button',{name:'Swing driver',exact:true}).click();}

for(const compatibility of [false,true])test(`${compatibility?'Canvas':'WebGL'} shot bounces and rolls before scoring; rolling pause and reload preserve one ball`,async({page},info)=>{
 if(compatibility)await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(this:HTMLCanvasElement,type:string,...args:any[]){if(type==='webgl'||type==='webgl2'||type==='experimental-webgl')return null;return (original as any).call(this,type,...args); } as typeof original;});
 await ready(page);await expect(field(page)).toHaveAttribute('data-renderer',compatibility?'canvas':/webgl/);
 await launch(page);await expect(field(page)).toHaveAttribute('data-ball-phase','flight');await expect(field(page)).toHaveAttribute('data-ball-phase','bounce');await expect(page.getByTestId('range-score')).toHaveText('0');
 await info.attach('bounce-'+(compatibility?'canvas':'webgl')+'-'+info.project.name,{body:await page.screenshot(),contentType:'image/png'});
 await expect(field(page)).toHaveAttribute('data-ball-phase','roll');await page.getByRole('button',{name:'Pause',exact:true}).click();
 await expect(page.getByTestId('range-score')).toHaveText('0');await expect(field(page)).toHaveAttribute('data-ball-phase','roll');
 await expect(page.getByRole('button',{name:'Resume range',exact:true})).toBeVisible(); await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
 const at=await field(page).getAttribute('data-ball-distance'),target=RANGE_TARGETS[4],expectedShot=resolveShot({angle:Math.atan2(target.x,target.y)*180/Math.PI,power:Math.hypot(target.x,target.y)/RANGE_LIMITS.maxTotalDistance*100});expect(Number(at)).toBeGreaterThanOrEqual(expectedShot.rollStartDistance-.01);expect(Number(at)).toBeLessThan(expectedShot.totalDistance);
 await page.evaluate(()=>new Promise<void>(done=>{let n=8;const frame=()=>--n?requestAnimationFrame(frame):done();requestAnimationFrame(frame);}));
 expect(await field(page).getAttribute('data-ball-distance')).toBe(at);
 await info.attach('rolling-paused-'+(compatibility?'canvas':'webgl')+'-'+info.project.name,{body:await page.screenshot(),contentType:'image/png'});
 const pending=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),KEY);expect(pending.round.commands).toHaveLength(0);expect(pending.round.pending).toBeTruthy();
 await page.reload();await expect(page.getByRole('button',{name:'Resume range',exact:true})).toBeVisible();await page.getByRole('button',{name:'Aim controls',exact:true}).click();await expect(page.getByRole('spinbutton',{name:'Direction (degrees)',exact:true})).toHaveValue(String(pending.round.pending.angle));await expect(page.getByRole('spinbutton',{name:'Power (%)',exact:true})).toHaveValue(String(pending.round.pending.power));await page.getByRole('button',{name:'Resume range',exact:true}).click();
 await expect(page.getByTestId('range-score')).toHaveText('300');await expect(page.getByTestId('range-balls')).toHaveText('9 / 10');await expect(field(page)).toHaveAttribute('data-camera-phase','tee');
 const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),KEY);expect(saved.round.commands).toEqual([pending.round.pending]);expect(saved.round.pending).toBeUndefined();
 await info.attach('settled-'+(compatibility?'canvas':'webgl')+'-'+info.project.name,{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
});

test('earlier meadow records keep their original scores and bytes; new targets are available above the green',async({page},info)=>{
 const oldShot={angle:Math.atan2(-18,55)*180/Math.PI,power:Math.hypot(-18,55)/240*100};
 const raw=JSON.stringify({version:1,best:Array(10).fill(oldShot),last:[],round:{commands:[oldShot],pending:{angle:0,power:50}}});
 await page.addInitScript(({key,raw})=>{if(!sessionStorage.getItem('old-range-seeded')){localStorage.setItem(key,raw);sessionStorage.setItem('old-range-seeded','1');}},{key:OLD_KEY,raw});
 await page.setViewportSize({width:360,height:800});await ready(page);await expect(page.getByTestId('range-score')).toHaveText('0');await expect(page.getByTestId('range-best')).toHaveText('—');await expect(page.getByText(/A wider meadow, a fresh basket/)).toBeVisible();
 const targets=page.getByRole('region',{name:'Flower targets'});await targets.scrollIntoViewIfNeeded();const area=await targets.boundingBox(),green=await field(page).boundingBox();expect(area!.y+area!.height).toBeLessThan(green!.y);
 for(const target of RANGE_TARGETS)await expect(targets.getByRole('button',{name:new RegExp(target.name)})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await info.attach('spacious-meadow-mobile',{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
 await page.getByText('Previous meadow record',{exact:true}).click();await expect(page.getByText(/Best completed basket: 600 points/)).toBeVisible();await expect(page.getByText(/60 points from 1 settled ball/)).toBeVisible();
 expect(await page.evaluate(key=>localStorage.getItem(key),OLD_KEY)).toBe(raw);
 await page.reload();await expect(page.getByTestId('range-score')).toHaveText('0');expect(await page.evaluate(key=>localStorage.getItem(key),OLD_KEY)).toBe(raw);
});
