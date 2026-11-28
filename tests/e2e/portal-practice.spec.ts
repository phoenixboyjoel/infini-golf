import {expect, test, type Page, type TestInfo} from '@playwright/test';

// Keep the configured protected-preview cookie, but exercise the standalone
// entry directly. Service workers stay allowed so an accidental registration
// is observable instead of being silently prevented by the test runner.
// Exclude Vercel's injected preview review toolbar using its documented request
// header. The standalone artifact itself must still make zero external calls.
test.use({serviceWorkers: 'allow', extraHTTPHeaders: {'x-vercel-skip-toolbar': '1'}});

const SAVE_KEY = 'infini-golf-portal-practice-v1';
const scene = (page: Page) => page.getByTestId('course-scene');
const aimButton = (page: Page) => page.getByRole('button', {name: 'Aim controls', exact: true});
const strokes = (page: Page) => page.locator('.portal-score > span').filter({hasText: /^Strokes/}).locator('strong');
type RequestEntry = {url: string; method: string; resource: string};
type ProbeWindow = typeof window & {portalRegistrationAttempts?: number};

async function installEnvironment(page: Page, options: {corrupt?: boolean; denyStorage?: boolean} = {}) {
  await page.addInitScript(({key, corrupt, denyStorage}) => {
    // Seed only this edition's storage and only on the first navigation. Reload
    // must read the actual save created through gameplay, not a test fixture.
    const marker = 'portal-practice-acceptance-initialized';
    if (!sessionStorage.getItem(marker)) {
      localStorage.removeItem(key);
      if (corrupt) localStorage.setItem(key, '{not valid JSON');
      sessionStorage.setItem(marker, 'yes');
    }
    if (denyStorage) {
      const get = Storage.prototype.getItem, set = Storage.prototype.setItem;
      Storage.prototype.getItem = function (name: string) {
        if (name === key) throw new DOMException('Storage disabled for acceptance', 'SecurityError');
        return get.call(this, name);
      };
      Storage.prototype.setItem = function (name: string, value: string) {
        if (name === key) throw new DOMException('Storage disabled for acceptance', 'SecurityError');
        set.call(this, name, value);
      };
    }
    (window as ProbeWindow).portalRegistrationAttempts = 0;
    if ('serviceWorker' in navigator) {
      const register = ServiceWorkerContainer.prototype.register;
      ServiceWorkerContainer.prototype.register = function (...args: Parameters<typeof register>) {
        (window as ProbeWindow).portalRegistrationAttempts!++;
        return register.apply(this, args);
      };
    }
  }, {key: SAVE_KEY, ...options});
}

function collectRequests(page: Page) {
  const entries: RequestEntry[] = [];
  page.on('request', request => {
    const url = new URL(request.url());
    // Never put preview-bypass query values, cookies or headers into evidence.
    entries.push({url: url.origin + url.pathname, method: request.method(), resource: request.resourceType()});
  });
  return entries;
}

async function assertIsolated(page: Page, requests: RequestEntry[], info: TestInfo) {
  const origin = new URL(page.url()).origin;
  const http = requests.filter(entry => /^https?:/.test(entry.url));
  expect(http.length, 'the audit includes the document and downloaded assets').toBeGreaterThan(2);
  expect(http.filter(entry => new URL(entry.url).origin !== origin), 'all resources, including fonts, are bundled on this origin').toEqual([]);
  expect(http.filter(entry => /(^|\/)api(?:\/|$)/.test(new URL(entry.url).pathname)), 'practice never calls the website API').toEqual([]);
  expect(http.filter(entry => entry.method !== 'GET'), 'practice performs no remote writes').toEqual([]);
  expect(http.filter(entry => /\/(?:sw|service-worker)(?:[.-]|\/)/i.test(new URL(entry.url).pathname))).toEqual([]);
  await expect(page.getByRole('link')).toHaveCount(0);
  await expect(page.locator('input[type=email], input[type=password]')).toHaveCount(0);
  await expect(page.getByRole('button', {name: /^(Sign in|Create account|Keep my progress|Player Feedback|Share|Publish)$/i})).toHaveCount(0);
  expect(await page.evaluate(() => (window as ProbeWindow).portalRegistrationAttempts ?? 0)).toBe(0);
  expect(await page.evaluate(async () => 'serviceWorker' in navigator ? (await navigator.serviceWorker.getRegistrations()).length : 0)).toBe(0);
  await info.attach('portal-request-ledger', {body: JSON.stringify({page: origin + new URL(page.url()).pathname, requests, serviceWorkerAttempts: 0}, null, 2), contentType: 'application/json'});
}

async function ready(page: Page, title = 'Hello, Cup') {
  await expect(page.getByRole('heading', {name: title, exact: true})).toBeVisible();
  await expect(page.getByRole('img', {name: /Miniature golf course/})).toBeVisible();
  await expect(page.locator('.scene-status')).toHaveCount(0);
  await expect(aimButton(page)).toBeEnabled();
  await expect(scene(page)).toHaveAttribute('data-ball-x', /^-?\d+(\.\d+)?$/);
}

