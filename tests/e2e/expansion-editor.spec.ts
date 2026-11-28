import {expect, test, type Page} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import type {Draft} from '@infini-golf/shared';

test.use({baseURL: process.env.E2E_ORIGIN || 'http://127.0.0.1:3100', viewport: {width:360,height:800}, hasTouch:true});

async function ready(page:Page) {
  await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();
  await expect(page.locator('.profile-chip')).toContainText('LEVEL');
  await expect(page.locator('.scene-status')).toHaveCount(0);
}
async function enterEditor(page:Page) {
  await page.getByRole('button',{name:'Create',exact:true}).tap();
  await expect(page.getByRole('region',{name:'Course builder'})).toBeVisible();
  await expect(page.locator('.scene-status')).toHaveCount(0);
}
async function save(page:Page,title:string) {
  await page.getByLabel('Hole title',{exact:true}).fill(title);
  const button=page.getByTitle('Save draft now');
  await expect(button).toBeEnabled();await button.tap();await expect(button).toHaveText('Saved');
  const result=await page.request.get('/api/drafts');expect(result.ok()).toBe(true);
  const drafts:Draft[]=await result.json(),draft=drafts.find(d=>d.hole.title===title);expect(draft).toBeTruthy();return draft!;
}
async function place(page:Page,name:string,x:number,y:number) {
  await page.getByRole('tab',{name:'Parts',exact:true}).tap();
  await page.getByRole('button',{name,exact:true}).tap();
  const details=page.locator('.editor-coordinate-place');
  if(await details.getAttribute('open')===null)await details.locator('summary').tap();
  await page.getByLabel('Placement X',{exact:true}).fill(String(x));await page.getByLabel('Placement Y',{exact:true}).fill(String(y));
  await details.getByRole('button',{name:'Place',exact:true}).tap();
}

test('touch builder grows to 64 tiles, retains elevated terrain and prevents a destructive shrink',async({page},info)=>{
  test.setTimeout(90000);await mkdir('docs/evidence',{recursive:true});
  await page.goto('/h/hello-cup?v=2');await ready(page);await enterEditor(page);
  const title=`Raised garden ${info.project.name} ${Date.now()}`,original=await save(page,title);
  await page.getByRole('tab',{name:'Details',exact:true}).tap();
  await page.getByLabel('Board width',{exact:true}).fill('64');await page.getByLabel('Board height',{exact:true}).fill('64');
  await page.getByRole('button',{name:'Resize board',exact:true}).tap();
  await expect(page.locator('.editor-board-badge')).toContainText('64 × 64');
  const resized=await save(page,title);expect(resized.hole.surfaces).toEqual(original.hole.surfaces);expect(resized.hole.objects).toEqual(original.hole.objects);

  await page.getByLabel('Build height',{exact:true}).fill('2');
  await place(page,'Fairway, owned',40.5,42.5);
  const scene=page.getByTestId('course-scene'),canvas=scene.locator('canvas');await canvas.scrollIntoViewIfNeeded();
  await expect(scene).toHaveAttribute('data-ball-x',/^-?\d+(\.\d+)?$/);
  const beforePan={x:Number(await scene.getAttribute('data-ball-x')),y:Number(await scene.getAttribute('data-ball-y'))},bounds=(await canvas.boundingBox())!;
  await page.keyboard.down('Shift');await page.mouse.move(bounds.x+bounds.width*.5,bounds.y+bounds.height*.5);await page.mouse.down();await page.mouse.move(bounds.x+bounds.width*.5+40,bounds.y+bounds.height*.5+15,{steps:8});await page.mouse.up();await page.keyboard.up('Shift');
  await expect.poll(async()=>Math.hypot(Number(await scene.getAttribute('data-ball-x'))-beforePan.x,Number(await scene.getAttribute('data-ball-y'))-beforePan.y)).toBeGreaterThan(15);
  const panned={x:Number(await scene.getAttribute('data-ball-x')),y:Number(await scene.getAttribute('data-ball-y'))};
  await place(page,'Straight rail, owned',40.5,42.5);
  await expect(page.locator('.scene-status')).toHaveCount(0);
  await expect.poll(async()=>Math.hypot(Number(await scene.getAttribute('data-ball-x'))-panned.x,Number(await scene.getAttribute('data-ball-y'))-panned.y)).toBeLessThan(2);
  await expect(page.getByLabel('Selected part height',{exact:true})).toHaveValue('2');
  await page.getByRole('button',{name:'Rotate selected part',exact:true}).tap();
  await page.getByLabel('Selected part height',{exact:true}).fill('3');
  await expect(page.locator('.editor-selected-name')).toContainText('Height 3');
  await page.getByRole('button',{name:'Follow floor',exact:true}).tap();
  await expect(page.getByLabel('Selected part height',{exact:true})).toHaveValue('2');
  await page.getByRole('button',{name:'Undo',exact:true}).tap();
  await expect(page.getByLabel('Selected part height',{exact:true})).toHaveValue('3');
  const elevated=await save(page,title);
  expect(elevated.hole.surfaces).toEqual(expect.arrayContaining([{x:40,y:42,kind:'fairway',elevation:2}]));
  expect(elevated.hole.objects).toEqual(expect.arrayContaining([expect.objectContaining({partId:'rail',x:40.5,y:42.5,elevation:3,rotation:45})]));
  expect(elevated.hole.physicsVersion).toContain('ig2');

  await page.getByRole('tab',{name:'Details',exact:true}).tap();
  await page.getByLabel('Board width',{exact:true}).fill('12');await page.getByLabel('Board height',{exact:true}).fill('12');
  await page.getByRole('button',{name:'Resize board',exact:true}).tap();
  await expect(page.locator('.editor-notice')).toContainText('your layout has been kept');
  await expect(page.locator('.editor-board-badge')).toContainText('64 × 64');
  const intact=await save(page,title);expect(intact.hole).toEqual(elevated.hole);
  await page.reload();await expect(page.getByRole('heading',{name:'Your next little adventure.',exact:true})).toBeVisible();await enterEditor(page);
  await expect(page.locator('.editor-board-badge')).toContainText('64 × 64');
  await page.getByRole('tab',{name:'Objects',exact:true}).tap();
  const rail=page.getByRole('listitem').filter({hasText:'40.5, 42.5 · 45° · Height 3'});await expect(rail).toBeVisible();await rail.tap();
  await expect(page.getByLabel('Selected part height',{exact:true})).toHaveValue('3');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:`docs/evidence/${info.project.name}-expanded-elevated-editor-360.png`,fullPage:true});
  await info.attach('raised-layout-retained',{body:JSON.stringify({draftId:intact.id,width:intact.hole.width,height:intact.hole.height,floor:intact.hole.surfaces.find(s=>s.x===40&&s.y===42),part:intact.hole.objects.find(p=>p.x===40.5&&p.y===42.5)}),contentType:'application/json'});
});

