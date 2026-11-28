# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: range-flight.spec.ts >> 360px driver view follows a real drive, pauses, and returns to the tee
- Location: tests\e2e\range-flight.spec.ts:14:31

# Error details

```
Test timeout of 60000ms exceeded.
```

```
Error: locator.click: Test timeout of 60000ms exceeded.
Call log:
  - waiting for getByRole('button', { name: 'Overview', exact: true })
    - locator resolved to <button title="Overview" aria-label="Overview" class="icon-button range-view-toggle">…</button>
  - attempting click action
    - waiting for element to be visible, enabled and stable

```

# Page snapshot

```yaml
- generic [ref=e3]:
  - banner [ref=e4]:
    - button "infini.golf home" [ref=e5] [cursor=pointer]:
      - text: infini
      - generic [ref=e9]: .golf
    - navigation "Main navigation" [ref=e10]:
      - button "Play" [ref=e11] [cursor=pointer]
      - button "Create" [ref=e14] [cursor=pointer]
      - button "Collection" [ref=e17] [cursor=pointer]
      - button "Friends" [ref=e22] [cursor=pointer]
      - button "Player Feedback" [ref=e28] [cursor=pointer]
      - button "Club" [ref=e32] [cursor=pointer]
    - generic [ref=e39]:
      - generic [ref=e40]: ● 0
      - button "Settings" [ref=e41] [cursor=pointer]
  - main "Meadow Range" [ref=e45]:
    - generic [ref=e46]:
      - generic [ref=e47]:
        - button "Back to play" [ref=e48] [cursor=pointer]
        - heading "Meadow Range Driver practice" [level=1] [ref=e51]:
          - text: Meadow Range
          - generic [ref=e52]: Driver practice
        - paragraph [ref=e53]: A little more room to swing. Ten balls, five targets, your own personal best.
      - generic "Range score" [ref=e54]:
        - generic [ref=e55]:
          - generic [ref=e56]: POINTS
          - strong [ref=e57]: "300"
        - generic [ref=e58]:
          - generic [ref=e59]: BALLS LEFT
          - strong [ref=e60]:
            - text: "9"
            - generic [ref=e61]: / 10
        - generic [ref=e62]:
          - generic [ref=e63]: BEST · THIS DEVICE
          - strong [ref=e64]: —
    - region "Flower targets" [ref=e65]:
      - generic [ref=e66]:
        - heading "Pick your patch." [level=2] [ref=e67]
        - paragraph [ref=e68]: Tap to aim · outer ×1 · middle ×2 · center ×3
      - generic [ref=e69]:
        - button "Clover 72 m · up to 60 pts" [ref=e70] [cursor=pointer]:
          - generic [ref=e71]:
            - strong [ref=e72]: Clover
            - generic [ref=e73]: 72 m · up to 60 pts
        - button "Daisy 119 m · up to 105 pts" [ref=e74] [cursor=pointer]:
          - generic [ref=e75]:
            - strong [ref=e76]: Daisy
            - generic [ref=e77]: 119 m · up to 105 pts
        - button "Poppy 173 m · up to 150 pts" [ref=e78] [cursor=pointer]:
          - generic [ref=e79]:
            - strong [ref=e80]: Poppy
            - generic [ref=e81]: 173 m · up to 150 pts
        - button "Sunflower 227 m · up to 225 pts" [ref=e82] [cursor=pointer]:
          - generic [ref=e83]:
            - strong [ref=e84]: Sunflower
            - generic [ref=e85]: 227 m · up to 225 pts
        - button "Bluebell 279 m · up to 300 pts" [ref=e86] [cursor=pointer]:
          - generic [ref=e87]:
            - strong [ref=e88]: Bluebell
            - generic [ref=e89]: 279 m · up to 300 pts
    - generic [ref=e90]:
      - generic [ref=e91]: Pull back and release to drive. Watch it bounce and roll. Points count where the ball stops.
      - region "Meadow and targets" [ref=e92]:
        - generic "Meadow Range. Drag back from the ball and release to swing. Drag empty grass to pan. Pinch or scroll to zoom." [ref=e93]:
          - generic:
            - button "Aim toward Clover, 20 to 60 points" [ref=e95] [cursor=pointer]:
              - generic [aria-hidden] [ref=e96]: 60 pts
            - button "Aim toward Daisy, 35 to 105 points" [ref=e97] [cursor=pointer]:
              - generic [aria-hidden] [ref=e98]: 105 pts
            - button "Aim toward Poppy, 50 to 150 points" [ref=e99] [cursor=pointer]:
              - generic [aria-hidden] [ref=e100]: 150 pts
            - button "Aim toward Sunflower, 75 to 225 points" [ref=e101] [cursor=pointer]:
              - generic [aria-hidden] [ref=e102]: 225 pts
            - button "Aim toward Bluebell, 100 to 300 points" [ref=e103] [cursor=pointer]:
              - generic [aria-hidden] [ref=e104]: 300 pts
        - generic: TAKE YOUR PLACE AT THE TEE
        - generic "Camera controls" [ref=e105]:
          - generic [ref=e107]:
            - button "Rotate view left" [ref=e108] [cursor=pointer]
            - button "Rotate view right" [ref=e112] [cursor=pointer]
          - button "Overview" [ref=e116] [cursor=pointer]
          - button "Zoom in" [ref=e122] [cursor=pointer]
          - button "Zoom out" [ref=e126] [cursor=pointer]
          - button "Find ball" [ref=e130] [cursor=pointer]
        - generic: The wildflower meadow · driver
        - generic [ref=e135]:
          - button "Pause" [ref=e136] [cursor=pointer]
          - button "Share range" [ref=e141] [cursor=pointer]
      - generic [ref=e149]:
        - generic [ref=e151]:
          - strong [ref=e152]: A familiar pull. A little more flight.
          - paragraph [ref=e153]: Pull back to set power. Release to swing. Esc cancels.
        - meter "Driver power" [ref=e154]:
          - generic [ref=e155]:
            - generic [ref=e156]: POWER
            - strong [ref=e157]: 83%
        - button "Cancel aim" [ref=e160] [cursor=pointer]
        - button "Aim controls" [expanded] [ref=e164] [cursor=pointer]
      - generic "Driver controls" [ref=e168]:
        - generic [ref=e169]:
          - generic [ref=e170]:
            - text: Direction
            - generic [ref=e171]:
              - spinbutton "Direction (degrees)" [ref=e172]: "-4"
              - text: °
          - slider "Direction slider" [ref=e173]: "-4"
        - generic [ref=e174]:
          - generic [ref=e175]:
            - text: Power
            - generic [ref=e176]:
              - spinbutton "Power (%)" [ref=e177]: "83.2"
              - text: "%"
          - slider "Power slider" [ref=e178]: "83.2"
        - generic [ref=e179]:
          - generic [ref=e180]: Estimated total
          - strong [ref=e181]: 279 m
        - button "Swing driver" [ref=e182] [cursor=pointer]
    - generic [ref=e186]:
      - generic [ref=e187]: "+300"
      - generic [ref=e188]:
        - strong [ref=e189]: Right in the heart!
        - generic [ref=e190]: Bluebell · 279 m total · 250 m carry · 100 distance + 200 accuracy
    - generic "Shot scorecard" [ref=e191]:
      - generic [ref=e192]:
        - generic [ref=e193]: Ball 1
        - strong [ref=e194]: "300"
      - generic [ref=e195]:
        - generic [ref=e196]: Ball 2
        - strong [ref=e197]: —
      - generic [ref=e198]:
        - generic [ref=e199]: Ball 3
        - strong [ref=e200]: —
      - generic [ref=e201]:
        - generic [ref=e202]: Ball 4
        - strong [ref=e203]: —
      - generic [ref=e204]:
        - generic [ref=e205]: Ball 5
        - strong [ref=e206]: —
      - generic [ref=e207]:
        - generic [ref=e208]: Ball 6
        - strong [ref=e209]: —
      - generic [ref=e210]:
        - generic [ref=e211]: Ball 7
        - strong [ref=e212]: —
      - generic [ref=e213]:
        - generic [ref=e214]: Ball 8
        - strong [ref=e215]: —
      - generic [ref=e216]:
        - generic [ref=e217]: Ball 9
        - strong [ref=e218]: —
      - generic [ref=e219]:
        - generic [ref=e220]: Ball 10
        - strong [ref=e221]: —
    - generic [ref=e222]:
      - generic [ref=e223]:
        - checkbox "Reduced motion" [ref=e224]
        - text: Reduced motion
      - button "New basket" [ref=e225] [cursor=pointer]
    - paragraph [ref=e229]: Just a little practice. Best scores and unfinished rounds stay on this device; they do not earn coins or enter a leaderboard.
```

