import {expect,test,type Page} from '@playwright/test';
import type {DailyCourseView,Replay} from '@infini-golf/shared';
import {generateDailySolutions} from '../../packages/content/src/daily-proofs';

// Fault injection must reach page routes; an installed worker can bypass them.
// The separate recovery suite covers normal service-worker behavior.
test.use({serviceWorkers:'block'});

async function ready(page:Page){await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();await expect(page.locator('.scene-status')).toHaveCount(0);}
async function start(page:Page){
 await page.goto('/daily');await expect(page.locator('.daily-course-copy h2')).toBeVisible();
 const daily:DailyCourseView=await(await page.request.get('/api/daily')).json(),proofs=await generateDailySolutions(daily.date);
 await page.getByRole('button',{name:'Start today’s course',exact:true}).click();await ready(page);
 return {daily,commands:proofs[daily.holes[0].id].commands,run:new URL(page.url()).searchParams.get('run')!};
}
async function shoot(page:Page,command:Replay['commands'][number]){
 if(!await page.getByLabel('Aim degrees',{exact:true}).isVisible())await page.getByRole('button',{name:'Aim controls',exact:true}).click();
 await expect(page.getByRole('button',{name:'Shoot',exact:true})).toBeEnabled();
 await page.getByLabel('Aim degrees',{exact:true}).fill(String(Math.atan2(command.y,command.x)*180/Math.PI));
 await page.getByLabel('Power percent',{exact:true}).fill(String(Math.hypot(command.x,command.y)/10));
 await page.getByRole('button',{name:'Shoot',exact:true}).click();
}

test('a late save from an abandoned run cannot freeze the new daily round',async({page})=>{
 const {commands,run}=await start(page);let release!:()=>void,entered!:()=>void;
 const held=new Promise<void>(resolve=>{release=resolve;}),arrived=new Promise<void>(resolve=>{entered=resolve;});
 let first=true;
 await page.route('**/api/daily/runs/*/checkpoint',async route=>{
  if(first&&route.request().url().includes(run)){first=false;entered();await held;}
  await route.continue();
 });
 try{
  await shoot(page,commands[0]);await arrived;await expect(page.locator('.daily-saving')).toBeVisible();
  await page.getByRole('button',{name:'Restart hole',exact:true}).click();
  await page.getByRole('button',{name:'Start new daily round',exact:true}).click();
  await expect(page).not.toHaveURL(new RegExp('run='+run));await ready(page);
  const refused=page.waitForResponse(r=>r.url().includes(run+'/checkpoint'));release();expect((await refused).status()).toBe(409);
  await expect(page.locator('.daily-error')).toHaveCount(0);await expect(page.locator('.daily-saving')).toHaveCount(0);
  const saved=page.waitForResponse(r=>r.url().includes('/checkpoint')&&!r.url().includes(run));await shoot(page,commands[0]);expect((await saved).ok()).toBe(true);
  await expect(page.locator('.daily-saving')).toHaveCount(0);await expect(page.locator('.daily-error')).toHaveCount(0);await expect(page.getByTestId('strokes')).toHaveText('1 / 12');
 }finally{release();}
});

