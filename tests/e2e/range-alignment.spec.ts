import {expect,test,type Page} from '@playwright/test';
import {RANGE_TARGETS,resolveShot,type RangeCommand} from '../../apps/web/src/range-model';

// Device-local practice only. The protected preview supplies its own bypass
// cookie; these tests never visit production or write a competitive result.
const KEY='infini-golf-meadow-range-v2';
type SavedBasket={version:2;best:RangeCommand[];last:RangeCommand[];round:{commands:RangeCommand[];pending?:RangeCommand}};
test.use({serviceWorkers:'block',trace:'off',screenshot:'off',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
test.beforeEach(async({page,baseURL})=>{
 test.skip(!/^https:\/\/infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(baseURL||''),'Only the isolated protected preview.');
 await page.context().clearCookies({name:'cg_session'});
 await page.addInitScript(key=>{if(!sessionStorage.getItem('range-alignment-started')){localStorage.removeItem(key);sessionStorage.setItem('range-alignment-started','1');}},KEY);
});

const field=(page:Page)=>page.getByTestId('range-field');
async function basket(page:Page):Promise<SavedBasket>{return page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),KEY);}
async function ready(page:Page){
 await expect(page.getByRole('heading',{name:'Meadow Range',exact:false})).toBeVisible();
 await expect(field(page)).toHaveAttribute('data-renderer',/^(webgl|compatible-webgl|canvas)$/);
 await expect(field(page).locator('canvas')).toHaveCount(1);
 await expect(field(page)).toHaveAttribute('data-ball-x',/^-?\d+(\.\d+)?$/);
 await expect(field(page)).toHaveAttribute('data-flight','ready');
}
async function aimControls(page:Page){const toggle=page.getByRole('button',{name:'Aim controls',exact:true});if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();await expect(toggle).toHaveAttribute('aria-expanded','true');}
async function ball(page:Page){
 await field(page).scrollIntoViewIfNeeded();
 await expect(field(page)).toHaveAttribute('data-camera-phase',/^(tee|overview)$/);
 // Camera changes publish projected coordinates on the next render. Wait for
 // that render boundary, not a fixed delay or a test-only projection override.
 await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 const box=await field(page).boundingBox();expect(box).not.toBeNull();
 const x=Number(await field(page).getAttribute('data-ball-x')),y=Number(await field(page).getAttribute('data-ball-y'));
 expect(Number.isFinite(x)&&Number.isFinite(y)).toBe(true);expect(x).toBeGreaterThan(0);expect(x).toBeLessThan(box!.width);expect(y).toBeGreaterThan(0);expect(y).toBeLessThan(box!.height);
 return {x:Math.round(box!.x+x),y:Math.round(box!.y+y),localX:x,localY:y,box:box!,full:Math.min(112,Math.max(72,Math.min(box!.width,box!.height)*.224))};
}
async function pullDirection(page:Page){
 // Use the projected downrange axis. This remains a real pointer drag and
 // avoids baking the old overhead camera geometry into the acceptance test.
 const x=Number(await field(page).getAttribute('data-pull-x')),y=Number(await field(page).getAttribute('data-pull-y'));
 expect(Math.hypot(x,y)).toBeCloseTo(1,3);return {x,y};
}
async function pull(page:Page,percent:number){
 const at=await ball(page),distance=Math.round(6+at.full*percent/100),direction=await pullDirection(page);
 await page.mouse.move(at.x,at.y);await page.mouse.down();await page.mouse.move(Math.round(at.x+direction.x*distance),Math.round(at.y+direction.y*distance),{steps:8});
 await expect.poll(async()=>Math.abs(Number(await field(page).getAttribute('data-aim-power'))-Math.min(100,percent))).toBeLessThanOrEqual(2);
 return at;
}
async function noShot(page:Page,count=0){
 await expect(field(page)).toHaveAttribute('data-flight','ready');
 await expect(page.getByTestId('range-balls')).toHaveText(`${10-count} / 10`);
 const saved=await basket(page);expect(saved.round.commands).toHaveLength(count);expect(saved.round.pending).toBeUndefined();
}
async function landed(page:Page,count:number){
 await expect.poll(async()=>(await basket(page)).round.commands.length).toBe(count);
 await expect(field(page)).toHaveAttribute('data-flight','ready');
 const saved=await basket(page);expect(saved.round.pending).toBeUndefined();
 await expect(page.getByTestId('range-balls')).toHaveText(`${10-count} / 10`);
 const points=saved.round.commands.reduce((sum,command)=>sum+resolveShot(command).score.points,0);
 await expect(page.getByTestId('range-score')).toHaveText(points.toLocaleString('en-US'));
 return saved;
}
async function keyboardClick(page:Page,name:string){const button=page.getByRole('button',{name,exact:true});await button.focus();await button.press('Enter');}
const targetShot=(index:number):RangeCommand=>{const target=RANGE_TARGETS[index];return {angle:Math.atan2(target.x,target.y)*180/Math.PI,power:Math.hypot(target.x,target.y)/335*100};};

