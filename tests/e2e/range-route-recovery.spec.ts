import {test,expect} from '@playwright/test';

const SAVE_KEY='infini-golf-meadow-range-v2';
test.use({serviceWorkers:'block',trace:'off',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
test.beforeEach(async({page,baseURL})=>{
 test.skip(!/^https:\/\/infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(baseURL||''),'Only the isolated protected preview.');
 // Range is local practice: keep these navigation tests independent of accounts and API writes.
 await page.route('**/api/**',route=>route.fulfill({status:503,contentType:'application/json',body:'{"error":"Account service unavailable during range route test"}'}));
});

test('fresh lowercase and mixed-case range links open practice while the account service is unavailable',async({page})=>{
 for(const path of ['/range','/Range','/RANGE/']){
  await page.goto(path);
  await expect(page.getByRole('heading',{name:'Meadow Range Driver practice',exact:true})).toBeVisible();
  await expect(page.getByTestId('range-field')).toHaveAttribute('data-renderer',/^(webgl|compatible-webgl|canvas)$/);
  await expect(page).toHaveURL(/\/range$/);
  await expect(page.getByRole('heading',{name:'Hello, Cup',exact:false})).toHaveCount(0);
 }
});

test('one failed range chunk offers a working document retry and preserves a paused pending basket',async({page},info)=>{
 const events:unknown[]=[];
 const relevant=(url:string)=>/\/(?:range|assets\/.*\.(?:js|css))$/.test(new URL(url).pathname);
 page.on('request',request=>{if(relevant(request.url()))events.push({type:'request',path:new URL(request.url()).pathname});});
 page.on('response',response=>{if(relevant(response.url()))events.push({type:'response',path:new URL(response.url()).pathname,status:response.status()});});
 page.on('requestfailed',request=>{if(relevant(request.url()))events.push({type:'failed',path:new URL(request.url()).pathname,error:request.failure()?.errorText});});
 page.on('pageerror',error=>events.push({type:'pageerror',message:error.message}));
 try{
 const save={version:2,best:[],last:[],round:{commands:[{angle:0,power:20}],pending:{angle:0,power:55}}};
 await page.addInitScript(({key,value})=>{
  if(!sessionStorage.getItem('range-route-seeded')){localStorage.setItem(key,JSON.stringify(value));sessionStorage.setItem('range-route-seeded','1');}
 },{key:SAVE_KEY,value:save});
 let attempts=0;
 await page.route(/\/assets\/DrivingRange-[\w-]+\.js(?:\?.*)?$/,route=>++attempts===1?route.abort('failed'):route.continue());
 await page.goto('/range');
 await expect(page.getByRole('heading',{name:'Meadow Range could not open.',exact:true})).toBeVisible();
 await expect(page.getByRole('navigation',{name:'Main navigation'})).toBeVisible();
 expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),SAVE_KEY)).toEqual(save);
 await page.getByRole('button',{name:'Retry opening range',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Meadow Range Driver practice',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Resume range',exact:true})).toBeVisible();
 await expect(page.getByTestId('range-balls')).toHaveText('8 / 10');
 expect(attempts).toBeGreaterThanOrEqual(2);
 expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),SAVE_KEY)).toEqual(save);
 await page.getByRole('button',{name:'Back to play',exact:true}).click();
 await page.getByRole('button',{name:'Play driving range',exact:true}).click();
 await expect(page.getByRole('button',{name:'Resume range',exact:true})).toBeVisible();
 expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),SAVE_KEY)).toEqual(save);
 }finally{await info.attach('sanitized-range-load-events',{body:JSON.stringify(events,null,2),contentType:'application/json'});}
});

test('repeated range download failures each get a fresh module URL without requiring device storage',async({page})=>{
 await page.addInitScript(()=>{Storage.prototype.setItem=function(){throw new DOMException('Storage unavailable','SecurityError');};});
 const urls:string[]=[];
 await page.route(/\/assets\/DrivingRange-[\w-]+\.js(?:\?.*)?$/,route=>{urls.push(route.request().url());return urls.length<=2?route.abort('failed'):route.continue();});
 await page.goto('/range');
 await expect(page.getByRole('heading',{name:'Meadow Range could not open.',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Retry opening range',exact:true}).click();
 await expect.poll(()=>urls.length).toBe(2);
 await expect(page.getByRole('heading',{name:'Meadow Range could not open.',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Retry opening range',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Meadow Range Driver practice',exact:true})).toBeVisible();
 await expect(page.getByText(/Saving is unavailable/)).toBeVisible();
 expect(urls).toHaveLength(3);expect(new Set(urls).size).toBe(3);
 expect(urls.every(url=>new URL(url).origin===new URL(page.url()).origin)).toBe(true);
});