test('a failed putt save blocks more input and retries the retained shot',async({page})=>{
 const {commands,run}=await start(page);let first=true;
 await page.route('**/api/daily/runs/*/checkpoint',async route=>{if(first){first=false;await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Temporary connection failure'})});}else await route.continue();});
 await shoot(page,commands[0]);await expect(page.locator('.daily-error')).toContainText('Your ball is kept here');
 await expect(page.getByRole('button',{name:'Shoot',exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'Reset ball +1',exact:true})).toBeDisabled();
 const saved=page.waitForResponse(r=>r.url().includes(run+'/checkpoint'));await page.getByRole('button',{name:'Retry saving putt',exact:true}).click();expect((await saved).ok()).toBe(true);
 await expect(page.locator('.daily-error')).toHaveCount(0);await expect(page.locator('.daily-saving')).toHaveCount(0);await expect(page.getByTestId('strokes')).toHaveText('1 / 12');
 const resuming=page.waitForResponse(r=>r.url().endsWith('/api/attempts/start')&&r.request().method()==='POST');await page.reload();expect((await(await resuming).json()).resumeReplay.commands).toHaveLength(1);await ready(page);await expect(page.getByTestId('strokes')).toHaveText('1 / 12');
});

test('the ball keeps rolling while a slow checkpoint blocks only the next shot',async({page})=>{
 const {commands}=await start(page);let release!:()=>void,entered!:()=>void;
 const held=new Promise<void>(resolve=>{release=resolve;}),arrived=new Promise<void>(resolve=>{entered=resolve;});let first=true;
 await page.route('**/api/daily/runs/*/checkpoint',async route=>{if(first){first=false;entered();await held;}await route.continue();});
 try{
  await shoot(page,commands[0]);await arrived;await expect(page.locator('.daily-saving')).toBeVisible();
  const scene=page.getByTestId('course-scene'),before=await scene.evaluate(el=>({x:Number((el as HTMLElement).dataset.ballX),y:Number((el as HTMLElement).dataset.ballY)}));
  await expect.poll(async()=>scene.evaluate((el,start)=>Math.hypot(Number((el as HTMLElement).dataset.ballX)-start.x,Number((el as HTMLElement).dataset.ballY)-start.y),before)).toBeGreaterThan(5);
  await expect(page.getByRole('button',{name:'Shoot',exact:true})).toBeDisabled();
 }finally{release();}
 await expect(page.locator('.daily-saving')).toHaveCount(0);
});

test('a delayed finish response cannot replace the next hole after returning through the scorecard',async({page})=>{
 test.setTimeout(90000);const {commands,daily}=await start(page);let release!:()=>void,entered!:()=>void;
 const held=new Promise<void>(resolve=>{release=resolve;}),arrived=new Promise<void>(resolve=>{entered=resolve;});let first=true;
 await page.route('**/api/attempts/finish',async route=>{if(first){first=false;const response=await route.fetch();expect(response.ok()).toBe(true);entered();await held;await route.fulfill({response});}else await route.continue();});
 try{
  for(const command of commands){const saved=page.waitForResponse(r=>r.url().includes('/checkpoint'));await shoot(page,command);expect((await saved).ok()).toBe(true);await expect(page.locator('.daily-saving')).toHaveCount(0);}
  await arrived;await expect(page.locator('.daily-saving')).toHaveCount(0);await page.getByRole('button',{name:'Scorecard',exact:true}).click();
  await page.getByRole('button',{name:'Continue daily course · hole 2',exact:true}).click();await expect(page.getByRole('heading',{level:1})).toContainText(daily.holes[1].title);await ready(page);
  const oldResponse=page.waitForResponse(r=>r.url().endsWith('/api/attempts/finish'));release();await oldResponse;
  await expect(page.getByTestId('strokes')).toHaveText('0 / 12');await expect(page.locator('.reward-row')).toHaveCount(0);await expect(page.locator('.daily-round-ribbon')).toContainText('1 / 4 verified');
 }finally{release();}
});

test('a successful final checkpoint clears an earlier queued save failure after the ball holes',async({page})=>{
 test.setTimeout(90000);const {commands,daily,run}=await start(page);
 for(const command of commands.slice(0,-1)){
  const saved=page.waitForResponse(r=>r.url().includes(run+'/checkpoint'));
  await shoot(page,command);expect((await saved).ok()).toBe(true);await expect(page.locator('.daily-saving')).toHaveCount(0);
 }
 let release!:()=>void,entered!:()=>void;
 const held=new Promise<void>(resolve=>{release=resolve;}),arrived=new Promise<void>(resolve=>{entered=resolve;});let first=true;
 await page.route('**/api/daily/runs/*/checkpoint',async route=>{
  if(first){first=false;entered();await held;await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Delayed first save failed'})});}
  else await route.continue();
 });
 try{
  await shoot(page,commands.at(-1)!);await arrived;
  // The ball must finish rolling and queue its final checkpoint behind this save.
  await expect(page.locator('.result-card')).toContainText('Verifying your round');
  const failed=page.waitForResponse(r=>r.url().includes(run+'/checkpoint')&&r.status()===503);
  release();await failed;
  await expect(page.locator('.reward-row')).toContainText('Verified');
  await expect(page.locator('.daily-error')).toHaveCount(0);await expect(page.locator('.daily-saving')).toHaveCount(0);
  await page.getByRole('button',{name:'Scorecard',exact:true}).click();
  await expect(page.getByRole('button',{name:'Continue daily course · hole 2',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Continue daily course · hole 2',exact:true}).click();
  await expect(page.getByRole('heading',{level:1})).toContainText(daily.holes[1].title);await ready(page);
 }finally{release();}
});
