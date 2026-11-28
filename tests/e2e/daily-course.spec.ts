import {expect,test,type Page} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
import type {DailyCourseView,DailyRunResponse,Replay} from '@infini-golf/shared';
import {generateDailySolutions} from '../../packages/content/src/daily-proofs';

async function ready(page:Page){await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();await expect(page.locator('.scene-status')).toHaveCount(0);}
async function putt(page:Page,command:Replay['commands'][number]){
 if(!await page.getByLabel('Aim degrees',{exact:true}).isVisible())await page.getByRole('button',{name:'Aim controls',exact:true}).click();
 await expect(page.getByRole('button',{name:'Shoot',exact:true})).toBeEnabled();
 await page.getByLabel('Aim degrees',{exact:true}).fill(String(Math.atan2(command.y,command.x)*180/Math.PI));
 await page.getByLabel('Power percent',{exact:true}).fill(String(Math.hypot(command.x,command.y)/10));
 const previous=await page.getByTestId('strokes').innerText();
 const saved=page.waitForResponse(r=>r.url().includes('/checkpoint')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'Shoot',exact:true}).click();await expect(page.getByTestId('strokes')).not.toHaveText(previous);
 const response=await saved;expect(response.ok(),await response.text()).toBe(true);await expect(page.locator('.daily-saving')).toHaveCount(0);
}