test('normal and rotated camera pulls each record one real shot; camera tools keep power predictable',async({page},info)=>{
 await page.goto('/range');await ready(page);await expect(page.getByRole('button',{name:'Aim controls',exact:true})).toHaveAttribute('aria-expanded','false');
 await pull(page,55);const firstPower=Number(await field(page).getAttribute('data-aim-power'));await page.mouse.up();const first=await landed(page,1);expect(Math.round(first.round.commands[0].power)).toBe(firstPower);expect(Math.abs(first.round.commands[0].angle)).toBeLessThanOrEqual(2);
 const rotation=await field(page).getAttribute('data-camera-rotation');await page.getByRole('button',{name:'Rotate view right',exact:true}).click();await expect(field(page)).not.toHaveAttribute('data-camera-rotation',rotation!);
 await pull(page,55);const rotatedPower=Number(await field(page).getAttribute('data-aim-power'));expect(Math.abs(rotatedPower-firstPower)).toBeLessThanOrEqual(1);await page.mouse.up();const second=await landed(page,2);expect(second.round.commands[0]).toEqual(first.round.commands[0]);expect(Math.abs(second.round.commands[1].angle)).toBeLessThanOrEqual(2);
 for(const camera of ['Zoom in','Overview','Zoom out','Behind ball','Rotate view left']){
  await page.getByRole('button',{name:camera,exact:true}).click();await pull(page,55);expect(Math.abs(Number(await field(page).getAttribute('data-aim-power'))-firstPower)).toBeLessThanOrEqual(1);await page.keyboard.press('Escape');await page.mouse.up();await noShot(page,2);
 }
 await page.getByRole('button',{name:'Find ball',exact:true}).click();await ball(page);await info.attach('range-aligned-desktop',{body:await page.screenshot(),contentType:'image/png'});
 await page.reload();await ready(page);expect((await basket(page)).round.commands).toEqual(second.round.commands);await noShot(page,2);
});

test('dead zone, Escape, Cancel aim, blur and sharing interrupt held pulls without spending a ball',async({page})=>{
 await page.goto('/range');await ready(page);
 let at=await ball(page);await page.mouse.move(at.x+8,at.y-4);await page.mouse.down();await page.mouse.up();await noShot(page);
 at=await ball(page);await page.mouse.move(at.x,at.y);await page.mouse.down();await page.mouse.move(at.x+4,at.y);await page.mouse.up();await noShot(page);
 at=await ball(page);const direction=await pullDirection(page);await page.mouse.move(at.x,at.y);await page.mouse.down();await page.mouse.move(Math.round(at.x-direction.x*75),Math.round(at.y-direction.y*75),{steps:8});await expect(field(page)).toHaveAttribute('data-aim-valid','false');await expect(field(page)).toHaveAttribute('data-aim-power','0');await page.mouse.up();await noShot(page);
 await pull(page,65);await page.keyboard.press('Escape');await page.mouse.up();await noShot(page);
 await pull(page,65);await keyboardClick(page,'Cancel aim');await page.mouse.up();await noShot(page);
 await pull(page,65);await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await page.mouse.up();await noShot(page);
 await pull(page,65);await keyboardClick(page,'Pause');await expect(page.getByRole('button',{name:'Resume range',exact:true})).toBeVisible();await page.mouse.up();await noShot(page);await page.getByRole('button',{name:'Resume range',exact:true}).click();await noShot(page);
 // Opening a real modal while the pointer is captured must cancel the drag;
 // dismissing it must never resume or fire the interrupted gesture.
 await pull(page,65);await keyboardClick(page,'Share range');const share=page.getByRole('dialog',{name:'Share Meadow Range',exact:true});await expect(share).toBeVisible();await page.mouse.up();await expect(page.getByTestId('range-balls')).toHaveText('10 / 10');await page.keyboard.press('Escape');await expect(share).toHaveCount(0);await noShot(page);
 await pull(page,65);await page.mouse.up();await landed(page,1);
});

