import {test, expect, type Page} from '@playwright/test';
import {mkdir, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const baseURL = process.env.CREATOR_QA_URL || process.env.E2E_ORIGIN || 'http://127.0.0.1:3100';

async function ready(page: Page) {
  await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();
  await expect(page.locator('.scene-status')).toHaveCount(0);
}
async function putt(page: Page, angle: number, power: number) {
  if (!await page.getByLabel('Aim degrees',{exact:true}).isVisible()) await page.getByRole('button',{name:'Aim controls',exact:true}).click();
  await expect(page.getByRole('button',{name:'Shoot',exact:true})).toBeEnabled();
  await page.getByLabel('Aim degrees',{exact:true}).fill(String(angle));
  await page.getByLabel('Power percent',{exact:true}).fill(String(power));
  // These short holds make the unedited recording readable; assertions drive synchronization.
  await page.waitForTimeout(600);
  await page.getByRole('button',{name:'Shoot',exact:true}).click();
}

test('record the real play, earn, build, verify and publish loop',async({browser},info) => {
  test.skip(info.project.name !== 'chromium','The demonstration artifact is recorded once in Chromium.');
  test.setTimeout(150000);
  await mkdir('docs/evidence',{recursive:true});
  const context = await browser.newContext({baseURL,viewport:{width:1440,height:1000},recordVideo:{dir:info.outputPath('capture'),size:{width:1440,height:1000}}});
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  const page = await context.newPage();
  const video = page.video();
  let complete = false;
  try {
    await page.goto('/h/hello-cup?v=2'); await ready(page);
    await page.evaluate(() => document.fonts.ready);
    const loading = await page.evaluate(() => {
      const entries = [...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')]
        .map(entry => {
          const timing = entry as PerformanceResourceTiming;
          return {url:timing.name,type:timing.entryType,initiatorType:timing.initiatorType,transferBytes:timing.transferSize,encodedBodyBytes:timing.encodedBodySize,decodedBodyBytes:timing.decodedBodySize,durationMs:timing.duration,responseEndMs:timing.responseEnd};
        });
      return {observedAtMs:performance.now(),entries};
    });
    const total = (entries: typeof loading.entries) => entries.reduce((sum,r) => ({transferBytes:sum.transferBytes+r.transferBytes,encodedBodyBytes:sum.encodedBodyBytes+r.encodedBodyBytes,decodedBodyBytes:sum.decodedBodyBytes+r.decodedBodyBytes}),{transferBytes:0,encodedBodyBytes:0,decodedBodyBytes:0});
    await writeFile('docs/evidence/initial-playable-network.json',JSON.stringify({
      capturedAt:new Date().toISOString(),browser:info.project.name,viewport:{width:1440,height:1000},url:baseURL,
      conditions:'Fresh browser context; ordinary unthrottled local production server on Windows. Captured from page/navigation Resource Timing after the real playable course mounts and requested fonts finish, before the first stroke or opening lazy editor/game modes. This is not a mobile startup benchmark.',
      scope:'Page/navigation requests only. Resource Timing does not include service-worker background fetches, browser chrome requests, or network-protocol overhead.',
      definitions:{transferBytes:'PerformanceResourceTiming.transferSize: response body plus reported response-header bytes; cached or cross-origin resources without Timing-Allow-Origin may report zero.',encodedBodyBytes:'Actual reported HTTP response payload bytes before decoding content encoding.',decodedBodyBytes:'Reported response payload bytes after removing content encoding; not GPU memory or parse size.'},
      totals:total(loading.entries),assetTotals:total(loading.entries.filter(r => new URL(r.url).pathname.startsWith('/assets/'))),
      zeroTransferResources:loading.entries.filter(r => r.transferBytes === 0).map(r => r.url),...loading,
    },null,2));
    await page.waitForTimeout(1000);
    await putt(page,-90,41.2);
    await expect(page.locator('.reward-row')).toContainText('Verified');
    await expect(page.locator('.reward-part')).toContainText('The starter kit');
    await page.waitForTimeout(1500);
    await page.getByRole('button',{name:'Next hole',exact:true}).click(); await ready(page);
    await expect(page.locator('.play-heading h1')).toContainText('Bank on It');
    await putt(page,-90,41.2);
    await putt(page,-.31,36.9);
    await expect(page.locator('.reward-row')).toContainText('Verified');
    await expect(page.locator('.reward-part')).toContainText('Round bumper');
    await page.waitForTimeout(1500);
    await page.getByRole('button',{name:'Build with this',exact:true}).click();
    await expect(page.getByRole('region',{name:'Course builder'})).toBeVisible();
    await page.getByRole('button',{name:'Round bumper, owned',exact:true}).click();
    await page.getByText('Place without the canvas',{exact:true}).click();
    await page.getByLabel('Placement X',{exact:true}).fill('8');
    await page.getByLabel('Placement Y',{exact:true}).fill('8');
    await page.locator('.editor-coordinate-place').getByRole('button',{name:'Place',exact:true}).click();
    await expect(page.getByLabel('Selected part X',{exact:true})).toHaveValue('8');
    await page.getByRole('tab',{name:'Objects',exact:true}).click();
    await page.locator('.editor-object-list').getByRole('listitem').filter({hasText:/^Cup\s/}).click();
    await page.getByLabel('Selected part X',{exact:true}).fill('4');
    await page.getByLabel('Selected part Y',{exact:true}).fill('3.5');
    await page.getByLabel('Hole title',{exact:true}).fill('Bumper Garden');
    await page.getByTitle('Save draft now').click();
    await expect(page.getByTitle('Save draft now')).toHaveText('Saved');
    await expect(page.getByRole('button',{name:'Publish',exact:true})).toBeDisabled();
    await page.getByRole('tab',{name:'Parts',exact:true}).click();
    await page.getByLabel('Hole title',{exact:true}).scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await page.getByRole('button',{name:'Test from tee',exact:true}).click(); await ready(page);
    await expect(page.locator('.play-heading')).toContainText('CREATOR PLAYTEST');
    await putt(page,-90,41.2);
    await expect(page.locator('.reward-row')).toContainText('Verified');
    await page.waitForTimeout(1000);
    await page.getByRole('button',{name:'Return to editor',exact:true}).click();
    await expect(page.getByRole('button',{name:'Publish',exact:true})).toBeEnabled();
    await page.getByRole('button',{name:'Publish',exact:true}).click();
    const published = page.getByRole('dialog',{name:'Your green is live.'});
    await expect(published).toBeVisible();
    await published.getByRole('button',{name:'Copy link',exact:true}).click();
    await expect(published.getByRole('status')).toContainText('Link copied');
    await page.waitForTimeout(3000);
    complete = true;
  } finally {
    await context.close();
    if (complete && video) {
      const path = resolve('docs/evidence/infini-golf-demo.webm');
      await video.saveAs(path);
      await info.attach('real-core-loop-demo',{path,contentType:'video/webm'});
    }
  }
});
