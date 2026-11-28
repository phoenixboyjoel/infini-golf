import {test,expect,type Page} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import type {Draft,HoleSnapshot,Profile,Replay} from '@infini-golf/shared';
const SOLUTIONS=JSON.parse(readFileSync(new URL('../../packages/content/src/solutions.json',import.meta.url),'utf8')) as Record<string,Replay>;

// All mutations in these journeys use visible UI. Read-only API checks establish
// that the screen corresponds to persisted ownership and immutable snapshots.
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
async function shot(page:Page,x:number,y:number){
  if(!await page.getByLabel('Aim degrees',{exact:true}).isVisible())await page.getByRole('button',{name:'Aim controls',exact:true}).click();
  const shoot=page.getByRole('button',{name:'Shoot',exact:true});
  await expect(shoot).toBeEnabled();
  await page.getByLabel('Aim degrees',{exact:true}).fill(String(Math.atan2(y,x)*180/Math.PI));
  await page.getByLabel('Power percent',{exact:true}).fill(String(Math.hypot(x,y)/10));
  const before=await page.getByTestId('strokes').innerText();
  await shoot.click();
  await expect(page.getByTestId('strokes')).not.toHaveText(before);
}
async function clear(page:Page,holeId:string){
  for(const command of SOLUTIONS[holeId].commands){
    if(command.type!=='shot')throw Error('This UI solver only supports authored static-layout shot commands.');
    await shot(page,command.x,command.y);
  }
  await expect(page.locator('.reward-row')).toContainText('Verified');
}
async function place(page:Page,x:number,y:number){
  const coordinates=page.locator('.editor-coordinate-place');
  if(!await coordinates.getAttribute('open'))await page.getByText('Place without the canvas',{exact:true}).click();
  await page.getByLabel('Placement X',{exact:true}).fill(String(x));
  await page.getByLabel('Placement Y',{exact:true}).fill(String(y));
  await coordinates.getByRole('button',{name:'Place',exact:true}).click();
  await expect(page.getByLabel('Selected part X',{exact:true})).toHaveValue(String(x));
}

