import {expect,test,type Page} from '@playwright/test';
import {copyFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';

// Explicit capture opt-in; no automatic recordings during ordinary regressions.
test.use({trace:'off'});
for(const size of [{name:'landscape',width:1920,height:1080},{name:'portrait',width:1080,height:1620}]){
 test(`record silent real ${size.name} practice gameplay`,async({browser,baseURL},info)=>{
  test.skip(process.env.PORTAL_CAPTURE_VIDEO!=='1'||info.project.name!=='chromium','Opt-in Chromium footage capture, not a publisher-preview check.');
  test.skip(!baseURL||baseURL!==process.env.PORTAL_STANDALONE_ORIGIN,'Only the explicitly supplied standalone package host.');
  test.setTimeout(90000);
  const directory=path.resolve('docs/evidence/portal-videos');await mkdir(directory,{recursive:true});
  const context=await browser.newContext({baseURL,storageState:process.env.E2E_STORAGE_STATE,viewport:{width:size.width,height:size.height},deviceScaleFactor:1,serviceWorkers:'allow',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'},recordVideo:{dir:directory,size:{width:size.width,height:size.height}}});
  const began=Date.now(),page=await context.newPage();let gameplayStartSeconds=0;
  try{
   await page.addInitScript(()=>localStorage.removeItem('infini-golf-portal-practice-v1'));
   await page.goto(process.env.PORTAL_QA_PATH||'/portal/');await page.getByRole('button',{name:'Play now',exact:true}).click();await ready(page);await page.getByRole('button',{name:'Top-down',exact:true}).click();await page.waitForTimeout(200);gameplayStartSeconds=(Date.now()-began)/1000;const gameplayStart=Date.now();
   await pull(page,0,-412);await expect(page.getByRole('heading',{name:'Hole in one!',exact:true})).toBeVisible();await page.waitForTimeout(800);
   await page.getByRole('button',{name:'Next green',exact:true}).click();await ready(page);await page.waitForTimeout(600);await pull(page,0,-412);await expect(page.getByRole('button',{name:'Aim controls',exact:true})).toBeEnabled();await page.waitForTimeout(500);await pull(page,369,-2);await expect(page.getByRole('heading',{name:'Nicely done.',exact:true})).toBeVisible();
   await page.waitForTimeout(800);await page.getByRole('button',{name:'Next green',exact:true}).click();await ready(page);await page.waitForTimeout(Math.max(0,20500-(Date.now()-gameplayStart)));
  }finally{
   await context.close();const source=await page.video()!.path(),filename=`portal-${size.name}-source.webm`;await copyFile(source,path.join(directory,filename));
   const metadata={source:filename,width:size.width,height:size.height,gameplayStartSeconds,recordedSeconds:(Date.now()-began)/1000,sourceOrigin:baseURL,path:process.env.PORTAL_QA_PATH||'/portal/',speed:1,audio:'Playwright recording contains no audio track',method:'ordinary pointer drags in the real extracted package; no score or position injection'};
   await writeFile(path.join(directory,`portal-${size.name}-source.json`),JSON.stringify(metadata,null,2));await info.attach('video-capture-metadata',{body:JSON.stringify(metadata,null,2),contentType:'application/json'});
  }
 });
}
async function ready(page:Page){await expect(page.getByTestId('course-scene')).toHaveAttribute('data-ball-x',/^-?\d+(\.\d+)?$/);await expect(page.getByRole('button',{name:'Aim controls',exact:true})).toBeEnabled();}
async function pull(page:Page,x:number,y:number){const count=page.locator('.portal-score > span').filter({hasText:/^Strokes/}).locator('strong'),before=Number(await count.innerText()),scene=page.getByTestId('course-scene'),box=await scene.boundingBox();expect(box).toBeTruthy();const b=await scene.evaluate(el=>({x:Number((el as HTMLElement).dataset.ballX),y:Number((el as HTMLElement).dataset.ballY)})),full=Math.min(112,Math.max(72,Math.min(box!.width,box!.height)*.224)),magnitude=Math.hypot(x,y),distance=6+full*magnitude/1000,start={x:box!.x+b.x,y:box!.y+b.y};await page.mouse.move(start.x,start.y,{steps:12});await page.mouse.down();await page.mouse.move(start.x-x/magnitude*distance,start.y-y/magnitude*distance,{steps:20});await page.waitForTimeout(1100);await page.mouse.up();await expect(count).toHaveText(String(before+1));}
