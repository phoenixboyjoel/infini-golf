import {expect,test,type Locator,type Page} from '@playwright/test';

const origin=process.env.E2E_ORIGIN||'http://127.0.0.1:3100';
const meter=(page:Page)=>page.getByRole('meter',{name:'Shot power',exact:true});
const strokes=(page:Page)=>page.getByTestId('strokes');
async function ready(page:Page){
 await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();
 await expect(page.locator('.profile-chip')).toContainText('LEVEL');
 await expect(page.locator('.scene-status')).toHaveCount(0);
 await expect(page.getByTestId('course-scene')).toHaveAttribute('data-ball-x',/^-?\d+(\.\d+)?$/);
 await expect(strokes(page)).toHaveText('0 / 12');
}
async function ball(page:Page){
 const scene=page.getByTestId('course-scene');await scene.scrollIntoViewIfNeeded();
 const b=await scene.boundingBox();expect(b).toBeTruthy();
 const x=Number(await scene.getAttribute('data-ball-x')),y=Number(await scene.getAttribute('data-ball-y'));
 expect(Number.isFinite(x)&&Number.isFinite(y)).toBe(true);
 expect(x).toBeGreaterThan(0);expect(x).toBeLessThan(b!.width);expect(y).toBeGreaterThan(0);expect(y).toBeLessThan(b!.height);
 return {x:b!.x+x,y:b!.y+y,localX:x,localY:y,box:b!,full:Math.min(112,Math.max(72,Math.min(b!.width,b!.height)*.224))};
}
async function powerIs(hud:Locator,expected:number){
 await expect(hud).toBeVisible();
 await expect.poll(async()=>Math.abs(Number(await hud.getAttribute('data-power'))-expected)).toBeLessThanOrEqual(2);
 const power=Number(await hud.getAttribute('data-power'));expect(Number.isInteger(power)).toBe(true);expect(power).toBeGreaterThanOrEqual(0);expect(power).toBeLessThanOrEqual(100);
 await expect(hud).toHaveAttribute('aria-valuenow',String(power));
 await expect(hud).toHaveAttribute('data-warning',String(power>75));
 return power;
}
async function meterOutsideCanvas(page:Page){
 const b=await ball(page),m=await meter(page).boundingBox();expect(m).toBeTruthy();
 const separate=m!.x+m!.width<=b.box.x+1||m!.y>=b.box.y+b.box.height-1;
 expect(separate,'the entire power meter must stay outside the aiming canvas').toBe(true);
 expect(m!.x).toBeGreaterThanOrEqual(0);expect(m!.x+m!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
}
async function resumeIfPaused(page:Page){const resume=page.getByRole('button',{name:'Resume',exact:true});if(await resume.isVisible())await resume.click();}
async function cancelMouse(page:Page){await page.keyboard.press('Escape');await page.mouse.up();await expect(meter(page)).toHaveAttribute('data-active','false');await expect(page.getByRole('button',{name:'Resume',exact:true})).toHaveCount(0);}
async function noShot(page:Page){
 // onState publishes at 90 ms; allow two UI updates to expose a delayed misfire.
 await page.waitForTimeout(200);await expect(strokes(page)).toHaveText('0 / 12');
}
async function startPull(page:Page,percent:number,offCenter=0){
 const b=await ball(page),sign=b.localX<b.box.width/2?1:-1;
 // Integer screen coordinates keep the requested displacement identical in engines
 // that quantize pointer positions; the ball center can fall between pixels.
 const x=Math.round(b.x),y=Math.round(b.y+offCenter),distance=Math.round(6+b.full*percent/100);
 await page.mouse.move(x,y);await page.mouse.down();
 await page.mouse.move(x+sign*distance,y,{steps:8});
 return b;
}

for(const viewport of [{width:1366,height:768},{width:360,height:800}]){
 test(`${viewport.width}px pointer aiming: off-center grab, dead zone, warning, clamp, cancel and real shot`,async({page},info)=>{
  await page.setViewportSize(viewport);await page.goto('/h/hello-cup?v=1');await ready(page);
  let b=await ball(page);await page.mouse.move(b.x+12,b.y-8);await page.mouse.down();await page.mouse.up();await noShot(page);
  b=await ball(page);await page.mouse.move(b.x,b.y);await page.mouse.down();await page.mouse.move(b.x+4,b.y);await page.mouse.up();await noShot(page);

  await startPull(page,82,8);await powerIs(meter(page),82);await meterOutsideCanvas(page);
  await info.attach(`warning-hud-${viewport.width}`,{body:await page.screenshot({path:`docs/evidence/aiming-${info.project.name}-${viewport.width}-82.png`}),contentType:'image/png'});
  await cancelMouse(page);await noShot(page);

  await startPull(page,125);await powerIs(meter(page),100);await meterOutsideCanvas(page);
  await info.attach(`full-power-hud-${viewport.width}`,{body:await page.screenshot({path:`docs/evidence/aiming-${info.project.name}-${viewport.width}-100.png`}),contentType:'image/png'});
  await page.mouse.up();await expect(strokes(page)).toHaveText('1 / 12');await expect(meter(page)).toBeHidden();
 });

 test(`${viewport.width}px equal screen pulls keep power across zoom and camera changes`,async({page},info)=>{
  await page.setViewportSize(viewport);await page.goto('/h/hello-cup?v=1');await ready(page);
  const powers:number[]=[];
  for(const view of ['angled','zoomed','top-down']){
   if(view==='zoomed')await page.getByRole('button',{name:'Zoom in',exact:true}).click();
   if(view==='top-down')await page.getByRole('button',{name:'Top-down view',exact:true}).click();
   await startPull(page,55);powers.push(await powerIs(meter(page),55));await meterOutsideCanvas(page);await cancelMouse(page);await noShot(page);
  }
  expect(Math.max(...powers)-Math.min(...powers)).toBeLessThanOrEqual(1);
  await info.attach('camera-power-consistency',{body:JSON.stringify({viewport,powers,cameras:['angled','zoomed','top-down']},null,2),contentType:'application/json'});
 });
}

test('360px native touch drag shows separate warning and touch cancel never shoots',async({browser},info)=>{
 test.skip(info.project.name!=='chromium','Native touch move/cancel dispatch uses Chromium CDP. Both engines also run trusted pointer tests at 360 px.');
 const context=await browser.newContext({baseURL:origin,viewport:{width:360,height:800},hasTouch:true}),page=await context.newPage();
 try{
  await page.goto('/h/hello-cup?v=1');await ready(page);const b=await ball(page),sign=b.localX<b.box.width/2?1:-1,cdp=await context.newCDPSession(page);
  const start={x:b.x,y:b.y+8,id:1,radiusX:5,radiusY:5},end={...start,x:start.x+sign*(6+b.full*.9)};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[end]});
  await powerIs(meter(page),90);await meterOutsideCanvas(page);await info.attach('native-touch-warning',{body:await page.screenshot({path:`docs/evidence/aiming-${info.project.name}-360-touch-90.png`}),contentType:'image/png'});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});await expect(meter(page)).toHaveAttribute('data-active','false');await expect(meter(page)).toHaveAttribute('data-power','0');await noShot(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[end]});await powerIs(meter(page),90);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await expect(strokes(page)).toHaveText('1 / 12');await expect(meter(page)).toBeHidden();
 }finally{await context.close();}
});

