import {expect,test,type Page} from '@playwright/test';
import type {Draft} from '@infini-golf/shared';

test.use({baseURL:process.env.E2E_ORIGIN||'http://127.0.0.1:3100'});
async function save(page:Page,title:string){const button=page.getByTitle('Save draft now');await expect(button).toBeEnabled();await button.click();await expect(button).toHaveText('Saved');const response=await page.request.get('/api/drafts');expect(response.ok()).toBe(true);return (await response.json() as Draft[]).find(d=>d.hole.title===title)!;}

for(const width of [1280,360])test(`camera and part rotation have visible separate controls at ${width}px`,async({page},info)=>{
  await page.setViewportSize({width,height:850});await page.goto('/h/hello-cup?v=2');
  await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();await page.getByRole('button',{name:'Create',exact:true}).click();
  const title=`Rotation controls ${width} ${info.project.name} ${Date.now()}`;await page.getByLabel('Hole title',{exact:true}).fill(title);const original=await save(page,title);
  const toolbar=page.getByRole('toolbar',{name:'Building tools'}),left=toolbar.getByRole('button',{name:'Rotate view left',exact:true}),right=toolbar.getByRole('button',{name:'Rotate view right',exact:true}),partRotate=toolbar.getByRole('button',{name:'Rotate part',exact:true}),scene=page.getByTestId('course-scene');
  await expect(left).toContainText('Rotate view left');await expect(right).toContainText('Rotate view right');await expect(partRotate).toContainText('Rotate');await expect(partRotate).toBeDisabled();await expect(partRotate).toHaveAttribute('title',/Choose a part or select/);
  await expect(scene).toHaveAttribute('data-camera-rotation','0');
  const before=await scene.getAttribute('data-ball-x');await right.click();await expect(scene).toHaveAttribute('data-camera-rotation','45');await expect.poll(()=>scene.getAttribute('data-ball-x')).not.toBe(before);
  await left.click();await expect(scene).toHaveAttribute('data-camera-rotation','0');
  await toolbar.getByRole('button',{name:'Top view',exact:true}).click();await right.click();await expect(scene).toHaveAttribute('data-camera-rotation','45');
  const viewed=await save(page,title);expect(viewed.hole).toEqual(original.hole);expect(viewed.revision).toBe(original.revision);

  await page.getByRole('button',{name:'Straight rail, owned',exact:true}).click();await expect(partRotate).toBeEnabled();await partRotate.click();
  const previewRotate=page.getByRole('button',{name:'Rotate placement preview',exact:true});await expect(previewRotate).toContainText('Rotate · 45°');
  await page.locator('.editor-coordinate-place summary').click();await page.getByLabel('Placement X',{exact:true}).fill('5.5');await page.getByLabel('Placement Y',{exact:true}).fill('5.5');await page.locator('.editor-coordinate-place').getByRole('button',{name:'Place',exact:true}).click();
  let draft=await save(page,title);const rail=draft.hole.objects.find(p=>!original.hole.objects.some(q=>q.id===p.id))!;expect(rail.rotation).toBe(45);
  await partRotate.click();draft=await save(page,title);expect(draft.hole.objects.find(p=>p.id===rail.id)?.rotation).toBe(90);
  await page.keyboard.press('r');draft=await save(page,title);expect(draft.hole.objects.find(p=>p.id===rail.id)?.rotation).toBe(135);
  await toolbar.getByRole('button',{name:'Undo',exact:true}).click();draft=await save(page,title);expect(draft.hole.objects.find(p=>p.id===rail.id)?.rotation).toBe(90);
  await page.getByRole('button',{name:'Fairway, owned',exact:true}).click();await expect(partRotate).toBeDisabled();await expect(partRotate).toHaveAttribute('title',/Ground paint has no rotation/);await expect(right).toBeEnabled();
  const beforeTurn=await save(page,title);await scene.scrollIntoViewIfNeeded();const box=(await scene.boundingBox())!;const x=box.x+box.width*.5,y=box.y+box.height*.5;const angle=Number(await scene.getAttribute('data-camera-rotation'));
  await page.mouse.move(x,y);await page.mouse.down({button:'right'});await page.mouse.move(x+100,y,{steps:8});await page.mouse.up({button:'right'});
  await expect(scene).toHaveAttribute('data-camera-rotation',String((angle+40)%360));const afterTurn=await save(page,title);expect(afterTurn.hole).toEqual(beforeTurn.hole);expect(afterTurn.revision).toBe(beforeTurn.revision);
  await toolbar.scrollIntoViewIfNeeded();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
