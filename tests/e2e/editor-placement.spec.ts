import {expect,test,type Page} from '@playwright/test';
import type {Draft} from '@infini-golf/shared';

test.use({baseURL:process.env.E2E_ORIGIN||'http://127.0.0.1:3100'});
async function open(page:Page,title:string){await page.goto('/h/hello-cup?v=2');await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();await page.getByRole('button',{name:'Create',exact:true}).click();await page.getByLabel('Hole title',{exact:true}).fill(title);await page.getByRole('button',{name:'Top view',exact:true}).click();await expect(page.locator('.scene-status')).toHaveCount(0);return save(page,title);}
async function save(page:Page,title:string){const button=page.getByTitle('Save draft now');await expect(button).toBeEnabled();await button.click();await expect(button).toHaveText('Saved');const response=await page.request.get('/api/drafts');expect(response.ok()).toBe(true);return (await response.json() as Draft[]).find(d=>d.hole.title===title)!;}
async function center(page:Page){const canvas=page.locator('.editor-board canvas');await canvas.scrollIntoViewIfNeeded();const box=(await canvas.boundingBox())!;return {canvas,box,x:box.x+box.width/2,y:box.y+box.height/2};}
async function preview(page:Page){const scene=page.getByTestId('course-scene');await expect(scene).toHaveAttribute('data-preview-valid','true');return {x:Number(await scene.getAttribute('data-preview-x')),y:Number(await scene.getAttribute('data-preview-y'))};}

test('pick, rotate ghost, place, drag and duplicate without accidental extra parts',async({page},info)=>{
  const title=`Easy placement ${info.project.name} ${Date.now()}`,original=await open(page,title);
  await page.getByRole('button',{name:'Straight rail, owned',exact:true}).click();
  let point=await center(page);await page.mouse.move(point.x,point.y);const placed=await preview(page);
  await page.keyboard.press('r');await expect(page.getByRole('button',{name:'Rotate placement preview'})).toContainText('45°');
  const before=await save(page,title);expect(before.hole.objects).toEqual(original.hole.objects);
  point=await center(page);await page.mouse.click(point.x,point.y);
  await expect(page.locator('.editor-selected-name')).toContainText('Straight rail');await expect(page.locator('.editor-fine-tune')).not.toHaveAttribute('open','');
  const first=await save(page,title),rail=first.hole.objects.find(p=>!original.hole.objects.some(q=>q.id===p.id))!;
  expect(rail).toMatchObject({...placed,partId:'rail',rotation:45});

  point=await center(page);await page.mouse.move(point.x,point.y);await page.mouse.down();await page.mouse.move(point.x+55,point.y+20,{steps:8});const moved=await preview(page);await page.mouse.up();
  const afterDrag=await save(page,title);expect(afterDrag.hole.objects.find(p=>p.id===rail.id)).toMatchObject(moved);expect(afterDrag.hole.objects).toHaveLength(original.hole.objects.length+1);
  await page.getByRole('button',{name:'Undo',exact:true}).click();await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(page.locator('.editor-active-tool')).toContainText('Choose a part. Make it yours.');await expect(page.locator('.editor-active-tool')).not.toContainText('Release to move here');await expect(page.locator('.editor-selection')).toHaveCount(0);
  expect((await save(page,title)).hole.objects).toEqual(original.hole.objects);
  await page.getByRole('button',{name:'Redo',exact:true}).click();await page.getByRole('button',{name:'Redo',exact:true}).click();
  expect((await save(page,title)).hole.objects).toEqual(afterDrag.hole.objects);
  await page.getByRole('tab',{name:'Objects',exact:true}).click();await page.getByRole('listitem').last().click();
  await page.keyboard.press('r');await page.keyboard.press('r');const rotated=await save(page,title);expect(rotated.hole.objects.find(p=>p.id===rail.id)?.rotation).toBe(135);
  await page.keyboard.press('ControlOrMeta+d');await expect(page.getByRole('button',{name:'Rotate placement preview'})).toContainText('135°');
  const pendingCopy=await save(page,title);expect(pendingCopy.hole.objects).toEqual(rotated.hole.objects);
  point=await center(page);await page.mouse.move(point.x,point.y);await preview(page);await page.mouse.click(point.x,point.y);
  const duplicated=await save(page,title);expect(duplicated.hole.objects).toHaveLength(original.hole.objects.length+2);
  await page.getByRole('button',{name:'Delete selected part',exact:true}).click();await page.getByRole('button',{name:'Undo',exact:true}).click();
  expect((await save(page,title)).hole.objects).toEqual(duplicated.hole.objects);
  await page.getByRole('tab',{name:'Parts',exact:true}).click();await page.getByRole('button',{name:'Straight rail, owned',exact:true}).click();point=await center(page);await page.mouse.move(point.box.x+3,point.box.y+3);
  await expect(page.getByTestId('course-scene')).toHaveAttribute('data-preview-valid','false');await page.mouse.click(point.box.x+3,point.box.y+3);await page.keyboard.press('Escape');
  expect((await save(page,title)).hole.objects).toEqual(duplicated.hole.objects);await expect(page.getByRole('button',{name:'Done',exact:true})).toHaveCount(0);
});

