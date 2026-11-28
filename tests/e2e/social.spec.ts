import {test, expect, type Page} from '@playwright/test';
import {mkdir, writeFile} from 'node:fs/promises';
import solutions from '../../packages/content/src/solutions.json' with {type:'json'};

const baseURL = process.env.CREATOR_QA_URL || process.env.E2E_ORIGIN || 'http://127.0.0.1:3100';
test.use({baseURL});
type HoleId = keyof typeof solutions;
async function ready(page: Page) {
  await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();
  await expect(page.locator('.scene-status')).toHaveCount(0);
}
async function clearThroughControls(page: Page, holeId: HoleId) {
  await ready(page);
  for (const command of solutions[holeId].commands) {
    if (command.type !== 'shot') throw Error('This UI acceptance helper only supports visible putting commands.');
    if (!await page.getByLabel('Aim degrees',{exact:true}).isVisible()) await page.getByRole('button',{name:'Aim controls',exact:true}).click();
    await expect(page.getByRole('button',{name:'Shoot',exact:true})).toBeEnabled();
    await page.getByLabel('Aim degrees',{exact:true}).fill(String(Math.atan2(command.y,command.x)*180/Math.PI));
    await page.getByLabel('Power percent',{exact:true}).fill(String(Math.hypot(command.x,command.y)/10));
    const before = await page.getByTestId('strokes').innerText();
    await page.getByRole('button',{name:'Shoot',exact:true}).click();
    await expect(page.getByTestId('strokes')).not.toHaveText(before);
  }
  await expect(page.locator('.reward-row')).toContainText('Verified');
}
async function openScorecard(page: Page, title: string) {
  await page.getByRole('button',{name:'Friends',exact:true}).click();
  await expect(page.locator('.gm-loading')).toHaveCount(0);
  await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
  const card = page.locator('.gm-challenge-card').filter({has:page.getByRole('heading',{name:title,exact:true})});
  if (await card.isVisible()) await card.click();
  await expect(page.locator('.gm-scorecard h2')).toHaveText(title);
}