test('home exposes daily and creation, stays narrow, and defers the 3D engine until play',async({page},info)=>{
 test.setTimeout(90000);const requests:string[]=[];page.on('request',r=>requests.push(r.url()));
 await page.goto('/');await expect(page.getByRole('heading',{name:'Your next little adventure.'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Create a course',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'The Daily Course',exact:true})).toBeVisible();
 expect(requests.some(url=>/CourseScene-[\w-]+\.js/.test(url))).toBe(false);expect(await page.locator('canvas').count()).toBe(0);
 const resources=await page.evaluate(()=>performance.getEntriesByType('resource').map(e=>({name:e.name,bytes:(e as PerformanceResourceTiming).transferSize})));
 await writeFile('docs/evidence/daily-home-network-'+info.project.name+'.json',JSON.stringify({scope:'Fresh local homepage resource timing; no compression/throttle guarantee, excludes worker-only requests and protocol overhead.',totalBytes:resources.reduce((n,r)=>n+r.bytes,0),deferredScene:!requests.some(url=>/CourseScene-[\w-]+\.js/.test(url)),resources},null,2));
 await page.screenshot({path:'docs/evidence/daily-home-'+info.project.name+'.png',fullPage:false});
 await page.setViewportSize({width:360,height:800});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:'docs/evidence/daily-home-'+info.project.name+'-360.png',fullPage:false});
 await page.getByRole('button',{name:'Create a course',exact:true}).click();await expect(page.getByRole('region',{name:'Course builder'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Fairway, owned',exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('all four daily holes verify through visible controls, preserve a putt on reload, and publish a complete score',async({page},info)=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 if(info.project.name==='webkit')await page.setViewportSize({width:390,height:844});
 await page.goto('/daily');await expect(page.locator('.daily-course-copy h2')).toBeVisible();
 const daily:DailyCourseView=await(await page.request.get('/api/daily')).json(),proofs=await generateDailySolutions(daily.date);
 expect(daily.holes).toHaveLength(4);expect(daily.myBest).toBeNull();await expect(page.locator('.daily-deadline')).toContainText('00:00 UTC');
 const starting=page.waitForResponse(r=>r.url().endsWith('/api/daily/runs')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'Start today’s course',exact:true}).click();const initial:DailyRunResponse=await(await starting).json();
 await expect(page).toHaveURL(new RegExp('run='+initial.run.id));let reloaded=false,total=0;
 for(let stage=0;stage<4;stage++){
  const hole=daily.holes[stage],commands=proofs[hole.id].commands;await expect(page.getByRole('heading',{level:1})).toContainText(hole.title);await ready(page);
  for(let c=0;c<commands.length;c++){
   await putt(page,commands[c]);
   if(!reloaded&&c===0&&commands.length>1){
    await expect(page.getByRole('button',{name:'Shoot',exact:true})).toBeEnabled();
    const resume=page.waitForResponse(r=>r.url().endsWith('/api/attempts/start')&&r.request().method()==='POST');await page.reload();const response=await resume;expect(response.ok()).toBe(true);const saved=await response.json();expect(saved.resumeReplay.commands).toHaveLength(1);await ready(page);await expect(page.getByTestId('strokes')).toHaveText('1 / 12');reloaded=true;
   }
  }
  total+=commands.length;await expect(page.locator('.reward-row')).toContainText('Verified');await expect(page.getByTestId('strokes')).toHaveText(commands.length+' / 12');
  if(stage<3){await expect(page.locator('.reward-row')).toContainText('+0 coins');const next=page.waitForResponse(r=>r.url().endsWith('/api/attempts/start')&&r.request().method()==='POST');await page.getByRole('button',{name:'Next daily hole',exact:true}).click();expect((await next).ok()).toBe(true);await expect(page.getByTestId('strokes')).toHaveText('0 / 12');}
 }
 expect(reloaded).toBe(true);await expect(page.locator('.reward-row')).toContainText('+50 coins');await page.getByRole('button',{name:'Daily scorecard',exact:true}).click();
 await expect(page.locator('.daily-personal-best')).toContainText(total+' strokes');await expect(page.locator('.daily-leaderboard tbody tr.is-you')).toHaveCount(1);
 const finished:DailyCourseView=await(await page.request.get('/api/daily')).json();expect(finished.latestRun).toMatchObject({id:initial.run.id,status:'completed',stage:4,strokes:total});expect(finished.myBest?.strokes).toBe(total);expect(finished.myBest!.elapsedMs).toBeGreaterThan(0);
 const profile=await(await page.request.get('/api/session')).json();expect(profile.coins).toBe(50);expect(profile.firstClears).toHaveLength(0);
 await page.reload();await expect(page.locator('.daily-personal-best')).toContainText(total+' strokes');
 await page.screenshot({path:'docs/evidence/daily-course-complete-'+info.project.name+'.png',fullPage:true});expect(errors).toEqual([]);
 await info.attach('whole-course-result',{body:JSON.stringify({date:daily.date,run:finished.latestRun,best:finished.myBest}),contentType:'application/json'});
});

test('restart retires a run and archive scorecards cannot start yesterday’s competition',async({page})=>{
 await page.goto('/daily');await expect(page.locator('.daily-course-copy h2')).toBeVisible();
 const daily:DailyCourseView=await(await page.request.get('/api/daily')).json();await page.getByRole('button',{name:'Start today’s course',exact:true}).click();await ready(page);
 const first=new URL(page.url()).searchParams.get('run');await page.getByRole('button',{name:'Restart hole',exact:true}).click();await expect(page.getByRole('dialog')).toContainText('hole 1');
 await page.getByRole('button',{name:'Start new daily round',exact:true}).click();await expect(page).not.toHaveURL(new RegExp('run='+first));await ready(page);const second=new URL(page.url()).searchParams.get('run');expect(second).not.toBe(first);
 const abandoned:DailyRunResponse=await(await page.request.get('/api/daily/runs/'+first)).json();expect(abandoned.run.status).toBe('abandoned');
 await page.getByRole('button',{name:'Scorecard',exact:true}).click();await expect(page.locator('.daily-course-copy h2')).toBeVisible();
 const archive=daily.archive[0];await page.locator('.daily-history').getByRole('button').filter({hasText:archive.title}).first().click();await expect(page.locator('.daily-course-copy')).toContainText(archive.date);await expect(page.locator('.daily-deadline')).toContainText('closed');
 await expect(page.getByRole('button',{name:'Start today’s course',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Play today’s course',exact:true})).toBeVisible();
 await page.reload();await expect(page.locator('.daily-course-copy')).toContainText(archive.date);await expect(page.locator('.daily-deadline')).toContainText('closed');
});