test('a painted drag is one undo step and Escape cancels an unfinished stroke',async({page},info)=>{
  const title=`Brush gesture ${info.project.name} ${Date.now()}`,original=await open(page,title);
  await page.getByLabel('Build height',{exact:true}).fill('1');await page.getByRole('button',{name:'Fairway, owned',exact:true}).click();let point=await center(page);
  await page.mouse.move(point.x-65,point.y);await page.mouse.down();await page.mouse.move(point.x+65,point.y,{steps:3});await page.mouse.up();
  const painted=await save(page,title);expect(painted.hole.surfaces.filter(s=>s.elevation===1).length).toBeGreaterThan(3);
  await page.getByRole('button',{name:'Undo',exact:true}).click();expect((await save(page,title)).hole.surfaces).toEqual(original.hole.surfaces);
  await page.getByRole('button',{name:'Redo',exact:true}).click();expect((await save(page,title)).hole.surfaces).toEqual(painted.hole.surfaces);
  await page.getByRole('button',{name:'Fairway, owned',exact:true}).click();await page.getByLabel('Build height',{exact:true}).fill('2');point=await center(page);
  await page.mouse.move(point.x-50,point.y+25);await page.mouse.down();await page.mouse.move(point.x+50,point.y+25,{steps:3});await page.keyboard.press('Escape');await page.mouse.up();
  expect((await save(page,title)).hole.surfaces).toEqual(painted.hole.surfaces);
});

test('touch pinch cancels a pending brush stroke without stamping its first tile',async({browser},info)=>{
  test.skip(info.project.name!=='chromium','Native multi-touch dispatch uses Chromium CDP.');
  const context=await browser.newContext({baseURL:process.env.E2E_ORIGIN||'http://127.0.0.1:3100',viewport:{width:360,height:800},hasTouch:true});const page=await context.newPage();
  try{const title=`Pinch brush ${Date.now()}`,original=await open(page,title);await page.getByLabel('Build height',{exact:true}).fill('2');await page.getByRole('button',{name:'Fairway, owned',exact:true}).tap();const point=await center(page),cdp=await context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:point.x-20,y:point.y}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:point.x-20,y:point.y},{id:2,x:point.x+20,y:point.y}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:point.x-50,y:point.y-10},{id:2,x:point.x+50,y:point.y+10}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});expect((await save(page,title)).hole.surfaces).toEqual(original.hole.surfaces);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }finally{await context.close();}
});

test('a saved draft can leave the builder when browser recovery is unavailable',async({page},info)=>{
  await page.addInitScript(()=>{IDBFactory.prototype.open=function(){throw new DOMException('Blocked for recovery regression','SecurityError');} as typeof IDBFactory.prototype.open;});
  const title=`Saved without storage ${info.project.name} ${Date.now()}`,saved=await open(page,title);
  await expect(page.locator('.editor-storage-warning')).toContainText('Browser recovery is unavailable');
  await page.getByRole('button',{name:'Back to game',exact:true}).click();await expect(page.getByRole('region',{name:'Course builder'})).toHaveCount(0);
  const response=await page.request.get(`/api/drafts/${saved.id}`);expect(response.ok()).toBe(true);expect((await response.json()).hole.title).toBe(title);
});

test('import opens a separate draft without an old placement tool or cross-draft undo',async({page},info)=>{
  const title=`Import boundary ${info.project.name} ${Date.now()}`,original=await open(page,title);
  await page.getByRole('button',{name:'Straight rail, owned',exact:true}).click();
  const imported={...original.hole,id:'independent-import-source',title:'Imported separate green'};
  await page.getByRole('tab',{name:'Details',exact:true}).click();
  await page.locator('input[type=file]').setInputFiles({name:'course.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(imported))});
  await expect(page.getByLabel('Hole title',{exact:true})).toHaveValue(/Imported separate green/);
  await expect(page.getByRole('button',{name:'Undo',exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'Redo',exact:true})).toBeDisabled();
  await expect(page.locator('.editor-active-tool')).toContainText('Choose a part. Make it yours.');await expect(page.getByRole('button',{name:'Done',exact:true})).toHaveCount(0);
  const source=await page.request.get(`/api/drafts/${original.id}`);expect((await source.json()).hole.title).toBe(title);
});