test('three distinct frozen holes support two friends, partial resume, verified totals and rematch', async ({page,browser},info) => {
  test.setTimeout(180000);
  await mkdir('docs/evidence',{recursive:true});
  const title = `Friendly QA ${info.project.name} ${Date.now()}`;
  await page.goto('/h/hello-cup?v=2'); await ready(page);
  await page.getByRole('button',{name:'Friends',exact:true}).click();
  await page.getByRole('button',{name:'New challenge',exact:true}).click();
  const creator = page.getByRole('dialog',{name:'Make a little friendly challenge.'});
  await creator.getByLabel('Challenge name').fill(title);
  while (await creator.getByRole('button',{name:/Remove hole/}).count()) await creator.getByRole('button',{name:/Remove hole/}).first().click();
  for (const name of ['Hello, Cup','Bank on It','Sand Wishes']) {
    await creator.getByLabel('Search challenge holes').fill(name);
    await creator.locator('.gm-available-holes button').filter({hasText:name}).click();
  }
  await expect(creator.locator('.gm-chosen-holes li')).toHaveCount(3);
  await creator.getByRole('button',{name:'Create private invitation',exact:true}).click();
  await expect(page.locator('.gm-scorecard h2')).toHaveText(title);
  const cards = await (await page.request.get('/api/challenges')).json();
  const challenge = cards.find((c: {title:string}) => c.title === title);
  expect(challenge.holes.map((r: {holeId:string}) => r.holeId)).toEqual(['hello-cup','bank-on-it','sand-wishes']);
  const token = challenge.token,expectedScores=(['hello-cup','bank-on-it','sand-wishes'] as const).map(id=>solutions[id].commands.filter(c=>c.type==='shot').length),expectedTotal=expectedScores.reduce((n,v)=>n+v,0);
  await page.getByRole('button',{name:'Play hole 1',exact:true}).click();
  await clearThroughControls(page,'hello-cup');
  await page.getByRole('button',{name:'View scorecard',exact:true}).click();
  await page.reload(); await expect(page.getByRole('heading',{name:'Your next little adventure.',exact:true})).toBeVisible();
  await openScorecard(page,title);
  await expect(page.locator('.gm-table-scroll .is-you')).toContainText('1/3 played');
  await expect(page.getByRole('button',{name:'Play hole 2',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Play hole 2',exact:true}).click();
  await clearThroughControls(page,'bank-on-it');
  await openScorecard(page,title);
  await page.getByRole('button',{name:'Play hole 3',exact:true}).click();
  await clearThroughControls(page,'sand-wishes');
  await openScorecard(page,title);
  await expect(page.locator('.gm-table-scroll .is-you')).toContainText('Finished');
  await expect(page.getByRole('button',{name:'Create rematch',exact:true})).toBeVisible();

  const otherContext = await browser.newContext({baseURL,viewport:{width:390,height:844}});
  const other = await otherContext.newPage();
  try {
    await other.goto(`/challenge/${token}`);
    await expect(other.getByRole('button',{name:'Accept & join',exact:true})).toBeVisible();
    await other.getByRole('button',{name:'Accept & join',exact:true}).click();
    for (const [index,id] of (['hello-cup','bank-on-it','sand-wishes'] as const).entries()) {
      if (!await other.getByRole('button',{name:`Play hole ${index+1}`,exact:true}).isVisible()) await openScorecard(other,title);
      await other.getByRole('button',{name:`Play hole ${index+1}`,exact:true}).click();
      await clearThroughControls(other,id);
      await openScorecard(other,title);
    }
    const final = await (await other.request.get(`/api/challenges/${token}`)).json();
    expect(final.participants).toHaveLength(2);
    expect(new Set(final.participants.map((p: {id:string}) => p.id)).size).toBe(2);
    for (const player of final.participants) {expect(player.finished).toBe(true);expect(player.completed).toBe(true);expect(player.strokes).toBe(expectedTotal);expect(player.scores.map((s: {strokes:number}) => s.strokes)).toEqual(expectedScores);}
    expect(final.winnerId).toBeTruthy();
    await expect(other.locator('.gm-winner')).toBeVisible();
    expect(await other.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await other.screenshot({path:`docs/evidence/${info.project.name}-challenge-scorecard-390.png`,fullPage:true});
    await writeFile(`docs/evidence/${info.project.name}-challenge-persisted.json`,JSON.stringify(final,null,2));
    await other.getByRole('button',{name:'Create rematch',exact:true}).click();
    await expect(other.locator('.gm-scorecard h2')).toHaveText(`Rematch: ${title}`.slice(0,60));
    const rematches = await (await other.request.get('/api/challenges')).json();
    const rematch = rematches.find((c: {token:string}) => c.token !== token);
    expect(rematch).toBeTruthy(); expect(rematch.holes).toEqual(final.holes); expect(rematch.participants[0].scores).toEqual([]);
  } finally {await otherContext.close();}
});

test('seeded expedition branch, verified budget, perk and refresh resume remain separate from classic rewards',async({page},info) => {
  test.setTimeout(90000);
  await page.goto('/h/hello-cup?v=2'); await ready(page);
  await page.getByRole('button',{name:'Play',exact:true}).click();
  await page.getByRole('button',{name:/Take the scenic route/}).click();
  await page.getByLabel('Expedition seed').fill('2');
  await page.getByRole('button',{name:'Start an expedition',exact:true}).click();
  await expect(page.locator('.gm-branch')).toHaveCount(2);
  await expect(page.locator('.gm-tour-header')).toContainText('SEED 2');
  await page.screenshot({path:`docs/evidence/${info.project.name}-expedition-choice.png`,fullPage:true});
  await page.locator('.gm-branch').first().getByRole('button',{name:'Take this path',exact:true}).click();
  await expect(page).toHaveURL(/expedition=/);
  const selectedId=new URL(page.url()).pathname.split('/')[2] as HoleId,expectedStrokes=solutions[selectedId].commands.length;
  await clearThroughControls(page,selectedId);
  await expect(page.locator('.reward-row')).toContainText('+0 XP');
  await page.getByRole('button',{name:'Continue tour',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Pick your next advantage.',exact:true})).toBeVisible();
  const before = await (await page.request.get('/api/expeditions')).json();
  const run = before.runs[0];
  expect(run.seed).toBe(2); expect(run.stage).toBe(1); expect(run.budget).toBe(20-expectedStrokes); expect(run.history[0].strokes).toBe(expectedStrokes);
  const perkName = await page.locator('.gm-perk-option h3').first().innerText();
  await page.locator('.gm-perk-option').first().click();
  await expect(page.locator('.gm-branch')).toHaveCount(2);
  await expect(page.locator('.gm-pocket')).toContainText(perkName);
  await page.reload(); await expect(page.getByRole('heading',{name:'Your next little adventure.',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Play',exact:true}).click();
  await page.getByRole('button',{name:/Take the scenic route/}).click();
  await expect(page.locator('.gm-tour-header')).toContainText('SEED 2');
  await expect(page.locator('.gm-pocket')).toContainText(perkName);
  const after = await (await page.request.get(`/api/expeditions/${run.id}`)).json();
  expect(after.stage).toBe(1); expect(after.status).toBe('choosing'); expect(after.perks).toHaveLength(1);
  const profile = await (await page.request.get('/api/session')).json();
  expect(profile.firstClears).toEqual([]); expect(profile.xp).toBe(0); expect(profile.coins).toBe(0); expect(profile.entitlements).toEqual([]);
  await page.screenshot({path:`docs/evidence/${info.project.name}-expedition-perk-resume.png`,fullPage:true});
  await writeFile(`docs/evidence/${info.project.name}-expedition-resume.json`,JSON.stringify({run:after,profile},null,2));
});