for(const viewport of [{width:1366,height:768},{width:360,height:800}]){
 test(viewport.width+'px release over Cancel shot and numeric cancel preserve stroke count',async({page})=>{
  await page.setViewportSize(viewport);await page.goto('/h/hello-cup?v=2');await ready(page);
  await startPull(page,60);const cancel=page.getByRole('button',{name:'Cancel shot',exact:true});await expect(cancel).toBeEnabled();
  const rect=await cancel.boundingBox();expect(rect).toBeTruthy();await page.mouse.move(rect!.x+rect!.width/2,rect!.y+rect!.height/2,{steps:8});await page.mouse.up();
  await expect(cancel).toBeDisabled();await expect(meter(page)).toHaveAttribute('data-active','false');await noShot(page);
  await page.getByRole('button',{name:'Aim controls',exact:true}).click();await page.getByLabel('Power percent',{exact:true}).fill('90');await powerIs(meter(page),90);await cancel.click();await noShot(page);await expect(cancel).toBeDisabled();
  await page.getByRole('button',{name:'Aim controls',exact:true}).click();await page.getByLabel('Power percent',{exact:true}).fill('60');await page.keyboard.press('Escape');await expect(cancel).toBeDisabled();await noShot(page);await expect(page.getByRole('button',{name:'Resume',exact:true})).toHaveCount(0);
 });
}

test('large course pans with empty-green drag, zooms, and Find ball restores the tee',async({page},info)=>{
 await page.goto('/h/catnap-meadows?v=1');await ready(page);const initial=await ball(page);
 await page.getByRole('img',{name:/Miniature golf course/}).focus();await page.keyboard.press('d');await page.keyboard.press('d');
 await expect.poll(async()=>Math.abs((await ball(page)).x-initial.x)).toBeGreaterThan(30);await noShot(page);
 await page.getByRole('button',{name:'Find ball',exact:true}).click();await expect.poll(async()=>Math.abs((await ball(page)).x-initial.x)).toBeLessThan(2);
 const b=await ball(page),x=b.box.x+b.box.width*.8,y=b.box.y+b.box.height*.35;await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-90,y+15,{steps:8});await page.mouse.up();await noShot(page);
 await page.getByRole('button',{name:'Find ball',exact:true}).click();await expect.poll(async()=>Math.abs((await ball(page)).x-initial.x)).toBeLessThan(2);
 await info.attach('large-green-pan',{body:await page.screenshot({path:'docs/evidence/expansion-pan-'+info.project.name+'.png'}),contentType:'image/png'});
});
