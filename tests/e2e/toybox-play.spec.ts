import {expect,test,type Page} from '@playwright/test';
import solutions from '../../packages/content/src/solutions.json' with {type:'json'};

async function shot(page:Page,x:number,y:number){
 if(!await page.getByLabel('Aim degrees',{exact:true}).isVisible())await page.getByRole('button',{name:'Aim controls',exact:true}).click();
 await expect(page.getByRole('button',{name:'Shoot',exact:true})).toBeEnabled();
 await page.getByLabel('Aim degrees',{exact:true}).fill(String(Math.atan2(y,x)*180/Math.PI));await page.getByLabel('Power percent',{exact:true}).fill(String(Math.hypot(x,y)/10));
 const before=await page.getByTestId('strokes').innerText();await page.getByRole('button',{name:'Shoot',exact:true}).click();await expect(page.getByTestId('strokes')).not.toHaveText(before);
}
for(const id of ['uphill-garden','skybridge','loop-the-loop','catnap-meadows'] as const){
 test(id+' renders and clears through visible putting controls with server verification',async({page},info)=>{
  test.setTimeout(90000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/h/'+id+'?v=1');await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();await expect(page.locator('.scene-status')).toHaveCount(0);
  await page.screenshot({path:'docs/evidence/toybox-'+id+'-'+info.project.name+'.png',fullPage:true});
  for(const command of solutions[id].commands){expect(command.type).toBe('shot');await shot(page,command.x,command.y);}
  await expect(page.locator('.reward-row')).toContainText('Verified');await expect(page.getByTestId('strokes')).toContainText(solutions[id].commands.length+' /');expect(errors).toEqual([]);
  await info.attach('new-hole-verified',{body:JSON.stringify({id,strokes:await page.getByTestId('strokes').innerText(),result:await page.locator('.result-card').innerText()}),contentType:'application/json'});
 });
}
test('windmill renders and accepts a real putt without errors',async({page},info)=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/h/windmill-way?v=1');await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();await expect(page.locator('.scene-status')).toHaveCount(0);
 await page.screenshot({path:'docs/evidence/toybox-windmill-'+info.project.name+'.png',fullPage:true});await shot(page,500,0);
 await expect(page.getByTestId('strokes')).toHaveText('1 / 12');await expect(page.getByRole('button',{name:'Shoot',exact:true})).toBeEnabled();expect(errors).toEqual([]);
});
