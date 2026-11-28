import {expect, test, type Page} from '@playwright/test';
import {readableClearOfAim} from './charge-assertions';

test.use({baseURL: process.env.E2E_ORIGIN || 'http://127.0.0.1:3100'});

const scene = (page: Page) => page.getByTestId('course-scene');
const bubble = (page: Page) => page.locator('.charge-bubble');
const cancel = (page: Page) => page.getByRole('button', {name: 'Cancel shot', exact: true});

async function openGreen(page: Page) {
  await page.goto('/h/hello-cup?v=2');
  await expect(page.getByRole('img', {name: /Miniature golf course/})).toBeVisible();
  await expect(page.locator('.scene-status')).toHaveCount(0);
  await expect(page.locator('.profile-chip')).toContainText('LEVEL');
  await expect(scene(page)).toHaveAttribute('data-ball-x', /^-?\d+(\.\d+)?$/);
  await expect(scene(page)).toHaveAttribute('data-camera-rotation', '0');
  await expect(page.getByTestId('strokes')).toHaveText('0 / 12');
  await expect(bubble(page)).toBeHidden();
}

async function ball(page: Page) {
  await scene(page).scrollIntoViewIfNeeded();
  const box = await scene(page).boundingBox();
  expect(box).toBeTruthy();
  const localX = Number(await scene(page).getAttribute('data-ball-x'));
  const localY = Number(await scene(page).getAttribute('data-ball-y'));
  expect(localX).toBeGreaterThan(0);
  expect(localX).toBeLessThan(box!.width);
  expect(localY).toBeGreaterThan(0);
  expect(localY).toBeLessThan(box!.height);
  return {
    x: box!.x + localX,
    y: box!.y + localY,
    sign: localX < box!.width / 2 ? 1 : -1,
    fullPull: Math.min(112, Math.max(72, Math.min(box!.width, box!.height) * .224)),
  };
}

type Pull = Awaited<ReturnType<typeof ball>>;

async function movePull(page: Page, anchor: Pull, percent: number) {
  const distance = Math.round(6 + anchor.fullPull * percent / 100);
  await page.mouse.move(anchor.x + anchor.sign * distance, anchor.y, {steps: 8});
}

async function startPull(page: Page, percent: number) {
  const projected = await ball(page);
  // Integer anchors give both engines the same displacement after pointer rounding.
  const anchor = {...projected, x: Math.round(projected.x), y: Math.round(projected.y)};
  await page.mouse.move(anchor.x, anchor.y);
  await page.mouse.down();
  await movePull(page, anchor, percent);
  return anchor;
}

async function charge(page: Page, expected: number) {
  await expect(bubble(page)).toBeVisible();
  await expect.poll(async () => Math.abs(Number(await bubble(page).getAttribute('data-power')) - expected)).toBeLessThanOrEqual(2);
  const power = Number(await bubble(page).getAttribute('data-power'));
  expect(Number.isInteger(power)).toBe(true);
  await expect(bubble(page)).toHaveText(new RegExp(`^POWER\\s*${power}%$`));
  await expect(bubble(page)).toHaveAttribute('data-warning', String(power > 75));
  await expect(scene(page)).toHaveAttribute('data-aim-power', String(power));
  const length = Number(await scene(page).getAttribute('data-aim-length'));
  // Displayed power is rounded to a percent; the arrow uses the unrounded pull.
  expect(Math.abs(length - (.25 + 3.75 * power / 100))).toBeLessThan(.04);
  return {power, length};
}

async function settledStrokes(page: Page, count: number) {
  // Scene state reaches React every 90 ms; catch a delayed pointer-up misfire too.
  await page.waitForTimeout(200);
  await expect(page.getByTestId('strokes')).toHaveText(`${count} / 12`);
}

async function canceled(page: Page, strokes: number) {
  await expect(bubble(page)).toBeHidden();
  await expect(cancel(page)).toBeDisabled();
  await expect(page.getByRole('meter', {name: 'Shot power', exact: true})).toHaveAttribute('data-active', 'false');
  await expect(page.getByRole('button', {name: 'Resume', exact: true})).toHaveCount(0);
  await settledStrokes(page, strokes);
}

