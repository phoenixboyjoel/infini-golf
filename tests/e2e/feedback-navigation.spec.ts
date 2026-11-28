import {expect,test} from '@playwright/test';
test.use({serviceWorkers:'block'});
test('all six navigation tabs fit phone, tablet and desktop widths and feedback survives browser history',async({page})=>{
 await page.goto('/feedback');
 await expect(page.getByRole('heading',{name:'Player feedback',exact:true})).toBeVisible();
 for(const width of [360,768,900,1024,1366]){
  await page.setViewportSize({width,height:900});
  const nav=page.getByRole('navigation',{name:'Main navigation',exact:true});
  await expect(nav.getByRole('button')).toHaveCount(6);
  await expect(nav.getByRole('button').nth(3)).toHaveText('Friends');
  await expect(nav.getByRole('button').nth(4)).toHaveText('Player Feedback');
  await expect(nav.getByRole('button').nth(5)).toHaveText('Club');
  await expect(nav.getByRole('button',{name:'Player Feedback',exact:true})).toBeVisible();
  await expect(nav.getByRole('button',{name:/admin|inbox|staff/i})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`No overflow at ${width}px`).toBe(true);
  const bounds=await nav.boundingBox();expect(bounds!.x).toBeGreaterThanOrEqual(0);expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(width);
 }
 await page.getByRole('navigation',{name:'Main navigation',exact:true}).getByRole('button',{name:'Play',exact:true}).click();
 await expect(page).toHaveURL(/\/$/);
 await page.goBack();await expect(page).toHaveURL(/\/feedback$/);await expect(page.getByRole('heading',{name:'Player feedback',exact:true})).toBeVisible();
 await page.reload();await expect(page.getByRole('heading',{name:'Player feedback',exact:true})).toBeVisible();
});
