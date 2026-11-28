import {expect,test} from '@playwright/test';
import solutions from '../../packages/content/src/solutions.json' with {type:'json'};

test.use({serviceWorkers:'block'});

test('a course clear retries failed verification before advancing its saved scorecard',async({page})=>{
 await page.goto('/h/hello-cup?v=2');
 await expect(page.locator('.scene-status')).toHaveCount(0);
 await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();
 await page.request.post('/api/onboarding',{data:{skip:true}});
 const template=await(await page.request.get('/api/holes/hello-cup?v=2')).json();
 const draft=await(await page.request.post('/api/drafts',{data:{hole:{...template,title:'Recovery practice green'}}})).json();
 const ticket=await(await page.request.post('/api/attempts/start',{data:{holeId:draft.id,version:draft.revision,draftId:draft.id}})).json();
 const proof=await page.request.post('/api/attempts/finish',{data:{ticketId:ticket.ticketId,replay:solutions['hello-cup'],idempotencyKey:crypto.randomUUID()}});
 expect(proof.ok()).toBe(true);
 const published=await page.request.post('/api/drafts/'+draft.id+'/publish',{data:{revision:draft.revision}});expect(published.ok()).toBe(true);
 const hole=(await published.json()).hole;
 const created=await page.request.post('/api/courses',{data:{title:'Recovery practice course',holes:[{holeId:hole.id,version:hole.version}]}});expect(created.ok()).toBe(true);
 const course=await created.json();await page.goto(course.sharePath);
 await page.getByRole('button',{name:'Play this course',exact:true}).click();
 await expect(page.locator('.scene-status')).toHaveCount(0);
 let first=true;
 await page.route('**/api/attempts/finish',async route=>{
  if(first){first=false;await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Temporary verification outage'})});}
  else await route.continue();
 });
 await page.getByRole('button',{name:'Aim controls',exact:true}).click();
 await page.getByLabel('Aim degrees',{exact:true}).fill('-90');await page.getByLabel('Power percent',{exact:true}).fill('41.2');
 await page.getByRole('button',{name:'Shoot',exact:true}).click();
 await expect(page.locator('.result-card')).toContainText('Pending verification.');
 await expect(page.getByRole('button',{name:'Course scorecard',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Retry verification',exact:true}).click();
 await expect(page.locator('.reward-row')).toContainText('Verified');
 await page.getByRole('button',{name:'Course scorecard',exact:true}).click();
 await expect(page.locator('.daily-card')).toContainText('1 / 1 completed · 1 strokes');
 await page.reload();await expect(page.locator('.daily-card')).toContainText('1 / 1 completed · 1 strokes');
});

test('a failed stroke-limit result stays recoverable and retries without a clear reward',async({page})=>{
 await page.goto('/h/hello-cup?v=2');
 await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();
 await expect(page.locator('.scene-status')).toHaveCount(0);
 const before=await(await page.request.get('/api/session')).json();let first=true;
 await page.route('**/api/attempts/finish',async route=>{
  if(first){first=false;await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Temporary verification outage'})});}
  else await route.continue();
 });
 await page.getByRole('button',{name:'Aim controls',exact:true}).click();
 for(let strokes=1;strokes<=12;strokes++){
  await page.getByRole('button',{name:'Reset ball +1',exact:true}).click();
  await expect(page.getByTestId('strokes')).toHaveText(strokes+' / 12');
 }
 await expect(page.locator('.result-card')).toContainText('Your round is kept for retry.');
 await expect(page.getByRole('button',{name:'Try again',exact:true})).toBeDisabled();
 const verified=page.waitForResponse(r=>r.url().endsWith('/api/attempts/finish')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'Retry verification',exact:true}).click();
 expect((await verified).ok()).toBe(true);
 await expect(page.locator('.result-card')).toContainText('Verified · round saved');
 const after=await(await page.request.get('/api/session')).json();
 expect(after.coins).toBe(before.coins);expect(after.firstClears).toEqual(before.firstClears);
 await page.getByRole('button',{name:'Try again',exact:true}).click();
 await expect(page.getByTestId('strokes')).toHaveText('0 / 12');
 await expect(page.locator('.result-card')).toHaveCount(0);
});
