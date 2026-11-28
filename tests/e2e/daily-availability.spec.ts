import {expect,test} from '@playwright/test';
import type {DailyCourseView} from '@infini-golf/shared';

test.use({serviceWorkers:'block'});
test('Daily Course explains a service failure and retries without creating a run',async({page})=>{
 let unavailable=true,starts=0;page.on('request',r=>{if(r.url().endsWith('/api/daily/runs')&&r.method()==='POST')starts++;});
 await page.route('**/api/daily',async route=>{if(unavailable)await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'The daily clubhouse is taking a short break.'})});else await route.continue();});
 await page.goto('/daily');await expect(page.getByRole('alert')).toContainText('short break');await expect(page.getByRole('button',{name:'Start today’s course',exact:true})).toHaveCount(0);
 unavailable=false;await page.getByRole('button',{name:'Try again',exact:true}).click();await expect(page.locator('.daily-course-copy h2')).toBeVisible();expect(starts).toBe(0);
});

test('midnight countdown opens the new day and removes the stale shared date from the URL',async({page})=>{
 await page.goto('/daily');await expect(page.locator('.daily-course-copy h2')).toBeVisible();
 const today:DailyCourseView=await(await page.request.get('/api/daily')).json(),yesterday=today.archive[0].date;
 // Only the displayed clock in a public response is accelerated. Actual cutoff/ranking is tested with server clocks.
 await page.clock.install();await page.route('**/api/daily?date='+yesterday,async route=>{const response=await route.fetch(),body:DailyCourseView=await response.json();await route.fulfill({response,json:{...body,archived:false,serverNow:new Date(Date.parse(body.resetAt)-1500).toISOString()}});});
 await page.goto('/daily?date='+yesterday);await expect(page.locator('.daily-course-copy')).toContainText(yesterday);await page.clock.fastForward(2500);
 await expect(page).toHaveURL(/\/daily$/);await expect(page.locator('.daily-course-copy')).toContainText(today.date);
 await page.reload();await expect(page.locator('.daily-course-copy')).toContainText(today.date);
});
