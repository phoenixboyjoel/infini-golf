import {expect,test,type Page} from '@playwright/test';

test.use({serviceWorkers:'block'});

async function blockWebGL(page:Page,firstCanvasOnly=false){
 await page.addInitScript(({firstCanvasOnly})=>{
  const original=HTMLCanvasElement.prototype.getContext;let failedCanvas:HTMLCanvasElement|undefined;
  HTMLCanvasElement.prototype.getContext=function(this:HTMLCanvasElement,kind:string,...args:unknown[]){
   if(['webgl','webgl2','experimental-webgl'].includes(kind)){
    failedCanvas??=this;
    // Three probes the same failed canvas again when forming its error. All
    // requests on that canvas must fail before the factory tries a new one.
    if(!firstCanvasOnly||this===failedCanvas)return null;
   }
   return Reflect.apply(original,this,[kind,...args]);
  } as typeof original;
 },{firstCanvasOnly});
}
async function ready(page:Page,mode:'webgl'|'compatible-webgl'|'canvas'){
 await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();
 await expect(page.locator('.course-scene')).toHaveAttribute('data-renderer',mode);
 await expect(page.locator('.scene-status')).toHaveCount(0);
}
async function controls(page:Page){
 if(!await page.getByLabel('Aim degrees',{exact:true}).isVisible())await page.getByRole('button',{name:'Aim controls',exact:true}).click();
 await expect(page.getByRole('button',{name:'Shoot',exact:true})).toBeEnabled();
}
async function shoot(page:Page,angle:number,power:number){
 await controls(page);
 await page.getByLabel('Aim degrees',{exact:true}).fill(String(angle));
 await page.getByLabel('Power percent',{exact:true}).fill(String(power));
 await page.getByRole('button',{name:'Shoot',exact:true}).click();
}
async function hasCanvasDrawing(page:Page){
 await expect.poll(()=>page.locator('.course-scene canvas').evaluate((canvas:HTMLCanvasElement)=>{
  const context=canvas.getContext('2d');if(!context||!canvas.width||!canvas.height)return false;
  const data=context.getImageData(0,0,canvas.width,canvas.height).data;
  for(let i=3;i<data.length;i+=4)if(data[i]>0)return true;
  return false;
 })).toBe(true);
}

test('reported Garden Door link verifies a clear even when WebGL is completely unavailable',async({page},info)=>{
 await blockWebGL(page);
 await page.goto(process.env.E2E_REPORTED_COURSE_PATH||'/h/garden-door?v=2');
 await ready(page,'canvas');
 await expect(page.getByRole('heading',{name:'Garden Door gentle',exact:true})).toBeVisible();
 await expect(page.locator('.course-scene')).toContainText('Compatibility view');
 await hasCanvasDrawing(page);
 await page.getByRole('button',{name:'Rotate view right',exact:true}).click();
 await expect(page.locator('.course-scene')).toHaveAttribute('data-camera-rotation','45');
 await page.getByRole('button',{name:'Rotate view left',exact:true}).click();
 await expect(page.locator('.course-scene')).toHaveAttribute('data-camera-rotation','0');
 await page.screenshot({path:info.outputPath('reported-course-compatible.png'),fullPage:true});
 const verified=page.waitForResponse(r=>r.url().endsWith('/api/attempts/finish')&&r.request().method()==='POST');
 await shoot(page,-90,41.2);
 const response=await verified;expect(response.ok()).toBe(true);
 expect(await response.json()).toMatchObject({completed:true,strokes:1,penalties:0});
 await expect(page.locator('.reward-row')).toContainText('Verified');
 await page.screenshot({path:info.outputPath('reported-course-verified.png'),fullPage:true});
});

