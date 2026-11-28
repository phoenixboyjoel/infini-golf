import {test, expect, type Page} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import type {Draft, HoleSnapshot, Profile} from '@infini-golf/shared';

const baseURL = process.env.CREATOR_QA_URL || 'http://127.0.0.1:3100';
test.use({baseURL});

async function ready(page: Page) {
  await expect(page.getByRole('img', {name: /Miniature golf course/})).toBeVisible();
  await expect(page.locator('.profile-chip')).toContainText('LEVEL');
  await expect(page.locator('.scene-status')).toHaveCount(0);
}
async function shot(page: Page, angle: number, power: number, touch = false) {
  const press = async (locator: ReturnType<Page['getByRole']>) => touch ? locator.tap() : locator.click();
  if (!await page.getByLabel('Aim degrees', {exact: true}).isVisible()) await press(page.getByRole('button', {name:'Aim controls', exact:true}));
  await expect(page.getByRole('button', {name:'Shoot', exact:true})).toBeEnabled();
  await page.getByLabel('Aim degrees', {exact:true}).fill(String(angle));
  await page.getByLabel('Power percent', {exact:true}).fill(String(power));
  const before = await page.getByTestId('strokes').innerText();
  await press(page.getByRole('button', {name:'Shoot', exact:true}));
  await expect(page.getByTestId('strokes')).not.toHaveText(before);
}
async function save(page: Page, title: string, touch = false): Promise<Draft> {
  await page.getByLabel('Hole title', {exact:true}).fill(title);
  const saveButton = page.getByTitle('Save draft now');
  await expect(saveButton).toBeEnabled();
  if (touch) await saveButton.tap(); else await saveButton.click();
  await expect(saveButton).toHaveText('Saved');
  const response = await page.request.get('/api/drafts');
  expect(response.ok()).toBe(true);
  const drafts: Draft[] = await response.json();
  const draft = drafts.find(d => d.hole.title === title);
  expect(draft, 'saved draft must exist on the server').toBeTruthy();
  return draft!;
}
async function placeUsingControls(page: Page, partLabel: string, x: number, y: number, touch = false) {
  const press = async (locator: ReturnType<Page['getByRole']>) => touch ? locator.tap() : locator.click();
  await press(page.getByRole('button',{name:partLabel,exact:true}));
  const details = page.locator('.editor-coordinate-place');
  if (!await details.getAttribute('open')) await press(page.getByText('Place without the canvas',{exact:true}));
  await page.getByLabel('Placement X',{exact:true}).fill(String(x));
  await page.getByLabel('Placement Y',{exact:true}).fill(String(y));
  await press(details.getByRole('button',{name:'Place',exact:true}));
  await expect(page.getByLabel('Selected part X',{exact:true})).toHaveValue(String(x));
}
async function selectCup(page: Page, touch = false) {
  const press = async (locator: ReturnType<Page['getByRole']>) => touch ? locator.tap() : locator.click();
  await press(page.getByRole('tab',{name:'Objects',exact:true}));
  await press(page.locator('.editor-object-list').getByRole('listitem').filter({hasText:/^Cup\s/}));
}

test('slow identity shows loading and putting works once the verified course mounts', async ({page}) => {
  let release: () => void = () => {};
  const responseGate = new Promise<void>(resolve => {release = resolve;});
  let actualName = '';
  await page.route('**/api/session', async route => {
    const response = await route.fetch();
    const session: Profile = await response.json();
    actualName = session.name;
    await responseGate;
    await route.fulfill({response});
  });
  try {
    await page.goto('/h/hello-cup?v=2');
    await expect(page.getByRole('heading',{name:'Opening your little green…'})).toBeVisible();
    await expect(page.getByRole('img',{name:/Miniature golf course/})).toHaveCount(0);
    release();
    await expect.poll(() => actualName).not.toBe('');
    await expect(page.locator('.profile-chip')).toContainText(actualName);
    await ready(page);
    await shot(page,-90,41.2);
    await expect(page.locator('.reward-row')).toContainText('Verified');
  } finally {release();}
});