test('the explicit large-board template creates a full rendered green and Undo restores the original',async({page},info)=>{
  await page.goto('/h/hello-cup?v=2');await ready(page);await enterEditor(page);
  const title=`Large template ${info.project.name} ${Date.now()}`,original=await save(page,title);
  await page.getByRole('tab',{name:'Details',exact:true}).tap();
  await page.getByLabel('Board width',{exact:true}).fill('64');await page.getByLabel('Board height',{exact:true}).fill('64');
  await page.getByText('Replace with a template',{exact:true}).tap();await page.getByRole('button',{name:'Apply board',exact:true}).tap();
  await expect(page.locator('.editor-board-badge')).toContainText('64 × 64');await expect(page.locator('.scene-status')).toHaveCount(0);
  const full=await save(page,title);expect(full.hole.surfaces).toHaveLength(62*62);expect(full.hole.objects.filter(p=>p.partId==='rail')).toHaveLength(52);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Undo',exact:true}).tap();await expect(page.locator('.editor-board-badge')).toContainText('12 × 12');
  const restored=await save(page,title);expect(restored.hole.surfaces).toEqual(original.hole.surfaces);expect(restored.hole.objects).toEqual(original.hole.objects);
});

test('a real uphill clear earns the ramp, windmill, loop and cat for configurable raised construction',async({page},info)=>{
  test.setTimeout(90000);await mkdir('docs/evidence',{recursive:true});
  await page.goto('/h/uphill-garden?v=1');await ready(page);
  await expect(page.locator('.play-heading h1')).toContainText('Uphill Garden');
  await page.getByRole('button',{name:'Aim controls',exact:true}).tap();
  await page.getByLabel('Aim degrees',{exact:true}).fill('-90');await page.getByLabel('Power percent',{exact:true}).fill('67');
  await page.getByRole('button',{name:'Shoot',exact:true}).tap();await expect(page.locator('.reward-row')).toContainText('Verified');
  const earned=await (await page.request.get('/api/collection')).json();
  expect(earned.entitlements.map((e:{partId:string})=>e.partId)).toEqual(expect.arrayContaining(['ramp','windmill','loop','cat']));
  await page.getByRole('button',{name:'Build with this',exact:true}).tap();
  await expect(page.getByRole('region',{name:'Course builder'})).toBeVisible();
  await place(page,'Garden ramp, owned',6,6);
  await page.getByLabel('Ramp length',{exact:true}).fill('4');await page.getByLabel('Track width',{exact:true}).fill('2.4');await page.getByLabel('Ramp rise',{exact:true}).fill('2');
  await page.getByLabel('Feature direction',{exact:true}).selectOption('90');
  await expect(page.locator('.editor-feature-controls')).toContainText('height 0 to 2');
  await page.getByRole('tab',{name:'Objects',exact:true}).tap();
  await page.locator('.editor-object-list').getByRole('listitem').filter({hasText:/^Cup\s/}).tap();
  await page.getByLabel('Selected part X',{exact:true}).fill('6');await page.getByLabel('Selected part Y',{exact:true}).fill('6');
  await expect(page.getByLabel('Selected part height',{exact:true})).toHaveValue('1');
  await expect(page.getByRole('button',{name:'Follow floor',exact:true})).toBeDisabled();
  await page.getByLabel('Build height',{exact:true}).fill('2');await place(page,'Fairway, owned',6.5,8.5);
  await place(page,'Sleepy cat, owned',6.5,8.5);
  await expect(page.getByLabel('Selected part height',{exact:true})).toHaveValue('2');
  await page.getByLabel('Build height',{exact:true}).fill('0');
  await place(page,'Windmill, owned',9,7);await place(page,'Loop-de-loop, owned',9,3);
  const saved=await save(page,`New toys ${info.project.name} ${Date.now()}`);
  expect(saved.hole.objects).toEqual(expect.arrayContaining([
    expect.objectContaining({partId:'ramp',x:6,y:6,elevation:0,rotation:90,config:expect.objectContaining({length:4,width:2.4,rise:2})}),
    expect.objectContaining({partId:'cat',x:6.5,y:8.5,elevation:2}),expect.objectContaining({partId:'windmill'}),expect.objectContaining({partId:'loop'})
  ]));
  await expect(page.locator('.editor-validation[open]')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:`docs/evidence/${info.project.name}-earned-raised-features-360.png`,fullPage:true});
});
