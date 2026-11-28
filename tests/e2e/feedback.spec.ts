import {expect,test,type Page} from '@playwright/test';
import type {FeedbackPage,FeedbackReceipt,Profile} from '@infini-golf/shared';

// Keep the inherited protected-preview bypass cookie. Never send test messages
// to the production apex, www hostname, or stable production Vercel alias.
test.use({serviceWorkers:'block',trace:'off'});
function isPreview(baseURL?:string){
 if(!baseURL)return false;
 try{return /^infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(new URL(baseURL).hostname);}catch{return false;}
}
test.beforeEach(async({page,baseURL})=>{
 test.skip(!isPreview(baseURL),'Feedback writes are restricted to the isolated infinigolf validation preview.');
 await page.context().clearCookies({name:'cg_session'});
});

const tag=()=>crypto.randomUUID().slice(0,8);
async function openFeedback(page:Page){await page.goto('/feedback');await expect(page.getByRole('heading',{name:'Player feedback',exact:true})).toBeVisible();await expect(page.getByLabel('Subject',{exact:true})).toBeVisible();}
async function fillMessage(page:Page,subject:string,message:string){
 await page.getByRole('combobox',{name:'Category',exact:true}).selectOption('glitch');
 await page.getByLabel('Subject',{exact:true}).fill(subject);
 await page.getByRole('textbox',{name:'Message',exact:true}).fill(message);
 if(!await page.getByLabel('Course link or code (optional)',{exact:true}).isVisible())await page.getByText('Add course or device details (optional)',{exact:true}).click();
 await page.getByLabel('Course link or code (optional)',{exact:true}).fill('https://infini.golf/h/hello-cup?v=2');
 await page.getByLabel('Browser or device (optional)',{exact:true}).fill('Preview acceptance browser');
}
async function submit(page:Page){
 const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/feedback'&&r.request().method()==='POST');
 await page.getByRole('button',{name:'Send feedback',exact:true}).click();const received=await response;
 expect(received.ok(),await received.text()).toBe(true);await expect(page.getByRole('heading',{name:'Feedback received',exact:true})).toBeVisible();
 return await received.json() as FeedbackReceipt;
}
async function ownMessages(page:Page){const response=await page.request.get('/api/feedback');expect(response.ok()).toBe(true);return await response.json() as FeedbackPage;}
async function openMessage(page:Page,subject:string){await page.getByRole('button',{name:'Open feedback: '+subject,exact:true}).click();await expect(page.getByRole('heading',{name:subject,exact:true})).toBeVisible();}

test('public navigation submits feedback with a receipt and private history that survives reload',async({page})=>{
 await page.goto('/');await expect(page.locator('.profile-chip')).toContainText('LEVEL');
 const navigation=page.getByRole('navigation',{name:'Main navigation'});await expect(navigation).not.toContainText(/admin|inbox/i);
 await navigation.getByRole('button',{name:'Player Feedback',exact:true}).click();await expect(page).toHaveURL(/\/feedback$/);
 await expect(page.getByRole('heading',{name:'Player feedback',exact:true})).toBeVisible();
 const subject='Putting observation '+tag(),message='The ball felt good, but I noticed an unclear cue near the cup. This is a preview-only acceptance message.';
 await fillMessage(page,subject,message);const receipt=await submit(page);
 expect(receipt.feedback).toMatchObject({subject,message,category:'glitch',status:'new'});expect(receipt.receipt).toBeTruthy();
 await expect(page.getByLabel('Subject',{exact:true})).toHaveValue('');await expect(page.getByRole('textbox',{name:'Message',exact:true})).toHaveValue('');
 await expect(page.getByRole('heading',{name:'Your messages',exact:true})).toBeVisible();await openMessage(page,subject);
 await expect(page.getByText(message,{exact:true})).toBeVisible();
 const mine=await ownMessages(page);expect(mine.items.filter(item=>item.id===receipt.feedback.id)).toHaveLength(1);expect(mine.items.every(item=>!('author' in item))).toBe(true);
 await page.reload();await expect(page.getByRole('heading',{name:'Player feedback',exact:true})).toBeVisible();await openMessage(page,subject);await expect(page.getByText(message,{exact:true})).toBeVisible();
});