test('earned part -> creator clear -> immutable publish -> independent visitor clear -> proof invalidation', async ({page, browser}, info) => {
  test.setTimeout(150000);
  await mkdir('docs/evidence',{recursive:true});
  const title = `Creator QA ${info.project.name} ${Date.now()}`;
  if (info.project.name === 'chromium') await page.context().grantPermissions(['clipboard-read','clipboard-write']);
  await page.goto('/h/hello-cup?v=2'); await ready(page);
  const creator: Profile = await (await page.request.get('/api/session')).json();
  await shot(page,-90,41.2);
  await expect(page.locator('.reward-row')).toContainText('Verified');
  await expect(page.getByText('The starter kit',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Next hole',exact:true}).click(); await ready(page);
  await expect(page.locator('.play-heading h1')).toContainText('Bank on It');
  await shot(page,-90,41.2);
  await expect(page.getByRole('button',{name:'Shoot',exact:true})).toBeEnabled();
  await shot(page,-.31,36.9);
  await expect(page.locator('.reward-row')).toContainText('Verified');
  const earnedAfterBank: Profile = await (await page.request.get('/api/collection')).json();
  expect(earnedAfterBank.entitlements.some(e => e.partId === 'bumper')).toBe(true);
  await page.getByRole('button',{name:'Build with this',exact:true}).click();
  await expect(page.getByRole('region',{name:'Course builder'})).toBeVisible();
  await placeUsingControls(page,'Round bumper, owned',8,8);
  await selectCup(page);
  await page.getByLabel('Selected part X',{exact:true}).fill('4');
  await page.getByLabel('Selected part Y',{exact:true}).fill('3.5');
  const saved = await save(page,title);
  expect(saved.hole.objects.some(p => p.partId === 'bumper' && p.x === 8 && p.y === 8)).toBe(true);
  expect(saved.proofHash).toBeUndefined();
  await expect(page.getByRole('button',{name:'Publish',exact:true})).toBeDisabled();
  await page.screenshot({path:`docs/evidence/${info.project.name}-creator-before-clear.png`,fullPage:true});

  await page.getByRole('button',{name:'Test from tee',exact:true}).click(); await ready(page);
  await expect(page.locator('.play-heading')).toContainText('CREATOR PLAYTEST');
  await shot(page,-90,41.2);
  await expect(page.locator('.reward-row')).toContainText('Verified');
  await page.getByRole('button',{name:'Return to editor',exact:true}).click();
  await expect(page.getByRole('button',{name:'Select',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('button',{name:'Publish',exact:true})).toBeEnabled();
  await expect(page.getByLabel('Selected part X',{exact:true})).toHaveValue('4');
  await page.getByRole('button',{name:'Publish',exact:true}).click();
  const dialog = page.getByRole('dialog',{name:'Your green is live.'});
  await expect(dialog).toBeVisible();
  const shareURL = await dialog.getByLabel('Share this hole').inputValue();
  const sharePath = new URL(shareURL).pathname + new URL(shareURL).search;
  expect(new URL(shareURL).pathname).toMatch(/^\/[A-Za-z0-9]{7}$/);
  const resolvedResponse = await page.request.get(`/api/links/resolve/${new URL(shareURL).pathname.slice(1)}`);
  expect(resolvedResponse.ok()).toBe(true);
  const resolved: {kind: string; id: string; version: number} = await resolvedResponse.json();
  expect(resolved).toMatchObject({kind:'hole',id:saved.id});
  await dialog.getByRole('button',{name:'Copy link',exact:true}).click();
  await expect(dialog.getByRole('status')).toContainText(/copied|copy it manually/i);
  if (info.project.name === 'chromium') {
    await expect(dialog.getByRole('status')).toContainText('Link copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shareURL);
  }
  await page.screenshot({path:`docs/evidence/${info.project.name}-creator-published.png`,fullPage:true});
  const published: HoleSnapshot = await (await page.request.get(`/api/holes/${resolved.id}?v=${resolved.version}`)).json();
  expect(published.title).toBe(title);
  const publishedHash = published.hash;

  const visitorContext = await browser.newContext({baseURL,viewport:{width:1366,height:768}});
  const visitor = await visitorContext.newPage();
  try {
    await visitor.goto(sharePath); await ready(visitor);
    const second: Profile = await (await visitor.request.get('/api/session')).json();
    expect(second.id).not.toBe(creator.id);
    await expect(visitor.locator('.play-heading h1')).toContainText(title);
    await shot(visitor,-90,41.2);
    await expect(visitor.locator('.reward-row')).toContainText('Verified');
    await visitor.getByRole('button',{name:'Rate 5 stars',exact:true}).click();
    await expect(visitor.getByRole('button',{name:'Rate 5 stars',exact:true})).toHaveAttribute('aria-pressed','true');
    await visitor.screenshot({path:`docs/evidence/${info.project.name}-creator-second-player-clear.png`,fullPage:true});
    const scores = await (await visitor.request.get(`/api/holes/${saved.id}/scores`)).json();
    expect(scores).toEqual(expect.arrayContaining([expect.objectContaining({name:second.name,strokes:1,penalties:0,timingClass:'connected'})]));
    await visitor.getByRole('button',{name:'Play',exact:true}).click();
    await visitor.getByRole('button',{name:'Top rated creators',exact:true}).click();
    const ratedCard = visitor.locator('.hole-card').filter({has:visitor.getByRole('heading',{name:title,exact:true})});
    await expect(ratedCard).toContainText('★ 5.0 · 1 ratings');
    await ratedCard.click();await ready(visitor);
    await expect(visitor).toHaveURL(new RegExp(`${new URL(shareURL).pathname}$`));
    await expect(visitor.locator('.play-heading h1')).toContainText(title);
    const compactRef = await (await visitor.request.get(`/api/links/resolve/${new URL(visitor.url()).pathname.slice(1)}`)).json();
    expect(compactRef).toMatchObject({kind:'hole',id:saved.id,version:published.version});
    await visitor.reload(); await ready(visitor);
    await expect(visitor.locator('.play-heading h1')).toContainText(title);
    const persistedScores = await (await visitor.request.get(`/api/holes/${saved.id}/scores`)).json();
    expect(persistedScores).toEqual(scores);
    await info.attach('two-session-persisted-result',{body:JSON.stringify({creatorId:creator.id,visitorId:second.id,draftId:saved.id,publishedVersion:published.version,sharePath,scores},null,2),contentType:'application/json'});
  } finally {await visitorContext.close();}

  await dialog.getByRole('button',{name:'Keep building',exact:true}).click();
  if(await page.locator('.editor-fine-tune').getAttribute('open')===null)await page.getByText('Fine tune position & options',{exact:true}).click();
  await page.getByLabel('Selected part X',{exact:true}).fill('4.25');
  await expect(page.getByRole('button',{name:'Publish',exact:true})).toBeDisabled();
  const changed = await save(page,title);
  expect(changed.revision).toBeGreaterThan(saved.revision);
  expect(changed.proofHash).toBeUndefined();
  const rejection = await page.request.post(`/api/drafts/${changed.id}/publish`,{data:{revision:changed.revision}});
  expect(rejection.status()).toBe(422);
  const original = await (await page.request.get(`/api/holes/${saved.id}?v=${published.version}`)).json();
  expect(original.hash).toBe(publishedHash);
  expect(original.objects.find((p: {partId:string}) => p.partId === 'cup').x).toBe(4);
  await page.reload(); await expect(page.getByRole('heading',{name:'Your next little adventure.',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Create',exact:true}).click();
  await expect(page.getByLabel('Hole title',{exact:true})).toHaveValue(title);
  await expect(page.getByRole('button',{name:'Round bumper, owned',exact:true})).toBeVisible();
  await page.screenshot({path:`docs/evidence/${info.project.name}-creator-proof-invalidated.png`,fullPage:true});
});

test('360px touch builder supports place, select, rotate, delete, undo, verified clear and publish', async ({browser},info) => {
  test.setTimeout(120000);
  await mkdir('docs/evidence',{recursive:true});
  const context = await browser.newContext({baseURL,viewport:{width:360,height:800},hasTouch:true});
  const page = await context.newPage();
  try {
    await page.goto('/h/hello-cup?v=2'); await ready(page);
    await page.getByRole('button',{name:'Create',exact:true}).tap();
    await expect(page.getByRole('button',{name:'Test from tee',exact:true})).toBeVisible();
    await placeUsingControls(page,'Straight rail, owned',6,6,true);
    await page.getByRole('button',{name:'Rotate selected part',exact:true}).tap();
    await expect(page.locator('.editor-selected-name')).toContainText('45°');
    await page.getByRole('button',{name:'Delete selected part',exact:true}).tap();
    await expect(page.locator('.editor-selection')).toHaveCount(0);
    await page.getByRole('button',{name:'Undo',exact:true}).tap();
    await page.getByRole('tab',{name:'Objects',exact:true}).tap();
    const rail = page.locator('.editor-object-list').getByRole('listitem').filter({hasText:'6, 6 · 45°'});
    await expect(rail).toHaveCount(1); await rail.tap();
    await expect(page.getByLabel('Selected part X',{exact:true})).toHaveValue('6');
    await page.getByRole('button',{name:'Rotate selected part',exact:true}).tap();
    await expect(page.locator('.editor-selected-name')).toContainText('90°');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({path:`docs/evidence/${info.project.name}-creator-touch-360.png`,fullPage:true});
    await selectCup(page,true);
    await page.getByLabel('Selected part X',{exact:true}).fill('4');
    await page.getByLabel('Selected part Y',{exact:true}).fill('3.5');
    const title = `Touch garden ${info.project.name} ${Date.now()}`;
    const saved = await save(page,title,true);
    await expect(page.getByRole('button',{name:'Publish',exact:true})).toBeDisabled();
    await page.getByRole('button',{name:'Test from tee',exact:true}).tap(); await ready(page);
    await expect(page.locator('.play-heading')).toContainText('CREATOR PLAYTEST');
    await shot(page,-90,41.2,true);
    await expect(page.locator('.reward-row')).toContainText('Verified');
    await page.getByRole('button',{name:'Return to editor',exact:true}).tap();
    await expect(page.getByRole('button',{name:'Publish',exact:true})).toBeEnabled();
    await page.getByRole('button',{name:'Publish',exact:true}).tap();
    const dialog = page.getByRole('dialog',{name:'Your green is live.'});
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(title);
    const share = new URL(await dialog.getByLabel('Share this hole').inputValue());
    expect(share.pathname).toMatch(/^\/[A-Za-z0-9]{7}$/);
    const resolveResponse = await page.request.get(`/api/links/resolve/${share.pathname.slice(1)}`);
    expect(resolveResponse.ok()).toBe(true);
    const resolved: {kind:string;id:string;version:number} = await resolveResponse.json();
    expect(resolved).toMatchObject({kind:'hole',id:saved.id});
    const response = await page.request.get(`/api/holes/${resolved.id}?v=${resolved.version}`);
    expect(response.ok()).toBe(true);
    const published: HoleSnapshot = await response.json();
    expect(published.title).toBe(title);
    expect(published.objects.find(p => p.partId === 'cup')).toMatchObject({x:4,y:3.5});
    expect(published.objects).toEqual(expect.arrayContaining([expect.objectContaining({partId:'rail',x:6,y:6,rotation:90})]));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({path:`docs/evidence/${info.project.name}-creator-touch-published-360.png`,fullPage:true});
    await info.attach('touch-publication',{body:JSON.stringify({width:360,hasTouch:true,title,sharePath:share.pathname+share.search,draftId:saved.id,version:published.version,hash:published.hash}),contentType:'application/json'});
  } finally {await context.close();}
});

test('a two-finger canvas pinch never stamps a construction part', async ({browser},info) => {
  test.skip(info.project.name !== 'chromium','Real multi-touch dispatch is provided by Chromium CDP; Firefox touch controls are covered separately.');
  const context = await browser.newContext({baseURL,viewport:{width:390,height:844},hasTouch:true});
  const page = await context.newPage();
  try {
    await page.goto('/h/hello-cup?v=2'); await ready(page);
    await page.getByRole('button',{name:'Create',exact:true}).tap();
    await placeUsingControls(page,'Straight rail, owned',6,6,true);
    await page.getByRole('tab',{name:'Objects',exact:true}).tap();
    const count = await page.locator('.editor-object-list').getByRole('listitem').count();
    const canvas = page.locator('.editor-board canvas');
    await expect(page.locator('.editor-board .scene-status')).toHaveCount(0);
    await expect(canvas).toBeVisible();
    await canvas.scrollIntoViewIfNeeded();
    let box = await canvas.boundingBox();
    await expect.poll(async () => { box = await canvas.boundingBox(); return !!box; }).toBe(true);
    expect(box).toBeTruthy();
    const x = box!.x+box!.width/2, y = box!.y+box!.height/2;
    const cdp = await context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x-25,y,id:1}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x-25,y,id:1},{x:x+25,y,id:2}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-55,y:y-15,id:1},{x:x+55,y:y+15,id:2}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await expect(page.locator('.editor-object-list').getByRole('listitem')).toHaveCount(count);
    await page.screenshot({path:`docs/evidence/${info.project.name}-creator-pinch.png`,fullPage:true});
  } finally {await context.close();}
});
