import {expect, test, type Page, type Locator} from '@playwright/test';

test.use({hasTouch: true, serviceWorkers: 'block', trace: 'off', extraHTTPHeaders: {'x-vercel-skip-toolbar': '1'}});
test.beforeEach(async ({baseURL}) => {
  test.skip(!/^https:\/\/infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(baseURL || ''), 'Protected preview only.');
});

async function ready(page: Page) {
  await page.goto('/h/windmill-welcome?v=1');
  await expect(page.getByRole('heading', {name: /Windmill Welcome/})).toBeVisible();
  const scene = page.getByTestId('course-scene');
  await expect(scene).toHaveAttribute('data-ball-x', /^-?\d/);
  await expect(page.locator('.scene-status')).toHaveCount(0);
  return scene;
}
async function point(scene: Locator) {
  await scene.scrollIntoViewIfNeeded();
  const box = (await scene.boundingBox())!;
  const values = await scene.evaluate(el => ({...((el as HTMLElement).dataset)}));
  return {x: Math.round(box.x + Number(values.ballX)), y: Math.round(box.y + Number(values.ballY)), box};
}
async function turn(page: Page, scene: Locator, dx = 120) {
  const b = await point(scene);
  await page.mouse.move(b.x, b.y); await page.mouse.down({button: 'right'});
  await page.mouse.move(b.x + dx, b.y, {steps: 8});
  await page.mouse.up({button: 'right'});
}
async function forceCanvas(page: Page) {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(this: HTMLCanvasElement, type: string, ...args: unknown[]) {
      return /webgl/i.test(type) ? null : Reflect.apply(original, this, [type, ...args]);
    } as typeof original;
  });
}
async function putt(page: Page) {
  await page.getByRole('button', {name: 'Aim controls', exact: true}).click();
  await page.getByLabel('Aim degrees', {exact: true}).fill('0');
  await page.getByLabel('Power percent', {exact: true}).fill('10');
  await page.getByRole('button', {name: 'Shoot', exact: true}).click();
  await expect(page.getByTestId('strokes')).toHaveText('1 / 12');
  await expect(page.getByRole('button', {name: 'Shoot', exact: true})).toBeEnabled();
}

test('linked Windmill Welcome rotates smoothly and retains an existing putt, zoom and top view', async ({page}, info) => {
  const scene = await ready(page); await putt(page);
  await page.getByLabel('Power percent', {exact: true}).fill('60');
  await expect(page.locator('.charge-bubble')).toBeVisible();
  await turn(page, scene);
  await expect(scene).toHaveAttribute('data-camera-rotation', '48');
  await expect(page.locator('.charge-bubble')).toBeHidden();
  await expect(page.getByTestId('strokes')).toHaveText('1 / 12');
  await page.getByRole('button', {name: 'Rotate view right', exact: true}).click();
  await expect(scene).toHaveAttribute('data-camera-rotation', '93');
  await page.getByRole('button', {name: 'Top-down view', exact: true}).click();
  await page.getByRole('button', {name: 'Zoom in', exact: true}).click();
  await turn(page, scene, -120);
  await expect(scene).toHaveAttribute('data-camera-rotation', '45');
  await expect(page.getByTestId('strokes')).toHaveText('1 / 12');
  expect(await scene.locator('canvas').evaluate(el => !el.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true})))).toBe(true);
  expect(await page.locator('h1').evaluate(el => el.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true})))).toBe(true);
  await page.getByRole('button', {name: 'Angled view', exact: true}).click();
  await info.attach('windmill-right-drag', {body: await page.screenshot({fullPage: true}), contentType: 'image/png'});
});

test('right button interrupts a charged putt; both chord release orders and Escape never shoot', async ({page}) => {
  const scene = await ready(page);
  for (const releaseFirst of ['left', 'right'] as const) {
    const b = await point(scene), dx = b.x > b.box.x + b.box.width / 2 ? -60 : 60;
    await page.mouse.move(b.x, b.y); await page.mouse.down(); await page.mouse.move(b.x + dx, b.y, {steps: 5});
    await expect(page.locator('.charge-bubble')).toBeVisible();
    await page.mouse.down({button: 'right'});
    await expect(page.locator('.charge-bubble')).toBeHidden();
    await page.mouse.move(b.x + dx + 100, b.y, {steps: 5});
    await page.mouse.up({button: releaseFirst});
    await page.mouse.move(b.x + dx + 100, b.y + 2);
    await page.mouse.up({button: releaseFirst === 'left' ? 'right' : 'left'});
    await expect(page.getByTestId('strokes')).toHaveText('0 / 12');
  }
  const b = await point(scene); await page.mouse.move(b.x, b.y); await page.mouse.down({button: 'right'});
  await page.mouse.move(b.x + 40, b.y); await page.keyboard.press('Escape'); await page.mouse.up({button: 'right'});
  await expect(scene.locator('canvas')).toHaveAttribute('data-rotating', 'false');
  await expect(page.getByTestId('strokes')).toHaveText('0 / 12');
  // The next ordinary primary-button putt still works after cancellation.
  await putt(page);
});

