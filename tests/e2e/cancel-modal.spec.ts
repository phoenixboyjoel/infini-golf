import {expect,test} from '@playwright/test';

test('Escape closes settings during numeric aiming, then cancels the resumed aim without pausing',async({page})=>{
 await page.goto('/h/hello-cup?v=2');await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();await expect(page.locator('.scene-status')).toHaveCount(0);
 await page.getByRole('button',{name:'Aim controls',exact:true}).click();await page.getByLabel('Power percent',{exact:true}).fill('82');
 await page.getByRole('button',{name:'Settings',exact:true}).click();await expect(page.getByRole('dialog',{name:'Make yourself comfortable.'})).toBeVisible();await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByRole('img',{name:/Miniature golf course/}).focus();await page.keyboard.press('Escape');await expect(page.getByRole('meter',{name:'Shot power',exact:true})).toHaveAttribute('data-active','false');await expect(page.getByRole('button',{name:'Resume',exact:true})).toHaveCount(0);await expect(page.getByTestId('strokes')).toHaveText('0 / 12');
});