async function start(page: Page) {
  await page.goto(process.env.PORTAL_QA_PATH || '/portal/');
  await expect(page.getByRole('heading', {name: 'Find your line.', exact: true})).toBeVisible();
  await expect(page.getByText(/Best scores stay in this browser\. No account needed\./)).toBeVisible();
  await page.getByRole('button', {name: 'Play now', exact: true}).click();
  await ready(page);
  await expect(strokes(page)).toHaveText('0');
}

async function putt(page: Page, power = 41.2, angle = -90) {
  await aimButton(page).click();
  await page.getByLabel('Angle (degrees)', {exact: true}).fill(String(angle));
  await page.getByLabel('Power (%)', {exact: true}).fill(String(power));
  await page.getByRole('button', {name: 'Shoot', exact: true}).click();
}

async function firstClear(page: Page) {
  // Actual authored solution entered through visible controls; no simulation
  // state, ball position, completion response or score fixture is injected.
  await putt(page);
  await expect(page.getByRole('heading', {name: 'Hole in one!', exact: true})).toBeVisible();
  await expect(page.locator('.portal-result')).toContainText('1 stroke · 1 / 23 greens complete');
  await expect(strokes(page)).toHaveText('1');
  await expect(page.getByRole('button', {name: 'Next green', exact: true})).toBeVisible();
}

async function picker(page: Page) {
  await page.getByRole('button', {name: 'Greens', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: 'Choose a green', exact: true});
  await expect(dialog).toBeVisible();
  return dialog;
}

test('standalone clear unlocks the next green and survives reload without API, account, remote assets or service worker', async ({page}, info) => {
  await installEnvironment(page);
  const requests = collectRequests(page);
  await start(page);
  await expect(page.locator('.portal-hint')).toContainText('Drag back from the ball');
  let dialog = await picker(page);
  await expect(dialog.locator('.portal-course-list > button')).toHaveCount(23);
  await expect(dialog.getByRole('button', {name: /Bank on It/})).toBeDisabled();
  await expect(dialog).not.toContainText(/Cloudberry|Moss & Marble|Cap Hop|Bottle Line|Fizz Finale/);
  await dialog.getByRole('button', {name: 'Close', exact: true}).click();
  await firstClear(page);
  await info.attach('portal-first-clear', {body: await page.screenshot(), contentType: 'image/png'});
  await page.getByRole('button', {name: 'Next green', exact: true}).click();
  await ready(page, 'Bank on It');
  await expect(strokes(page)).toHaveText('0');
  await page.reload();
  await expect(page.getByText(/1 \/ 23 greens complete\./)).toBeVisible();
  await page.getByRole('button', {name: 'Continue playing', exact: true}).click();
  await ready(page, 'Bank on It');
  dialog = await picker(page);
  await expect(dialog.getByRole('button', {name: /Hello, Cup.*Best 1/})).toBeEnabled();
  await expect(dialog.getByRole('button', {name: /Bank on It/})).toBeEnabled();
  await expect(dialog.getByRole('button', {name: /Sand Wishes/})).toBeDisabled();
  await dialog.getByRole('button', {name: /Hello, Cup.*Best 1/}).click();
  await ready(page);
  await expect(page.locator('.portal-score > span').filter({hasText: /^Best/}).locator('strong')).toHaveText('1');
  await page.getByRole('button', {name: 'How to play', exact: true}).click();
  await expect(page.getByRole('dialog', {name: 'Find your touch', exact: true})).toContainText('Unfinished rounds restart at the tee.');
  await page.getByRole('button', {name: 'Back to the green', exact: true}).click();
  await assertIsolated(page, requests, info);
});

