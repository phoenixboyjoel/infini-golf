import {test,expect,type Page} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import type {Profile,Replay} from '@infini-golf/shared';

const solutions=JSON.parse(readFileSync(new URL('../../packages/content/src/solutions.json',import.meta.url),'utf8')) as Record<string,Replay>;
async function ready(page:Page){
 await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();
 await expect(page.locator('.profile-chip')).toContainText('LEVEL');
 await expect(page.locator('.scene-status')).toHaveCount(0);
}
async function studio(page:Page){
 await page.getByRole('button',{name:'Settings',exact:true}).click();
 await page.getByRole('button',{name:'Brand studio',exact:true}).click();
 await expect(page.getByRole('heading',{name:'A little world of rewards',exact:true})).toBeVisible();
 await expect(page.locator('.brand-loading')).toHaveCount(0);
}
async function care(page:Page){await studio(page);await page.getByRole('button',{name:'Community care',exact:true}).click();}
async function fixture(page:Page,role:'reviewer'|'staff'){
 await page.goto('/h/hello-cup?v=2');await ready(page);await studio(page);
 await page.getByText('Explicitly enabled local test identities',{exact:true}).click();
 await page.getByRole('button',{name:`Use local ${role}`,exact:true}).click();
 await expect(page.locator('.profile-chip')).toContainText(`Local ${role} fixture`);
 await page.getByRole('button',{name:'Community care',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Trusted review queue',exact:true})).toBeVisible();
}
async function clearStraightHole(page:Page){
 await page.getByRole('button',{name:'Aim controls',exact:true}).click();
 for(const command of solutions['hello-cup'].commands){
  if(command.type!=='shot')throw Error('Expected an authored static shot solution.');
  await expect(page.getByRole('button',{name:'Shoot',exact:true})).toBeEnabled();
  await page.getByLabel('Aim degrees',{exact:true}).fill(String(Math.atan2(command.y,command.x)*180/Math.PI));
  await page.getByLabel('Power percent',{exact:true}).fill(String(Math.hypot(command.x,command.y)/10));
  await page.getByRole('button',{name:'Shoot',exact:true}).click();
 }
 await expect(page.locator('.reward-row')).toContainText('Verified');
}

// Explicit local fixture controls assign reviewer/staff identities through the
// visible UI. Every workflow mutation below is also a user-facing form or button.
// API reads only verify that the rendered moderation state is authoritative.
test('independent report, reviewer recommendation, staff removal and creator appeal restore a published green',async({page:creator,browser,baseURL},info)=>{
 test.setTimeout(150000);
 await mkdir('docs/evidence',{recursive:true});
 await creator.goto('/h/hello-cup?v=2');await ready(creator);await studio(creator);
 const fixtureControls=creator.getByText('Explicitly enabled local test identities',{exact:true});
 test.skip(await fixtureControls.count()===0,'Requires the explicitly enabled local fixture server and isolated QA database.');
 const creatorProfile:Profile=await(await creator.request.get('/api/session')).json();
 const title=`Community care QA ${info.project.name} ${Date.now()}`;
 await creator.getByRole('button',{name:'Create',exact:true}).click();
 await expect(creator.getByRole('region',{name:'Course builder'})).toBeVisible();
 await creator.getByRole('tab',{name:'Objects',exact:true}).click();
 await creator.locator('.editor-object-list').getByRole('listitem').filter({hasText:/^Cup\s/}).click();
 await creator.getByLabel('Selected part X',{exact:true}).fill('4');
 await creator.getByLabel('Selected part Y',{exact:true}).fill('3.5');
 await creator.getByLabel('Hole title',{exact:true}).fill(title);
 await expect(creator.getByTitle('Save draft now')).toBeEnabled();
 await creator.getByTitle('Save draft now').click();await expect(creator.getByTitle('Save draft now')).toHaveText('Saved');
 await creator.getByRole('button',{name:'Test from tee',exact:true}).click();await ready(creator);await clearStraightHole(creator);
 await creator.getByRole('button',{name:'Return to editor',exact:true}).click();
 await expect(creator.getByRole('button',{name:'Publish',exact:true})).toBeEnabled();
 await creator.getByRole('button',{name:'Publish',exact:true}).click();
 const published=creator.getByRole('dialog',{name:'Your green is live.',exact:true});await expect(published).toBeVisible();
 const shareURL=new URL(await published.getByLabel('Share this hole').inputValue()),sharePath=shareURL.pathname+shareURL.search;
 const target=(await(await creator.request.get(`/api/links/resolve/${shareURL.pathname.slice(1)}`)).json()) as {kind:string;id:string;version:number};
 expect(target.kind).toBe('hole');const holeId=target.id,holeQuery=`?v=${target.version}`;
 await published.getByRole('button',{name:'Keep building',exact:true}).click();

 const contexts=await Promise.all(Array.from({length:3},()=>browser.newContext({baseURL:baseURL||'http://127.0.0.1:3100',viewport:{width:1366,height:768}})));
 try{
  const [reporter,reviewer,staff]=await Promise.all(contexts.map(context=>context.newPage()));
  await reporter.goto(sharePath);await ready(reporter);await expect(reporter.locator('.play-heading h1')).toContainText(title);
  const reporterProfile:Profile=await(await reporter.request.get('/api/session')).json();expect(reporterProfile.id).not.toBe(creatorProfile.id);
  await care(reporter);
  await reporter.getByRole('combobox',{name:'Published course',exact:true}).selectOption(holeId);
  await reporter.getByRole('combobox',{name:'Reason',exact:true}).selectOption('broken-play');
  await reporter.getByLabel('What happened?',{exact:true}).fill('Local browser QA report: exercise independent review of this fictional test green.');
  await reporter.getByRole('button',{name:'Submit report',exact:true}).click();
  const reportCard=reporter.locator('.brand-record-list article').filter({has:reporter.getByRole('heading',{name:title,exact:true})});
  await expect(reportCard).toContainText('Open');
  const reportRecord=(await(await reporter.request.get('/api/reports')).json()).find((r:any)=>r.targetId===holeId);expect(reportRecord).toBeTruthy();
  expect((await reporter.request.get(`/api/holes/${holeId}${holeQuery}`)).status()).toBe(200);

  await fixture(reviewer,'reviewer');
  const reviewCard=reviewer.locator('.brand-review-card').filter({has:reviewer.getByRole('heading',{name:title,exact:true})});
  await expect(reviewCard).toBeVisible();
  await expect(reviewCard.getByRole('combobox',{name:'Staff resolution',exact:true})).toHaveCount(0);
  await reviewCard.getByRole('combobox',{name:'Reviewer recommendation',exact:true}).selectOption('remove');
  await reviewCard.getByLabel('Decision note',{exact:true}).fill('Local fixture recommendation for staff review; this action must not remove the course.');
  await reviewCard.getByRole('button',{name:'Record decision',exact:true}).click();
  await expect(reviewCard).toContainText('Reviewed');
  await expect(reviewCard).toContainText('Local fixture recommendation');
  expect((await reporter.request.get(`/api/holes/${holeId}${holeQuery}`)).status()).toBe(200);
  await reviewCard.screenshot({path:`docs/evidence/${info.project.name}-moderation-recommendation.png`});

  await fixture(staff,'staff');
  const staffCard=staff.locator('.brand-review-card').filter({has:staff.getByRole('heading',{name:title,exact:true})});
  const staffForm=staffCard.locator('form').filter({has:staff.getByRole('combobox',{name:'Staff resolution',exact:true})});
  await staffForm.getByRole('combobox',{name:'Staff resolution',exact:true}).selectOption('remove');
  await staffForm.getByLabel('Decision note',{exact:true}).fill('Temporary removal of this local QA green while its creator appeal is tested.');
  await staffForm.getByRole('button',{name:'Record decision',exact:true}).click();
  await expect(staffCard).toHaveCount(0);
  expect((await reporter.request.get(`/api/holes/${holeId}${holeQuery}`)).status()).toBe(410);
  expect((await(await reporter.request.get('/api/discover')).json()).some((h:any)=>h.id===holeId)).toBe(false);

  await care(creator);
  const creatorReport=creator.locator('.brand-record-list article').filter({has:creator.getByRole('heading',{name:title,exact:true})});
  await expect(creatorReport).toContainText('Decision: Remove');
  await expect(creatorReport).toContainText('Removed from discovery and new reward play');
  await creatorReport.screenshot({path:`docs/evidence/${info.project.name}-moderation-creator-removal.png`});
  const appealNote=`Creator appeal ${title}: this playable local test green can be reinstated after independent review.`;
  await creatorReport.getByLabel('Request another review',{exact:true}).fill(appealNote);
  await creatorReport.getByRole('button',{name:'Submit appeal',exact:true}).click();
  await expect(creatorReport).toContainText('Appeal: Pending');

  await staff.getByRole('button',{name:'Refresh studio',exact:true}).click();
  const appealCard=staff.locator('.brand-appeal').filter({hasText:appealNote});await expect(appealCard).toBeVisible();
  await appealCard.getByRole('combobox',{name:'Appeal decision',exact:true}).selectOption('reinstate');
  await appealCard.getByLabel('Decision note',{exact:true}).fill('Independent staff fixture confirms the local test hole is restored after this appeal.');
  await appealCard.screenshot({path:`docs/evidence/${info.project.name}-moderation-appeal-review.png`});
  await appealCard.getByRole('button',{name:'Record decision',exact:true}).click();await expect(appealCard).toHaveCount(0);
  await creator.getByRole('button',{name:'Refresh studio',exact:true}).click();
  await expect(creatorReport).toContainText('Appeal: Reinstate');
  await expect(creatorReport).not.toContainText('Removed from discovery and new reward play');
  expect((await reporter.request.get(`/api/holes/${holeId}${holeQuery}`)).status()).toBe(200);
  expect((await(await reporter.request.get('/api/discover')).json()).some((h:any)=>h.id===holeId)).toBe(true);
  await reporter.goto(sharePath);await ready(reporter);await clearStraightHole(reporter);
  await reporter.screenshot({path:`docs/evidence/${info.project.name}-moderation-restored-clear.png`,fullPage:true});
  const audit=await(await staff.request.get('/api/moderation/audit')).json();
  expect(audit.filter((a:any)=>a.targetId===reportRecord.id).map((a:any)=>a.action)).toEqual(expect.arrayContaining(['report_submitted','review_recommended','report_resolved']));
  await info.attach('moderation-persisted-workflow',{body:JSON.stringify({holeId,sharePath,creatorId:creatorProfile.id,reporterId:reporterProfile.id,reportId:reportRecord.id,finalReport:(await(await creator.request.get('/api/reports')).json()).find((r:any)=>r.id===reportRecord.id)},null,2),contentType:'application/json'});
 }finally{await Promise.all(contexts.map(context=>context.close()));}
});