for (const viewport of [{width: 1366, height: 768}, {width: 360, height: 800}]) {
  test(`${viewport.width}px camera rotation preserves a putt and cancels numeric and pointer aim`, async ({page}) => {
    await page.setViewportSize(viewport);
    await openGreen(page);
    const left = page.getByRole('button', {name: 'Rotate view left', exact: true});
    const right = page.getByRole('button', {name: 'Rotate view right', exact: true});
    await expect(left).toBeVisible();
    await expect(right).toBeVisible();

    // A nonzero stroke count detects an accidental simulation restart on rotation.
    await page.getByRole('button', {name: 'Aim controls', exact: true}).click();
    await page.getByLabel('Aim degrees', {exact: true}).fill('-90');
    await page.getByLabel('Power percent', {exact: true}).fill('10');
    await page.getByRole('button', {name: 'Shoot', exact: true}).click();
    await expect(page.getByTestId('strokes')).toHaveText('1 / 12');
    await expect(page.getByRole('button', {name: 'Shoot', exact: true})).toBeEnabled();
    await page.getByLabel('Power percent', {exact: true}).fill('60');
    await charge(page, 60);
    await right.click();
    await expect(scene(page)).toHaveAttribute('data-camera-rotation', '45');
    await canceled(page, 1);
    await expect(page.getByLabel('Power percent', {exact: true})).toHaveCount(0);

    await left.click();
    await expect(scene(page)).toHaveAttribute('data-camera-rotation', '0');
    await left.click();
    await expect(scene(page)).toHaveAttribute('data-camera-rotation', '315');
    await right.click();
    await expect(scene(page)).toHaveAttribute('data-camera-rotation', '0');
    await page.getByRole('button', {name: 'Top-down view', exact: true}).click();
    await expect(page.getByRole('button', {name: 'Angled view', exact: true})).toBeVisible();
    const before = await scene(page).getAttribute('data-ball-x');
    await right.click();
    await expect(scene(page)).toHaveAttribute('data-camera-rotation', '45');
    await expect.poll(() => scene(page).getAttribute('data-ball-x')).not.toBe(before);

    await startPull(page, 25);
    await charge(page, 25);
    // Keyboard activation exercises the visible button without first releasing the putt.
    await left.focus();
    await page.keyboard.press('Enter');
    await expect(scene(page)).toHaveAttribute('data-camera-rotation', '0');
    await expect(bubble(page)).toBeHidden();
    await page.mouse.up();
    await canceled(page, 1);
    await page.getByRole('button', {name: 'Angled view', exact: true}).click();
    await expect(page.getByRole('button', {name: 'Top-down view', exact: true})).toBeVisible();
    await settledStrokes(page, 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test(`${viewport.width}px charging shows readable power clear of the arrow and a growing arrow without cancel misfires`, async ({page}, info) => {
    await page.setViewportSize(viewport);
    await openGreen(page);
    const idle = await ball(page);
    await page.mouse.move(idle.x, idle.y);
    await page.mouse.down();
    await page.mouse.move(idle.x + 4, idle.y);
    await page.mouse.up();
    await canceled(page, 0);

    const anchor = await startPull(page, 25);
    const low = await charge(page, 25);
    await readableClearOfAim(page, scene(page), bubble(page));
    await movePull(page, anchor, 85);
    const high = await charge(page, 85);
    expect(high.power).toBeGreaterThan(low.power);
    expect(high.length - low.length).toBeGreaterThan(2.1);
    await readableClearOfAim(page, scene(page), bubble(page));
    await info.attach(`charge-${viewport.width}-85-percent`, {body: await page.screenshot(), contentType: 'image/png'});
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await canceled(page, 0);

    await startPull(page, 60);
    await charge(page, 60);
    const cancelBox = await cancel(page).boundingBox();
    expect(cancelBox).toBeTruthy();
    await page.mouse.move(cancelBox!.x + cancelBox!.width / 2, cancelBox!.y + cancelBox!.height / 2, {steps: 8});
    await page.mouse.up();
    await canceled(page, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    // Near the top edge the readout moves to another clear side of the ball.
    // Both the bubble and the side meter remain usable without hiding the arrow.
    const edge = await ball(page), board = (await scene(page).boundingBox())!;
    const fromX = board.x + 8, fromY = board.y + board.height * .75;
    await page.mouse.move(fromX, fromY);await page.mouse.down();
    await page.mouse.move(fromX, fromY + (board.y + 40 - edge.y), {steps: 10});await page.mouse.up();
    await expect.poll(async()=>Number(await scene(page).getAttribute('data-ball-y'))).toBeLessThan(82);
    await page.getByRole('button',{name:'Aim controls',exact:true}).click();
    await page.getByLabel('Power percent',{exact:true}).fill('60');
    await expect(page.getByRole('meter',{name:'Shot power',exact:true})).toHaveAttribute('data-power','60');
    await scene(page).scrollIntoViewIfNeeded();
    await readableClearOfAim(page, scene(page), bubble(page));
    await cancel(page).click();await canceled(page,0);
  });
}