test('360px pull shows high-power feedback without overflow and touch cancellation remains free',async({page},info)=>{
 await page.setViewportSize({width:360,height:800});await page.goto('/range');await ready(page);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await pull(page,88);await expect(field(page)).toHaveAttribute('data-aim-power',/^(8[6-9]|90)$/);const bubble=page.getByRole('meter',{name:'Shot power',exact:true});await expect(bubble).toBeVisible();await expect(bubble).toHaveAttribute('data-warning','true');await expect(bubble).toHaveAttribute('aria-valuenow',await field(page).getAttribute('data-aim-power') as string);await expect(bubble).toBeInViewport({ratio:1});
 await info.attach('range-aligned-mobile-high-power',{body:await page.screenshot(),contentType:'image/png'});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.keyboard.press('Escape');await page.mouse.up();await expect(bubble).toBeHidden();await noShot(page);
 if(info.project.name==='chromium'){
  // Native touch delivery is Chromium-specific. The same 360px trusted mouse
  // pull is exercised by both engines; this is not a physical-phone claim.
  const at=await ball(page),direction=await pullDirection(page),distance=Math.round(6+at.full*.88),cdp=await page.context().newCDPSession(page),point={x:at.x,y:at.y,id:1,radiusX:5,radiusY:5};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...point,x:Math.round(point.x+direction.x*distance),y:Math.round(point.y+direction.y*distance)}]});await expect.poll(async()=>Math.abs(Number(await field(page).getAttribute('data-aim-power'))-88)).toBeLessThanOrEqual(2);await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});await noShot(page);
  // A second finger changes a held aim into a pinch. Cancelling the shot must
  // preserve both touches long enough to zoom, and releasing either must not
  // fire the discarded shot. Measure actual projected label/ball geometry.
  // The higher view puts distant Poppy behind the camera toolbar. Use the
  // unobstructed near target to measure the same real pinch projection change.
  const label=field(page).getByRole('button',{name:'Aim toward Clover, 20 to 60 points',exact:true});await expect(label).toBeVisible();
  const labelDistance=()=>label.evaluate(element=>{const host=element.closest('[data-testid="range-field"]') as HTMLElement,labelBox=element.getBoundingClientRect(),box=host.getBoundingClientRect();return Math.hypot(labelBox.x+labelBox.width/2-box.x-Number(host.dataset.ballX),labelBox.y+labelBox.height/2-box.y-Number(host.dataset.ballY));});
  const before=await labelDistance(),cameraBefore=Number(await field(page).getAttribute('data-camera-z')),halfDistance=Math.round(6+at.full*.5),first={...point,x:Math.round(point.x+direction.x*halfDistance),y:Math.round(point.y+direction.y*halfDistance)},second={...point,id:2,x:Math.round(Math.min(at.box.x+at.box.width-25,at.x+65)),y:first.y};
  expect(await page.evaluate(({x,y})=>!document.elementFromPoint(x,y)?.closest('button'),second),'Second finger starts on meadow, clear of target and camera buttons.').toBe(true);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[first]});await expect.poll(async()=>Math.abs(Number(await field(page).getAttribute('data-aim-power'))-50)).toBeLessThanOrEqual(2);await expect(bubble).toBeVisible();
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[first,second]});await expect(bubble).toBeHidden();
  const center={x:(first.x+second.x)/2,y:(first.y+second.y)/2},spread=(finger:typeof first)=>({...finger,x:Math.round(center.x+(finger.x-center.x)*1.5),y:Math.round(center.y+(finger.y-center.y)*1.5)});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[spread(first),spread(second)]});
  // Perspective zoom moves the camera closer. Distant label spacing does not
  // grow uniformly as it did in the old orthographic view. Verify the actual
  // camera travel and a rendered projection change, not that obsolete ratio.
  await expect.poll(async()=>Number(await field(page).getAttribute('data-camera-z'))).toBeLessThan(cameraBefore*.75);
  await expect.poll(async()=>Math.abs(await labelDistance()-before)).toBeGreaterThan(1);
  const after=await labelDistance(),cameraAfter=Number(await field(page).getAttribute('data-camera-z'));await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await noShot(page);await expect(bubble).toBeHidden();await info.attach('range-native-pinch-geometry',{body:JSON.stringify({before,after,cameraBefore,cameraAfter,cameraDistanceRatio:cameraAfter/cameraBefore,ballsRemaining:10},null,2),contentType:'application/json'});await cdp.detach();
 }
 await pull(page,125);await expect(field(page)).toHaveAttribute('data-aim-power','100');await page.mouse.up();const saved=await landed(page,1);expect(saved.round.commands[0].power).toBe(100);
 await aimControls(page);await expect(page.getByRole('spinbutton',{name:'Power (%)',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Swing driver',exact:true})).toBeEnabled();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('denied WebGL retains real fallback aiming, camera controls and target scoring',async({page},info)=>{
 await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(this:HTMLCanvasElement,type:string,...args:unknown[]){if(type==='webgl'||type==='webgl2'||type==='experimental-webgl')return null;return Reflect.apply(original,this,[type,...args]);} as typeof original;});
 await page.goto('/range');await ready(page);await expect(field(page)).toHaveAttribute('data-renderer','canvas');
 await info.attach('range-behind-ball-canvas',{body:await page.screenshot(),contentType:'image/png'});
 await page.getByRole('button',{name:'Rotate view right',exact:true}).click();await page.getByRole('button',{name:'Overview',exact:true}).click();await page.getByRole('button',{name:'Zoom in',exact:true}).click();
 await pull(page,50);await page.mouse.up();await landed(page,1);
 await aimControls(page);const target=targetShot(0);await page.getByRole('spinbutton',{name:'Direction (degrees)',exact:true}).fill(String(target.angle));await page.getByRole('spinbutton',{name:'Power (%)',exact:true}).fill(String(target.power));await page.getByRole('button',{name:'Swing driver',exact:true}).click();const saved=await landed(page,2);expect(resolveShot(saved.round.commands[1]).score.points).toBe(60);
 await info.attach('range-aligned-canvas-fallback',{body:await page.screenshot(),contentType:'image/png'});await page.reload();await ready(page);await expect(field(page)).toHaveAttribute('data-renderer','canvas');expect((await basket(page)).round.commands).toEqual(saved.round.commands);
});