for (const canvas of [false, true]) test(`360px touch rotation is labeled, clear of the course and preserves play (${canvas ? 'Canvas' : 'default'})`, async ({page}, info) => {
  await page.setViewportSize({width: 360, height: 800}); if (canvas) await forceCanvas(page);
  const scene = await ready(page);
  if (canvas) await expect(scene).toHaveAttribute('data-renderer', 'canvas');
  const controls = page.getByRole('group', {name: 'Rotate view', exact: true}), right = controls.getByRole('button', {name: 'Rotate view right'}), left = controls.getByRole('button', {name: 'Rotate view left'});
  for (const button of [left, right]) {const box = (await button.boundingBox())!; expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44);}
  const controlBox = (await controls.boundingBox())!, sceneBox = (await scene.boundingBox())!;
  expect(controlBox.y + controlBox.height).toBeLessThan(sceneBox.y);
  await right.tap(); await expect(scene).toHaveAttribute('data-camera-rotation', '45');
  await left.tap(); await expect(scene).toHaveAttribute('data-camera-rotation', '0');
  await left.tap(); await expect(scene).toHaveAttribute('data-camera-rotation', '315');
  await info.attach(`windmill-mobile-${canvas ? 'canvas' : 'default'}`, {body: await page.screenshot({fullPage: true}), contentType: 'image/png'});
  await putt(page); await right.tap(); await expect(scene).toHaveAttribute('data-camera-rotation', '0');
  await expect(page.getByTestId('strokes')).toHaveText('1 / 12');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('range right drag clears numeric aim and preserves a genuinely scored drive', async ({page}) => {
  await page.goto('/range'); const scene = page.getByTestId('range-field');
  await expect(scene).toHaveAttribute('data-ball-x', /^-?\d/);
  await turn(page, scene, 50); await turn(page, scene, -50);
  await expect(page.locator('body')).not.toContainText('Shot cancelled.');
  await page.getByRole('button', {name: 'Aim controls', exact: true}).click();
  await page.getByRole('spinbutton', {name: 'Direction (degrees)', exact: true}).fill('0');
  await page.getByRole('spinbutton', {name: 'Power (%)', exact: true}).fill('20');
  await turn(page, scene); await expect(scene).toHaveAttribute('data-camera-rotation', '48');
  await expect(page.locator('.range-charge-bubble')).toBeHidden(); await expect(page.getByTestId('range-balls')).toHaveText('10 / 10');
  await page.getByRole('region', {name: 'Flower targets'}).getByRole('button', {name: /^Clover /}).click();
  await page.getByRole('button', {name: 'Swing driver', exact: true}).click();
  await expect(page.getByTestId('range-balls')).toHaveText('9 / 10');
  await expect(page.getByTestId('range-score')).not.toHaveText('0');
  await expect(scene).toHaveAttribute('data-camera-phase', 'tee');
  const score = await page.getByTestId('range-score').innerText(); await turn(page, scene, -120);
  await expect(scene).toHaveAttribute('data-camera-rotation', '0');
  await expect(page.getByTestId('range-score')).toHaveText(score); await expect(page.getByTestId('range-balls')).toHaveText('9 / 10');
});

test('standalone Canvas right drag survives interruption and does not add strokes', async ({page}) => {
  await forceCanvas(page); await page.goto('/portal/'); await page.getByRole('button', {name: 'Play now', exact: true}).click();
  const scene = page.getByTestId('course-scene'); await expect(scene).toHaveAttribute('data-renderer', 'canvas');
  await expect(scene).toHaveAttribute('data-ball-x', /^-?\d/); await turn(page, scene);
  await expect(scene).toHaveAttribute('data-camera-rotation', '48');
  await page.getByRole('button', {name: 'Rotate view left', exact: true}).click(); await expect(scene).toHaveAttribute('data-camera-rotation', '3');
  const b = await point(scene); await page.mouse.move(b.x, b.y); await page.mouse.down({button: 'right'}); await page.mouse.move(b.x + 100, b.y);
  await page.evaluate(() => window.dispatchEvent(new Event('blur'))); await page.mouse.up({button: 'right'});
  await expect(scene).toHaveAttribute('data-camera-rotation', '43');
  await expect(page.locator('.portal-score > span').filter({hasText: /^Strokes/}).locator('strong')).toHaveText('0');
});