# Test source

```ts
  1  | import {expect,test,type Page} from '@playwright/test';
  2  | 
  3  | test.use({serviceWorkers:'block',trace:'off',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
  4  | test.beforeEach(async({page,baseURL})=>{
  5  |  test.skip(!/^https:\/\/infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(baseURL||''),'Isolated preview only.');
  6  |  await page.context().clearCookies({name:'cg_session'});
  7  |  await page.addInitScript(()=>{if(!sessionStorage.getItem('range-flight-started')){localStorage.removeItem('infini-golf-meadow-range-v2');sessionStorage.setItem('range-flight-started','1');}});
  8  | });
  9  | const field=(page:Page)=>page.getByTestId('range-field');
  10 | async function ready(page:Page){await page.goto('/range');await expect(field(page)).toHaveAttribute('data-camera-mode','behind-ball');await expect(field(page)).toHaveAttribute('data-camera-phase','tee');}
  11 | async function camera(page:Page){return field(page).evaluate(element=>{const d=(element as HTMLElement).dataset;return{x:Number(d.cameraX),y:Number(d.cameraY),z:Number(d.cameraZ),phase:d.cameraPhase};});}
  12 | async function launch(page:Page,power=83.2){const controls=page.getByRole('button',{name:'Aim controls',exact:true});if(await controls.getAttribute('aria-expanded')!=='true')await controls.click();await page.getByRole('spinbutton',{name:'Direction (degrees)',exact:true}).fill('-4');await page.getByRole('spinbutton',{name:'Power (%)',exact:true}).fill(String(power));await page.getByRole('button',{name:'Swing driver',exact:true}).click();}
  13 | 
  14 | for(const width of [1366,360])test(`${width}px driver view follows a real drive, pauses, and returns to the tee`,async({page},info)=>{
  15 |  await page.setViewportSize({width,height:width===360?800:768});await ready(page);
  16 |  const initial=await camera(page);expect(initial.z).toBeGreaterThan(0);expect(initial.y).toBeLessThan(12);
  17 |  const samples:{phase:string|undefined;z:number;ballX:number;ballY:number;width:number;height:number}[]=[];
  18 |  await page.evaluate(()=>{
  19 |   (window as any).__rangeFlightSamples=[];
  20 |   const scene=document.querySelector('[data-testid="range-field"]') as HTMLElement;
  21 |   const sample=()=>{if(!scene.isConnected)return;const d=scene.dataset;if(d.flight==='flying')(window as any).__rangeFlightSamples.push({phase:d.cameraPhase,z:Number(d.cameraZ),ballX:Number(d.ballX),ballY:Number(d.ballY),width:scene.clientWidth,height:scene.clientHeight});requestAnimationFrame(sample);};requestAnimationFrame(sample);
  22 |  });
  23 |  await launch(page);await expect(field(page)).toHaveAttribute('data-camera-phase','following');
  24 |  await expect.poll(async()=>(await camera(page)).z).toBeLessThan(initial.z-2);
  25 |  await page.getByRole('button',{name:'Pause',exact:true}).click();const paused=await camera(page);await expect(page.getByRole('button',{name:'Resume range',exact:true})).toBeVisible();
  26 |  await page.evaluate(()=>new Promise<void>(resolve=>{let remaining=8;const tick=()=>--remaining?requestAnimationFrame(tick):resolve();requestAnimationFrame(tick);}));
  27 |  expect(await camera(page)).toEqual(paused);await info.attach(`range-flight-${width}`,{body:await page.screenshot(),contentType:'image/png'});
  28 |  await page.getByRole('button',{name:'Resume range',exact:true}).click();
  29 |  await expect(page.getByTestId('range-balls')).toHaveText('9 / 10');await expect(field(page)).toHaveAttribute('data-flight','ready');
  30 |  await expect(field(page)).toHaveAttribute('data-camera-phase','tee');const returned=await camera(page);expect(returned.x).toBeCloseTo(initial.x,1);expect(returned.z).toBeCloseTo(initial.z,1);
  31 |  samples.push(...await page.evaluate(()=>(window as any).__rangeFlightSamples));expect(samples.length).toBeGreaterThan(5);
  32 |  expect(Math.min(...samples.map(s=>s.z))).toBeLessThan(initial.z-8);
  33 |  const outside=samples.filter(s=>s.ballX<0||s.ballX>s.width||s.ballY<0||s.ballY>s.height);expect(outside,'The live ball stays on screen throughout the sampled flight.').toEqual([]);
  34 |  await info.attach('range-flight-camera-samples',{body:JSON.stringify({initial,returned,samples},null,2),contentType:'application/json'});
> 35 |  await page.getByRole('button',{name:'Overview',exact:true}).click();await expect(field(page)).toHaveAttribute('data-camera-mode','overview');await expect(field(page)).toHaveAttribute('data-camera-phase','overview');
     |                                                              ^ Error: locator.click: Test timeout of 60000ms exceeded.
  36 |  await page.getByRole('button',{name:'Behind ball',exact:true}).click();await expect(field(page)).toHaveAttribute('data-camera-mode','behind-ball');await expect(field(page)).toHaveAttribute('data-camera-phase','tee');
  37 |  await info.attach(`range-tee-${width}`,{body:await page.screenshot(),contentType:'image/png'});
  38 | });
  39 | 
  40 | test('reduced motion keeps a stationary camera and an ordinary scoring result',async({page})=>{
  41 |  await ready(page);await page.getByRole('checkbox',{name:'Reduced motion',exact:true}).check();const initial=await camera(page);
  42 |  await launch(page,83.2);await expect(page.getByTestId('range-score')).toHaveText('300');await expect(field(page)).toHaveAttribute('data-flight','ready');
  43 |  expect(await camera(page)).toEqual(initial);await expect(page.getByTestId('range-balls')).toHaveText('9 / 10');
  44 | });
  45 | 
  46 | test('another numeric drive during the landing hold starts with the new ball on screen',async({page})=>{
  47 |  await ready(page);await launch(page);await expect(field(page)).toHaveAttribute('data-camera-phase','landing');
  48 |  // Do not edit the controls or wait for the return: this exercises a new shot
  49 |  // from exactly the post-landing pose which previously risked hiding the tee.
  50 |  await page.getByRole('button',{name:'Swing driver',exact:true}).click();await expect(field(page)).toHaveAttribute('data-flight','flying');
  51 |  const visible=await field(page).evaluate(element=>{const host=element as HTMLElement,x=Number(host.dataset.ballX),y=Number(host.dataset.ballY);return x>=0&&x<=host.clientWidth&&y>=0&&y<=host.clientHeight;});expect(visible).toBe(true);
  52 |  await expect(page.getByTestId('range-score')).toHaveText('600');await expect(page.getByTestId('range-balls')).toHaveText('8 / 10');
  53 | });
  54 | 
```