test('360px feedback retains a lost-response submission for retry and stores it only once',async({page},info)=>{
 await page.setViewportSize({width:360,height:800});await openFeedback(page);
 const navigation=page.getByRole('navigation',{name:'Main navigation'}),feedbackLink=navigation.getByRole('button',{name:'Player Feedback',exact:true});await expect(navigation).not.toContainText(/admin|inbox/i);await expect(feedbackLink).toBeVisible();
 expect(await feedbackLink.evaluate(element=>{const bounds=element.getBoundingClientRect();return bounds.left>=0&&bounds.right<=innerWidth;})).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const subject='Mobile retry '+tag(),message='My mobile suggestion remains intact after a temporary connection failure. Preview acceptance only.';
 await fillMessage(page,subject,message);await page.getByRole('combobox',{name:'Category',exact:true}).selectOption('idea');
 let first=true,release!:()=>void,entered!:()=>void,committed:FeedbackReceipt|undefined;const keys:string[]=[];
 const held=new Promise<void>(resolve=>{release=resolve;}),arrived=new Promise<void>(resolve=>{entered=resolve;});
 await page.route('**/api/feedback',async route=>{
  if(route.request().method()!=='POST'){await route.continue();return;}
  keys.push(route.request().postDataJSON().idempotencyKey);
  if(first){first=false;const response=await route.fetch();expect(response.ok(),await response.text()).toBe(true);committed=await response.json();entered();await held;await route.abort('failed');}
  else await route.continue();
 });
 try{
  await page.getByRole('button',{name:'Send feedback',exact:true}).click();await arrived;
  await expect(page.getByRole('button',{name:'Sending feedback…',exact:true})).toBeDisabled();
  await expect(page.getByLabel('Subject',{exact:true})).toHaveValue(subject);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  release();await expect(page.getByRole('button',{name:'Retry sending',exact:true})).toBeVisible();
  await expect(page.getByRole('textbox',{name:'Message',exact:true})).toHaveValue(message);await expect(page.getByRole('combobox',{name:'Category',exact:true})).toHaveValue('idea');
  await expect(page.getByLabel('Course link or code (optional)',{exact:true})).toHaveValue('https://infini.golf/h/hello-cup?v=2');await expect(page.getByLabel('Browser or device (optional)',{exact:true})).toHaveValue('Preview acceptance browser');
  const retried=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/feedback'&&r.request().method()==='POST');await page.getByRole('button',{name:'Retry sending',exact:true}).click();
  const accepted=await retried;expect(accepted.ok(),await accepted.text()).toBe(true);expect((await accepted.json() as FeedbackReceipt).feedback.id).toBe(committed!.feedback.id);
  await expect(page.getByRole('heading',{name:'Feedback received',exact:true})).toBeVisible();expect(keys).toHaveLength(2);expect(keys[1]).toBe(keys[0]);expect(keys[0]).toBeTruthy();
  expect((await ownMessages(page)).items.filter(item=>item.subject===subject)).toHaveLength(1);await expect(page.getByRole('textbox',{name:'Message',exact:true})).toHaveValue('');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await info.attach('feedback-mobile-receipt',{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
 }finally{release();}
});

test('players see only their feedback and neither guests nor registered players can open the staff inbox',async({page})=>{
 await openFeedback(page);const subject='Private player message '+tag();await fillMessage(page,subject,'This private message belongs to the first preview test player.');const receipt=await submit(page);
 await page.context().clearCookies({name:'cg_session'});await openFeedback(page);
 expect((await ownMessages(page)).items.some(item=>item.id===receipt.feedback.id)).toBe(false);
 expect((await page.request.get('/api/feedback/'+receipt.feedback.id)).status()).toBe(404);
 expect((await page.request.get('/api/admin/feedback')).status()).toBe(403);
 expect((await page.request.post('/api/admin/feedback/'+receipt.feedback.id+'/replies',{data:{idempotencyKey:crypto.randomUUID(),message:'This unauthorized reply must not be saved.'}})).status()).toBe(403);
 expect((await page.request.patch('/api/admin/feedback/'+receipt.feedback.id,{data:{status:'resolved'}})).status()).toBe(403);
 const account=await page.request.post('/api/account/upgrade',{data:{email:`feedback-preview-${crypto.randomUUID()}@example.test`,password:crypto.randomUUID()+':private-preview',name:'Feedback preview player'}});expect(account.ok(),await account.text()).toBe(true);
 const profile=await(await page.request.get('/api/session')).json() as Profile;expect(profile).toMatchObject({isGuest:false,role:'player'});
 expect((await page.request.get('/api/admin/feedback')).status()).toBe(403);expect((await page.request.get('/api/feedback/'+receipt.feedback.id)).status()).toBe(404);
 await page.goto('/admin/feedback');await expect(page.getByRole('heading',{name:'Feedback inbox',exact:true})).toHaveCount(0);await expect(page.getByText(/staff access|staff account|staff only|authorized staff/i).first()).toBeVisible();
});

test.describe('registered preview staff',()=>{
 // Playwright traces include filled inputs and request bodies; staff credentials
 // must not be retained in artifacts, even when this acceptance test fails.
 test('the owner replies and resolves a message, and its player sees the persisted response',async({page})=>{
  test.setTimeout(90000);
  test.skip(!process.env.E2E_FEEDBACK_ADMIN_EMAIL||!process.env.E2E_FEEDBACK_ADMIN_PASSWORD,'Registered staff credentials are supplied privately for the validation preview.');
  await openFeedback(page);const subject='Owner response '+tag(),message='Please confirm this preview message reached the private owner inbox.';
  await fillMessage(page,subject,message);const receipt=await submit(page);const playerCookie=(await page.context().cookies()).find(cookie=>cookie.name==='cg_session');expect(playerCookie).toBeTruthy();
  await page.locator('.profile-chip').click();const account=page.getByRole('dialog',{name:'Sign in',exact:true});await expect(account).toBeVisible();await expect(account.getByLabel('Display name',{exact:true})).toHaveCount(0);
  await account.getByLabel('Email',{exact:true}).fill(process.env.E2E_FEEDBACK_ADMIN_EMAIL!);await account.getByLabel('Password',{exact:true}).fill(process.env.E2E_FEEDBACK_ADMIN_PASSWORD!);
  await account.getByRole('button',{name:'Sign in',exact:true}).click();await expect(account).toHaveCount(0);
  const staff=await(await page.request.get('/api/session')).json() as Profile;expect(staff).toMatchObject({isGuest:false,role:'staff'});
  await expect(page.getByRole('navigation',{name:'Main navigation'})).not.toContainText(/admin|inbox/i);
  await page.goto('/admin/feedback');await expect(page.getByRole('heading',{name:'Feedback inbox',exact:true})).toBeVisible();
  await page.getByLabel('Search feedback',{exact:true}).fill(subject);await page.getByRole('button',{name:'Apply filters',exact:true}).click();await openMessage(page,subject);await expect(page.getByText(message,{exact:true})).toBeVisible();
  const reply='Thanks for the report. I reviewed the preview example and resolved this acceptance message.';
  await page.getByRole('textbox',{name:'Reply to player',exact:true}).fill(reply);const sent=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/admin/feedback/${receipt.feedback.id}/replies`&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Send reply',exact:true}).click();expect((await sent).ok()).toBe(true);await expect(page.getByRole('textbox',{name:'Reply to player',exact:true})).toHaveValue('');await expect(page.getByText(reply,{exact:true})).toBeVisible();
  await page.getByRole('combobox',{name:'Feedback status',exact:true}).selectOption('resolved');const changed=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/admin/feedback/${receipt.feedback.id}`&&r.request().method()==='PATCH');await page.getByRole('button',{name:'Save status',exact:true}).click();expect((await changed).ok()).toBe(true);
  const persistedResponse=await page.request.get('/api/admin/feedback?q='+encodeURIComponent(subject));expect(persistedResponse.ok()).toBe(true);const persisted=(await persistedResponse.json() as FeedbackPage).items.find(item=>item.id===receipt.feedback.id);expect(persisted).toMatchObject({status:'resolved'});expect(persisted!.replies.filter(item=>item.message===reply)).toHaveLength(1);
  await page.getByRole('button',{name:'Sign out',exact:true}).click();await expect(page.getByRole('heading',{name:'Feedback inbox',exact:true})).toHaveCount(0);
  await expect.poll(async()=>(await page.request.get('/api/admin/feedback')).status()).toBe(403);
  await page.context().clearCookies({name:'cg_session'});await page.context().addCookies([playerCookie!]);await openFeedback(page);await openMessage(page,subject);
  await expect(page.getByRole('heading',{name:'Reply from the owner',exact:true})).toBeVisible();await expect(page.getByText(reply,{exact:true})).toBeVisible();await expect(page.getByText('Resolved',{exact:true}).last()).toBeVisible();
  await page.reload();await expect(page.getByRole('heading',{name:'Player feedback',exact:true})).toBeVisible();await openMessage(page,subject);await expect(page.getByText(reply,{exact:true})).toBeVisible();
 });
});
