import {expect,test,type Page} from '@playwright/test';
import solutions from '../../packages/content/src/solutions.json' with {type:'json'};

async function ready(page:Page){await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();await expect(page.locator('.scene-status')).toHaveCount(0);}
async function clear(page:Page){await page.getByRole('button',{name:'Aim controls',exact:true}).click();await page.getByLabel('Aim degrees',{exact:true}).fill('-90');await page.getByLabel('Power percent',{exact:true}).fill('41.2');await page.getByRole('button',{name:'Shoot',exact:true}).click();await expect(page.locator('.reward-row')).toContainText('Verified');}

test('course-code entry and lowercase short links preserve old and updated versions on reload',async({page})=>{
 await page.goto('/h/hello-cup?v=2');await ready(page);
 for(const version of [1,2]){
  const share=await(await page.request.get('/api/holes/hello-cup/share?v='+version)).json();
  await page.getByRole('button',{name:'Play',exact:true}).click();await page.getByLabel('Course code',{exact:true}).fill(share.code.toLowerCase());await expect(page.getByLabel('Course code',{exact:true})).toHaveValue(share.code.toLowerCase());
  const started=page.waitForResponse(r=>r.url().endsWith('/api/attempts/start')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Open course',exact:true}).click();await ready(page);expect((await started).request().postDataJSON()).toMatchObject({holeId:'hello-cup',version});
  await expect(page).toHaveURL(new RegExp('/'+share.code+'$'));
  const reloaded=page.waitForResponse(r=>r.url().endsWith('/api/attempts/start')&&r.request().method()==='POST');await page.goto('/'+share.code.toLowerCase());await ready(page);expect((await reloaded).request().postDataJSON().version).toBe(version);
  const trailingSlash=page.waitForResponse(r=>r.url().endsWith('/api/attempts/start')&&r.request().method()==='POST');const slashPage=await page.goto('/'+share.code.toLowerCase()+'/');expect(slashPage?.ok()).toBe(true);await ready(page);const slashAttempt=await trailingSlash;expect(slashAttempt.ok()).toBe(true);expect(slashAttempt.request().postDataJSON()).toMatchObject({holeId:'hello-cup',version});
  if(version===1)await expect(page.getByRole('button',{name:'Play updated course · gentler cups'})).toBeVisible();else await expect(page.locator('.legacy-course-note')).toHaveCount(0);
 }
});

test('an immutable two-hole course opens from discovery and keeps its code, stage and verified scorecard',async({page},info)=>{
 test.setTimeout(120000);await page.goto('/h/hello-cup?v=2');await ready(page);
 // API fixture setup uses the same verified publication endpoints as the builder;
 // the separate creator journey covers visible authoring and publication.
 await page.request.post('/api/onboarding',{data:{skip:true}});
 const template=await(await page.request.get('/api/holes/hello-cup?v=2')).json(),refs=[];
 for(let i=0;i<2;i++){
  const d=await(await page.request.post('/api/drafts',{data:{hole:{...template,title:'Code stage '+(i+1)}}})).json();
  const t=await(await page.request.post('/api/attempts/start',{data:{holeId:d.id,version:d.revision,draftId:d.id}})).json();
  const proof=await page.request.post('/api/attempts/finish',{data:{ticketId:t.ticketId,replay:solutions['hello-cup'],idempotencyKey:crypto.randomUUID()}});expect(proof.ok()).toBe(true);expect((await proof.json()).completed).toBe(true);
  const pub=await page.request.post('/api/drafts/'+d.id+'/publish',{data:{revision:d.revision}});expect(pub.ok()).toBe(true);const p=await pub.json();refs.push({holeId:p.hole.id,version:p.hole.version});
 }
 const title='Small code tour '+info.project.name+' '+Date.now(),created=await page.request.post('/api/courses',{data:{title,holes:refs}});expect(created.ok()).toBe(true);const course=await created.json();
 await page.getByRole('button',{name:'Play',exact:true}).click();await page.locator('.course-collection-card').filter({hasText:title}).click();await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();await expect(page).toHaveURL(new RegExp(course.sharePath+'$'));
 await page.getByRole('button',{name:'Play this course',exact:true}).click();await ready(page);await expect(page).toHaveURL(new RegExp(course.sharePath+'#stage=1$'));await clear(page);
 await page.getByRole('button',{name:'Next course hole',exact:true}).click();await ready(page);await expect(page).toHaveURL(new RegExp(course.sharePath+'#stage=2$'));
 const reloaded=page.waitForResponse(r=>r.url().endsWith('/api/attempts/start')&&r.request().method()==='POST');await page.reload();await ready(page);expect((await reloaded).request().postDataJSON()).toMatchObject(refs[1]);await clear(page);
 await page.getByRole('button',{name:'Course scorecard',exact:true}).click();await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();await expect(page.locator('.daily-card')).toContainText('2 / 2 completed · 2 strokes');await expect(page).toHaveURL(new RegExp(course.sharePath+'$'));
 await page.reload();await expect(page.locator('.daily-card')).toContainText('2 / 2 completed · 2 strokes');await page.screenshot({path:'docs/evidence/short-course-scorecard-'+info.project.name+'.png',fullPage:true});
 await page.getByRole('button',{name:'Play again',exact:true}).click();await ready(page);await clear(page);
 await page.goto(course.sharePath);await expect(page.locator('.daily-card')).toContainText('1 / 2 completed · 1 strokes');
 await page.getByRole('button',{name:'Continue your course',exact:true}).click();await ready(page);await expect(page).toHaveURL(new RegExp(course.sharePath+'#stage=2$'));
});