test('an existing current-layout basket survives renderer context loss and appends only the next shot',async({page},info)=>{
 const completed=Array.from({length:10},(_,index)=>targetShot(index%5)),legacy:SavedBasket={version:2,best:completed,last:completed,round:{commands:[targetShot(0)]}};
 // This is the existing public save format, containing commands only. Scores
 // are recomputed by the app under the current-layout model.
 await page.addInitScript(({key,value})=>{if(!sessionStorage.getItem('range-legacy-seeded')){localStorage.setItem(key,JSON.stringify(value));sessionStorage.setItem('range-legacy-seeded','1');sessionStorage.setItem('range-alignment-started','1');}},{key:KEY,value:legacy});
 await page.goto('/range');await ready(page);await expect(page.getByTestId('range-score')).toHaveText('60');await expect(page.getByTestId('range-best')).toHaveText('1,680');await noShot(page,1);expect(await basket(page)).toEqual(legacy);
 const initial=await field(page).getAttribute('data-renderer');expect(initial,'The ordinary preview must exercise WebGL before the injected context-loss event.').toMatch(/^(webgl|compatible-webgl)$/);
 await pull(page,60);await field(page).locator('canvas').evaluate(canvas=>canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true})));await expect(field(page)).toHaveAttribute('data-renderer','canvas');await page.mouse.up();await noShot(page,1);expect(await basket(page)).toEqual(legacy);
 await pull(page,60);await page.mouse.up();const saved=await landed(page,2);expect(saved.version).toBe(2);expect(saved.round.commands[0]).toEqual(legacy.round.commands[0]);expect(saved.best).toEqual(completed);expect(saved.last).toEqual(completed);
 await info.attach('range-context-loss-recovery',{body:JSON.stringify({initialRenderer:initial,recoveredRenderer:await field(page).getAttribute('data-renderer'),preservedCommands:legacy.round.commands,newCommands:saved.round.commands},null,2),contentType:'application/json'});
 await page.reload();await ready(page);expect(await basket(page)).toEqual(saved);await expect(page.getByTestId('range-best')).toHaveText('1,680');
});