test('denied browser storage keeps a real clear and next green playable while explaining session-only progress', async ({page}, info) => {
  await installEnvironment(page, {denyStorage: true});
  const requests = collectRequests(page);
  await start(page);
  await expect(page.locator('.portal-save-warning')).toHaveText('Saving is unavailable in this browser. Progress lasts until you close or reload the game.');
  await firstClear(page);
  await page.getByRole('button', {name: 'Next green', exact: true}).click();
  await ready(page, 'Bank on It');
  await page.reload();
  await expect(page.getByRole('button', {name: 'Play now', exact: true})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Continue playing', exact: true})).toHaveCount(0);
  await page.getByRole('button', {name: 'Play now', exact: true}).click();
  await ready(page);
  const dialog = await picker(page);
  await expect(dialog.getByRole('button', {name: /Bank on It/})).toBeDisabled();
  await dialog.getByRole('button', {name: 'Close', exact: true}).click();
  await info.attach('portal-storage-unavailable', {body: await page.screenshot(), contentType: 'image/png'});
  await assertIsolated(page, requests, info);
});

test('malformed local progress recovers visibly and a subsequent real clear saves a usable replacement', async ({page}, info) => {
  await installEnvironment(page, {corrupt: true});
  await start(page);
  await expect(page.locator('.portal-save-warning')).toHaveText('Previous progress could not be read. You can still play.');
  const dialog = await picker(page);
  await expect(dialog.getByRole('button', {name: /Bank on It/})).toBeDisabled();
  await dialog.getByRole('button', {name: 'Close', exact: true}).click();
  await firstClear(page);
  await page.reload();
  await expect(page.locator('.portal-save-warning')).toHaveCount(0);
  await page.getByRole('button', {name: 'Continue playing', exact: true}).click();
  await ready(page);
  await expect(page.locator('.portal-score > span').filter({hasText: /^Best/}).locator('strong')).toHaveText('1');
  await info.attach('portal-recovered-progress', {body: await page.screenshot(), contentType: 'image/png'});
});

test('standalone Canvas compatibility renderer draws and clears when every WebGL context is unavailable', async ({page}, info) => {
  await installEnvironment(page);
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...args: unknown[]) {
      if (['webgl', 'webgl2', 'experimental-webgl'].includes(kind)) return null;
      return Reflect.apply(original, this, [kind, ...args]);
    } as typeof original;
  });
  const requests = collectRequests(page);
  await start(page);
  await expect(scene(page)).toHaveAttribute('data-renderer', 'canvas');
  await expect(scene(page)).toContainText('Compatibility view');
  await expect.poll(() => scene(page).locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const context = canvas.getContext('2d');
    if (!context || !canvas.width || !canvas.height) return false;
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) return true;
    return false;
  })).toBe(true);
  await firstClear(page);
  await info.attach('portal-canvas-clear', {body: await page.screenshot(), contentType: 'image/png'});
  await assertIsolated(page, requests, info);
});

test('360px practice controls fit, reject invalid input, cancel aim, rotate and pause without resetting a putt', async ({page}, info) => {
  await page.setViewportSize({width: 360, height: 800});
  await installEnvironment(page);
  await start(page);
  await aimButton(page).click();
  const power = page.getByLabel('Power (%)', {exact: true});
  await power.fill('');
  await expect(page.getByRole('button', {name: 'Shoot', exact: true})).toBeDisabled();
  await power.fill('101');
  await expect(page.getByRole('button', {name: 'Shoot', exact: true})).toBeDisabled();
  await power.fill('10');
  await page.getByLabel('Angle (degrees)', {exact: true}).fill('181');
  await expect(page.getByRole('button', {name: 'Shoot', exact: true})).toBeDisabled();
  await page.getByLabel('Angle (degrees)', {exact: true}).fill('-90');
  await page.getByRole('button', {name: 'Shoot', exact: true}).click();
  await expect(strokes(page)).toHaveText('1');
  await expect(aimButton(page)).toBeEnabled();
  await aimButton(page).click();
  await power.fill('60');
  await expect(page.getByRole('meter', {name: 'Shot power', exact: true})).toHaveAttribute('data-power', '60');
  await page.getByRole('button', {name: 'Rotate view right', exact: true}).click();
  await expect(scene(page)).toHaveAttribute('data-camera-rotation', '45');
  await expect(page.getByRole('form', {name: 'Aim controls', exact: true})).toHaveCount(0);
  await expect(strokes(page)).toHaveText('1');
  await page.getByRole('button', {name: 'Rotate view left', exact: true}).click();
  await expect(scene(page)).toHaveAttribute('data-camera-rotation', '0');
  await page.getByRole('button', {name: 'Top-down', exact: true}).click();
  await expect(page.getByRole('button', {name: 'Top-down', exact: true})).toHaveAttribute('aria-pressed', 'true');
  await aimButton(page).click();
  await page.getByRole('form', {name: 'Aim controls', exact: true}).getByRole('button', {name: 'Cancel shot', exact: true}).click();
  await expect(strokes(page)).toHaveText('1');
  await page.getByRole('button', {name: 'Pause', exact: true}).click();
  await expect(page.getByRole('heading', {name: 'Take your time.', exact: true})).toBeVisible();
  await expect(aimButton(page)).toBeDisabled();
  await page.locator('.portal-stage-overlay').getByRole('button', {name: 'Resume', exact: true}).click();
  await expect(aimButton(page)).toBeEnabled();
  await expect(strokes(page)).toHaveText('1');
  await page.getByRole('button', {name: 'Restart', exact: true}).click();
  let restart = page.getByRole('dialog', {name: 'Restart this green?', exact: true});
  await restart.getByRole('button', {name: 'Keep playing', exact: true}).click();
  await expect(strokes(page)).toHaveText('1');
  await page.getByRole('button', {name: 'Restart', exact: true}).click();
  restart = page.getByRole('dialog', {name: 'Restart this green?', exact: true});
  await restart.getByRole('button', {name: 'Restart green', exact: true}).click();
  await ready(page);
  await expect(strokes(page)).toHaveText('0');
  for (const control of ['Aim controls', 'Pause', 'Restart', 'Rotate view left', 'Rotate view right', 'Top-down', 'Find ball']) {
    const button = page.getByRole('button', {name: control, exact: true});
    await expect(button).toBeVisible();
    const bounds = await button.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(360);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(800);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await info.attach('portal-360-controls', {body: await page.screenshot(), contentType: 'image/png'});
});