test('blocked WebGL still clears a real hole and opens a usable Canvas course builder',async({page},info)=>{
 await blockWebGL(page);
 await page.goto('/h/hello-cup?v=2');await ready(page,'canvas');
 await expect(page.locator('.course-scene')).toContainText('Compatibility view');
 await hasCanvasDrawing(page);
 // Existing authored Hello, Cup v2 proof, entered through the ordinary controls.
 const verified=page.waitForResponse(r=>r.url().endsWith('/api/attempts/finish')&&r.request().method()==='POST');
 await shoot(page,-90,41.2);
 const response=await verified;expect(response.ok()).toBe(true);expect(await response.json()).toMatchObject({completed:true,strokes:1,penalties:0});
 await expect(page.locator('.reward-row')).toContainText('Verified');
 await page.screenshot({path:info.outputPath('canvas-verified-clear.png'),fullPage:true});
 await page.getByRole('button',{name:'Build with earned pieces',exact:true}).click();
 await expect(page.getByRole('region',{name:'Course builder'})).toBeVisible();
 await expect(page.getByRole('img',{name:/Course builder canvas/})).toBeVisible();
 await expect(page.locator('.course-scene')).toHaveAttribute('data-renderer','canvas');
 await expect(page.locator('.scene-status')).toHaveCount(0);await hasCanvasDrawing(page);
 await expect(page.getByLabel('Hole title',{exact:true})).toBeEditable();
 await expect(page.getByRole('button',{name:'Test from tee',exact:true})).toBeEnabled();
 await page.screenshot({path:info.outputPath('canvas-course-builder.png'),fullPage:true});
});

test('a failed first GPU canvas retries with reduced settings and still verifies a clear',async({page})=>{
 await blockWebGL(page,true);
 await page.goto('/h/hello-cup?v=2');await ready(page,'compatible-webgl');
 await shoot(page,-90,41.2);
 await expect(page.locator('.reward-row')).toContainText('Verified');
});

test('GPU context loss swaps to Canvas while preserving the current ball, strokes, and verified replay',async({page},info)=>{
 let starts=0;page.on('request',request=>{if(request.method()==='POST'&&request.url().endsWith('/api/attempts/start'))starts++;});
 await page.goto('/h/hello-cup?v=2');await ready(page,'webgl');
 await shoot(page,0,12);await expect(page.getByTestId('strokes')).toHaveText('1 / 12');
 await expect(page.getByRole('button',{name:'Shoot',exact:true})).toBeEnabled();
 const before=await page.locator('.course-scene').evaluate(element=>({x:Number((element as HTMLElement).dataset.ballX),y:Number((element as HTMLElement).dataset.ballY)}));
 expect(Number.isFinite(before.x)&&Number.isFinite(before.y)).toBe(true);
 const lostCanvas=await page.locator('.course-scene canvas').elementHandle();expect(lostCanvas).not.toBeNull();
 await lostCanvas!.evaluate(canvas=>canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true})));
 await expect(page.locator('.course-scene')).toHaveAttribute('data-renderer','canvas');
 await expect(page.getByTestId('strokes')).toHaveText('1 / 12');
 await expect(page.locator('.course-scene')).toContainText('Compatibility view');
 expect(await lostCanvas!.evaluate(canvas=>canvas.isConnected)).toBe(false);
 await hasCanvasDrawing(page);
 const after=await page.locator('.course-scene').evaluate(element=>({x:Number((element as HTMLElement).dataset.ballX),y:Number((element as HTMLElement).dataset.ballY)}));
 expect(Math.abs(after.x-before.x)).toBeLessThan(1);expect(Math.abs(after.y-before.y)).toBeLessThan(1);expect(starts).toBe(1);
 // Returning to the first shot's origin costs a penalty; a new simulation would
 // lose that first shot and could not verify this three-stroke replay.
 // Context recovery cancels the active aim, including closing its controls.
 await controls(page);
 await page.getByRole('button',{name:'Reset ball +1',exact:true}).click();await expect(page.getByTestId('strokes')).toHaveText('2 / 12');
 const verified=page.waitForResponse(r=>r.url().endsWith('/api/attempts/finish')&&r.request().method()==='POST');
 await shoot(page,-90,41.2);
 const response=await verified;expect(response.ok()).toBe(true);expect(await response.json()).toMatchObject({completed:true,strokes:3,penalties:1});
 expect(response.request().postDataJSON().replay.commands.map((command:{type:string})=>command.type)).toEqual(['shot','reset','shot']);
 await expect(page.locator('.reward-row')).toContainText('Verified');
 await page.screenshot({path:info.outputPath('context-loss-preserved-round.png'),fullPage:true});
});