test('sample pack clears unlock a reusable style, numbered provenance and a published placement',async({page},info)=>{
  test.setTimeout(150000);
  await mkdir('docs/evidence',{recursive:true});
  await page.goto('/h/hello-cup?v=2');await ready(page);await clear(page,'hello-cup');
  await studio(page);
  const card=page.locator('.brand-campaign').filter({has:page.getByRole('heading',{name:'Cloudberry Soda',exact:true})});
  await expect(card).toContainText('0 of 3 cleared');
  for(const [index,holeId,title] of [[0,'cap-hop','Cap Hop'],[1,'bottle-line','Bottle Line'],[2,'fizz-finale','Fizz Finale']] as const){
    await card.getByRole('button',{name:new RegExp(title)}).click();await ready(page);
    await expect(page.locator('.play-heading h1')).toContainText(title);
    await clear(page,holeId);
    await studio(page);
    await expect(card).toContainText(`${index+1} of 3 cleared`);
  }
  await expect(card).toContainText('Styles unlocked');
  await expect(card.getByRole('button',{name:'Build with your reward',exact:true})).toBeVisible();
  await expect(card.getByRole('button',{name:'Claim edition',exact:true})).toBeVisible();
  await card.getByRole('button',{name:'Claim edition',exact:true}).click();
  await expect(card).toContainText(/Your edition #\d+ \/ 16/);
  await page.screenshot({path:`docs/evidence/${info.project.name}-brand-reward.png`,fullPage:true});
  const profile:Profile=await(await page.request.get('/api/session')).json();
  const styleResponse=await(await page.request.get('/api/styles')).json();
  expect(styleResponse.ownedIds).toContain('cloudberry-cap');
  const edition=profile.editions.find(e=>e.styleId==='cloudberry-cap');expect(edition).toBeTruthy();
  expect(profile.entitlements.some(e=>e.partId==='bumper')).toBe(true);

  await page.getByRole('button',{name:'Collection',exact:true}).click();
  await page.getByRole('button',{name:'Styles & shop',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Your earned build styles',exact:true})).toBeVisible();
  const earned=page.locator('.earned-style-card').filter({has:page.getByRole('heading',{name:'Cloudberry bottle cap',exact:true})});
  await expect(earned).toHaveCount(1);
  await expect(earned).toContainText('Yours to build with');
  await expect(earned).toContainText('Cloudberry Soda · Sample brand');
  await expect(earned).toContainText('3 of 3 holes cleared');
  await expect(earned.getByRole('img',{name:'Cloudberry bottle cap, bumper preview',exact:true})).toBeVisible();
  await page.locator('.earned-styles').screenshot({path:`docs/evidence/${info.project.name}-earned-styles-desktop.png`});
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await expect(earned.getByRole('button',{name:'Build with this style',exact:true})).toBeVisible();
  await page.locator('.earned-styles').screenshot({path:`docs/evidence/${info.project.name}-earned-styles-mobile.png`});
  await page.setViewportSize({width:1366,height:768});
  await earned.getByRole('button',{name:'Build with this style',exact:true}).click();
  await expect(page.getByRole('region',{name:'Course builder'})).toBeVisible();
  await place(page,9,8);
  await expect(page.getByRole('combobox',{name:'Style',exact:true})).toHaveValue('cloudberry-cap');
  await page.getByRole('button',{name:'Delete selected part',exact:true}).click();
  await expect(page.locator('.editor-selection')).toHaveCount(0);
  await page.getByRole('button',{name:'Collection',exact:true}).click();
  await page.getByRole('button',{name:'Limited editions',exact:true}).click();
  await page.getByRole('button',{name:'View acquisition history',exact:true}).click();
  const provenance=page.getByRole('dialog',{name:'Cloudberry bottle cap',exact:true});
  await expect(provenance).toBeVisible();
  await expect(provenance).toContainText(profile.name);
  await expect(provenance).toContainText('cap-hop');
  await expect(provenance).toContainText(`#${String(edition!.serial).padStart(3,'0')} / 16`);
  await page.screenshot({path:`docs/evidence/${info.project.name}-brand-provenance.png`,fullPage:true});
  await provenance.getByRole('button',{name:'Follow this piece home',exact:true}).click();await ready(page);
  await expect(page.locator('.play-heading h1')).toContainText('Cap Hop');

  await studio(page);await card.getByRole('button',{name:'Build with your reward',exact:true}).click();
  await expect(page.getByRole('region',{name:'Course builder'})).toBeVisible();
  await place(page,8,8);
  await expect(page.getByRole('combobox',{name:'Style',exact:true})).toHaveValue('cloudberry-cap');
  await page.getByRole('combobox',{name:'Edition',exact:true}).selectOption(edition!.id);
  await page.getByRole('tab',{name:'Objects',exact:true}).click();
  await page.locator('.editor-object-list').getByRole('listitem').filter({hasText:/^Cup\s/}).click();
  await page.getByLabel('Selected part X',{exact:true}).fill('4');
  await page.getByLabel('Selected part Y',{exact:true}).fill('3.5');
  const title=`Cloudberry earned garden ${info.project.name} ${Date.now()}`;
  await page.getByLabel('Hole title',{exact:true}).fill(title);
  await page.getByTitle('Save draft now').click();
  await expect(page.getByTitle('Save draft now')).toHaveText('Saved');
  const drafts:Draft[]=await(await page.request.get('/api/drafts')).json();
  const draft=drafts.find(d=>d.hole.title===title);expect(draft).toBeTruthy();
  expect(draft!.hole.objects).toEqual(expect.arrayContaining([expect.objectContaining({partId:'bumper',styleId:'cloudberry-cap',editionId:edition!.id,x:8,y:8})]));
  await page.getByRole('button',{name:'Test from tee',exact:true}).click();await ready(page);await clear(page,'hello-cup');
  await page.getByRole('button',{name:'Return to editor',exact:true}).click();
  await expect(page.getByRole('button',{name:'Publish',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Publish',exact:true}).click();
  const published=page.getByRole('dialog',{name:'Your green is live.',exact:true});await expect(published).toBeVisible();
  const shareURL=await published.getByLabel('Share this hole').inputValue();
  const snapshot:HoleSnapshot=await(await page.request.get(`/api/holes/${draft!.id}?v=${draft!.revision}`)).json();
  expect(snapshot.objects).toEqual(expect.arrayContaining([expect.objectContaining({styleId:'cloudberry-cap',editionId:edition!.id})]));
  await page.screenshot({path:`docs/evidence/${info.project.name}-brand-style-published.png`,fullPage:true});
  await info.attach('persisted-campaign-provenance',{body:JSON.stringify({playerId:profile.id,styleId:'cloudberry-cap',edition,shareURL,publishedHash:snapshot.hash},null,2),contentType:'application/json'});
});

test('390px studio creates separate persistent organization and managed-brief records',async({page},info)=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/h/hello-cup?v=2');await ready(page);await studio(page);
  await page.getByRole('button',{name:'Creator studio',exact:true}).click();
  const tag=`${info.project.name} ${Date.now()}`;
  const org=`Small Garden ${tag}`,theme=`Pocket sculpture ${tag}`;
  await page.getByLabel('Organization name',{exact:true}).fill(org);
  await page.getByRole('button',{name:'Create organization',exact:true}).click();
  const organization=page.locator('.brand-org').filter({hasText:org});
  await expect(organization).toContainText('Unverified');
  await organization.getByRole('button',{name:'Request verification',exact:true}).click();
  await expect(organization).toContainText('Verification pending');
  await page.getByRole('button',{name:'Request a managed course',exact:true}).click();
  await page.getByLabel('Contact',{exact:true}).fill('Local browser QA — no external contact');
  await page.getByLabel('Course theme',{exact:true}).fill(theme);
  await page.getByLabel('What should players experience?',{exact:true}).fill('A quiet bank shot course with an original cap reward. Local UI acceptance only.');
  await page.getByRole('button',{name:'Save managed brief',exact:true}).click();
  const brief=page.locator('.brand-record-list article').filter({has:page.getByRole('heading',{name:theme,exact:true})});
  await expect(brief).toContainText('Submitted');
  const first=await(await page.request.get('/api/studio')).json();
  expect(first.organizations).toEqual(expect.arrayContaining([expect.objectContaining({name:org,state:'verification_pending'})]));
  expect(first.briefs).toEqual(expect.arrayContaining([expect.objectContaining({theme,status:'submitted'})]));
  expect(first.campaigns).toHaveLength(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:`docs/evidence/${info.project.name}-brand-studio-mobile.png`,fullPage:true});
  await page.reload();await expect(page.getByRole('heading',{name:'Your next little adventure.',exact:true})).toBeVisible();await studio(page);
  await page.getByRole('button',{name:'Creator studio',exact:true}).click();
  await expect(organization).toContainText('Verification pending');
  await expect(brief).toContainText('Submitted');
  await info.attach('managed-records',{body:JSON.stringify({organization:first.organizations.find((o:any)=>o.name===org),brief:first.briefs.find((b:any)=>b.theme===theme)},null,2),contentType:'application/json'});
});

test('explicit local staff fixture quarantines, approves and lists imported catalog geometry',async({page},info)=>{
  await page.goto('/h/hello-cup?v=2');await ready(page);await studio(page);
  const fixtures=page.getByText('Explicitly enabled local test identities',{exact:true});
  test.skip(await fixtures.count()===0,'Server fixture identities are explicitly disabled; production privilege checks must remain active.');
  const original:Profile=await(await page.request.get('/api/session')).json();
  await fixtures.click();await page.getByRole('button',{name:'Use local staff',exact:true}).click();
  await expect(page.locator('.profile-chip')).toContainText('Local staff');
  await page.getByRole('button',{name:'Creator studio',exact:true}).click();
  await page.getByText('Approved geometry importer',{exact:true}).click();
  await page.getByRole('combobox',{name:'Source campaign',exact:true}).selectOption('cloudberry');
  const name=`Original QA cap ${info.project.name} ${Date.now()}`;
  await page.getByLabel('Part style name',{exact:true}).fill(name);
  await page.getByLabel('Visible attribution',{exact:true}).fill('Original local mesh fixture · Browser QA');
  await page.getByRole('button',{name:'Upload for review',exact:true}).click();
  const imported=page.locator('.brand-imports article').filter({has:page.getByRole('heading',{name,exact:true})});
  await expect(imported).toContainText('Quarantined');
  await expect(imported).toContainText('48 triangles');
  await expect(imported.getByRole('img',{name:`${name} mesh preview`,exact:true})).toBeVisible();
  await page.screenshot({path:`docs/evidence/${info.project.name}-brand-import-quarantined.png`,fullPage:true});
  await imported.getByLabel('Decision note',{exact:true}).fill('Original fixture preview and bounded 48-triangle cap inspected in the local browser.');
  await imported.getByRole('button',{name:'Record decision',exact:true}).click();
  await expect(imported).toContainText('Approved');
  await expect(imported.getByRole('button',{name:'Place in builder',exact:true})).toBeVisible();
  const record=(await(await page.request.get('/api/studio')).json()).imports.find((r:any)=>r.manifest.displayName===name);
  expect(record.state).toBe('approved');
  await imported.getByRole('button',{name:'Place in builder',exact:true}).click();
  await expect(page.getByRole('region',{name:'Course builder'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Style',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Style',exact:true}).click();
  await expect(page.locator('.editor-brand-styles')).toContainText(name);
  await studio(page);
  await page.getByText('Explicitly enabled local test identities',{exact:true}).click();
  await page.getByRole('button',{name:'Return to player',exact:true}).click();
  await expect(page.locator('.profile-chip')).toContainText(original.name);
  await info.attach('approved-import',{body:JSON.stringify({id:record.id,state:record.state,triangles:record.triangles,returnedPlayerId:original.id},null,2),contentType:'application/json'});
});
