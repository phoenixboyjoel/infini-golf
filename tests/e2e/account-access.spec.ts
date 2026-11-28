import {expect,test,type Locator,type Page} from '@playwright/test';
import type {Profile} from '@infini-golf/shared';

// Credentials and request bodies must never enter retained traces. Keep the
// inherited preview bypass cookie; only replace this test's game session.
test.use({serviceWorkers:'block',trace:'off'});
function isPreview(baseURL?:string){
 if(!baseURL)return false;
 try{const url=new URL(baseURL);return url.protocol==='https:'&&/^infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(url.hostname);}catch{return false;}
}
test.beforeEach(async({page,baseURL})=>{
 test.skip(!isPreview(baseURL),'Account writes are restricted to the isolated infinigolf validation preview.');
 await page.context().clearCookies({name:'cg_session'});
});

const credentials=()=>({email:`account-preview-${crypto.randomUUID()}@example.test`,password:`Preview:${crypto.randomUUID()}`,name:'Preview golfer '+crypto.randomUUID().slice(0,6)});
async function profile(page:Page){const response=await page.request.get('/api/session');expect(response.ok()).toBe(true);return await response.json() as Profile;}
async function home(page:Page){const current=await profile(page);await page.goto('/');await expect(page.locator('.profile-chip')).toContainText(current.name);return current;}
async function signInForm(page:Page){
 const dialog=page.getByRole('dialog',{name:'Sign in',exact:true});await expect(dialog).toBeVisible();
 await expect(dialog.getByLabel('Display name',{exact:true})).toHaveCount(0);await expect(dialog.getByRole('button',{name:'Create account',exact:true})).toHaveCount(0);
 await expect(dialog.getByLabel('Email',{exact:true})).toHaveAttribute('autocomplete','email');await expect(dialog.getByLabel('Password',{exact:true})).toHaveAttribute('autocomplete','current-password');
 await expect(dialog.getByRole('button',{name:'Sign in',exact:true})).toHaveAttribute('type','submit');return dialog;
}
async function signUpForm(page:Page){
 const dialog=page.getByRole('dialog',{name:'Keep my progress',exact:true});await expect(dialog).toBeVisible();await expect(dialog.getByLabel('Display name',{exact:true})).toBeVisible();
 await expect(dialog.getByLabel('Email',{exact:true})).toHaveAttribute('autocomplete','email');await expect(dialog.getByLabel('Password',{exact:true})).toHaveAttribute('autocomplete','new-password');
 await expect(dialog.getByLabel('Password',{exact:true})).toHaveAttribute('minlength','10');await expect(dialog.getByRole('button',{name:'Create account',exact:true})).toHaveAttribute('type','submit');return dialog;
}
async function pendingCannotClose(page:Page,dialog:Locator,submitName:string,switchName:string){
 await expect(dialog.getByRole('button',{name:submitName,exact:true})).toBeDisabled();await expect(dialog.getByLabel('Email',{exact:true})).toBeDisabled();await expect(dialog.getByLabel('Password',{exact:true})).toBeDisabled();
 await expect(dialog.getByRole('button',{name:switchName,exact:true})).toBeDisabled();
 await page.keyboard.press('Enter');await page.keyboard.press('Enter');await page.keyboard.press('Escape');await expect(dialog).toBeVisible();
 await dialog.getByRole('button',{name:'Close',exact:true}).click();await expect(dialog).toBeVisible();
 await page.locator('.modal-backdrop').click({position:{x:2,y:2}});await expect(dialog).toBeVisible();
}
async function fitsPhone(page:Page,dialog:Locator){
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(await dialog.evaluate(element=>{const rect=element.getBoundingClientRect();return rect.left>=0&&rect.right<=innerWidth;})).toBe(true);
}

test('creating an account keeps the guest collection; Enter signs back into the same account without creating another',async({page})=>{
 test.setTimeout(90000);
 await home(page);const starter=await page.request.post('/api/onboarding',{data:{skip:true}});expect(starter.ok()).toBe(true);const guest=await profile(page);expect(guest.isGuest).toBe(true);expect(guest.entitlements.length).toBeGreaterThan(0);
 await page.reload();await expect(page.locator('.profile-chip')).toContainText(guest.name);
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Collection',exact:true}).click();await page.getByRole('button',{name:'Keep your progress',exact:true}).click();
 const signup=await signUpForm(page),account=credentials();await signup.getByLabel('Display name',{exact:true}).fill(account.name);await signup.getByLabel('Email',{exact:true}).fill(account.email);await signup.getByLabel('Password',{exact:true}).fill(account.password);
 const requests:{path:string;keys:string[]}[]=[];
 page.on('request',request=>{const path=new URL(request.url()).pathname;if(request.method()==='POST'&&['/api/account/upgrade','/api/account/signin'].includes(path))requests.push({path,keys:Object.keys(request.postDataJSON()).sort()});});
 let release!:()=>void,entered!:()=>void;const held=new Promise<void>(resolve=>{release=resolve;}),arrived=new Promise<void>(resolve=>{entered=resolve;});
 await page.route('**/api/account/upgrade',async route=>{entered();await held;await route.continue();});
 const created=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/account/upgrade'&&response.request().method()==='POST');
 try{
  await signup.getByLabel('Password',{exact:true}).press('Enter');await arrived;await pendingCannotClose(page,signup,'Creating account…','Sign in');expect(requests.filter(request=>request.path==='/api/account/upgrade')).toHaveLength(1);
  release();const response=await created;expect(response.ok()).toBe(true);await expect(signup).toHaveCount(0);
 }finally{release();}
 const saved=await profile(page);expect(saved).toMatchObject({id:guest.id,name:account.name,isGuest:false,xp:guest.xp,coins:guest.coins,entitlements:guest.entitlements,cosmetics:guest.cosmetics,equipped:guest.equipped,firstClears:guest.firstClears});
 await page.getByRole('button',{name:'Your account',exact:true}).click();const summary=page.getByRole('dialog',{name:'Your account',exact:true});await expect(summary).toContainText(account.name);await expect(summary.getByLabel('Email',{exact:true})).toHaveCount(0);
 const signedOut=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/account/signout'&&response.request().method()==='POST'),newSession=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/session'&&response.request().method()==='GET');await summary.getByRole('button',{name:'Sign out',exact:true}).click();expect((await signedOut).ok()).toBe(true);
 const afterSignOut=await(await newSession).json() as Profile;await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.locator('.profile-chip')).toContainText(afterSignOut.name);expect(afterSignOut.isGuest).toBe(true);expect(afterSignOut.id).not.toBe(guest.id);
 await page.locator('.profile-chip').click();const signin=await signInForm(page);await signin.getByLabel('Email',{exact:true}).fill(account.email);await signin.getByLabel('Password',{exact:true}).fill(account.password+'-wrong');
 const wrongPassword=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/account/signin'&&response.request().method()==='POST');await signin.getByRole('button',{name:'Sign in',exact:true}).click();expect((await wrongPassword).status()).toBe(401);await expect(signin.getByRole('alert')).toContainText('Email or password was not recognized.');await expect(signin.getByLabel('Display name',{exact:true})).toHaveCount(0);await expect(signin.getByLabel('Email',{exact:true})).toHaveValue(account.email);await signin.getByLabel('Password',{exact:true}).fill(account.password);
 const signedIn=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/account/signin'&&response.request().method()==='POST');await signin.getByLabel('Password',{exact:true}).press('Enter');expect((await signedIn).ok()).toBe(true);await expect(signin).toHaveCount(0);
 expect(await profile(page)).toMatchObject({id:guest.id,name:account.name,isGuest:false,entitlements:guest.entitlements,xp:guest.xp,coins:guest.coins});
 expect(requests.filter(request=>request.path==='/api/account/upgrade')).toHaveLength(1);expect(requests.filter(request=>request.path==='/api/account/signin')).toEqual([{path:'/api/account/signin',keys:['email','password']},{path:'/api/account/signin',keys:['email','password']}]);
 await page.reload();await expect(page.locator('.profile-chip')).toContainText(account.name);
});

test('failed sign-in stays on its own form, prevents pending duplicates, and clears passwords and errors when switching screens',async({page})=>{
 const guest=await home(page),unknown=credentials();await page.locator('.profile-chip').click();const signin=await signInForm(page);
 await signin.getByLabel('Email',{exact:true}).fill(unknown.email);await signin.getByLabel('Password',{exact:true}).fill(unknown.password);
 let attempts=0,upgrades=0,release!:()=>void,entered!:()=>void;const held=new Promise<void>(resolve=>{release=resolve;}),arrived=new Promise<void>(resolve=>{entered=resolve;});
 page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname==='/api/account/upgrade')upgrades++;});
 await page.route('**/api/account/signin',async route=>{attempts++;entered();await held;await route.fulfill({status:503,json:{error:'The sign-in service is temporarily unavailable.'}});});
 const denied=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/account/signin'&&response.request().method()==='POST');
 try{
  await signin.getByRole('button',{name:'Sign in',exact:true}).click();await arrived;await pendingCannotClose(page,signin,'Signing in…','Keep my progress');expect(attempts).toBe(1);
  release();expect((await denied).status()).toBe(503);await expect(signin.getByRole('alert')).toContainText('The sign-in service is temporarily unavailable.');
 }finally{release();}
 await expect(signin.getByLabel('Email',{exact:true})).toHaveValue(unknown.email);await expect(signin.getByLabel('Password',{exact:true})).toHaveValue(unknown.password);await expect(signin.getByRole('button',{name:'Sign in',exact:true})).toBeEnabled();await expect(signin.getByLabel('Display name',{exact:true})).toHaveCount(0);expect(upgrades).toBe(0);
 await signin.getByRole('button',{name:'Keep my progress',exact:true}).click();let signup=await signUpForm(page);await expect(signup.getByLabel('Password',{exact:true})).toHaveValue('');await expect(signup.getByRole('alert')).toHaveCount(0);
 await signup.getByLabel('Display name',{exact:true}).fill('Discard this name');await signup.getByLabel('Password',{exact:true}).fill(unknown.password);await signup.getByRole('button',{name:'Sign in',exact:true}).click();
 const switched=await signInForm(page);await expect(switched.getByLabel('Password',{exact:true})).toHaveValue('');await expect(switched.getByRole('alert')).toHaveCount(0);await switched.getByLabel('Password',{exact:true}).fill(unknown.password);
 await switched.getByRole('button',{name:'Close',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await page.locator('.profile-chip').click();const reopened=await signInForm(page);await expect(reopened.getByLabel('Email',{exact:true})).toHaveValue('');await expect(reopened.getByLabel('Password',{exact:true})).toHaveValue('');await expect(reopened.getByRole('alert')).toHaveCount(0);
 await reopened.getByRole('button',{name:'Keep my progress',exact:true}).click();signup=await signUpForm(page);await expect(signup.getByLabel('Display name',{exact:true})).toHaveValue(guest.name);await expect(signup.getByLabel('Email',{exact:true})).toHaveValue('');await expect(signup.getByLabel('Password',{exact:true})).toHaveValue('');expect(attempts).toBe(1);expect(upgrades).toBe(0);
});

test('360px header, collection, feedback and staff entry points open the correct separate account screen without overflow',async({page},info)=>{
 await page.setViewportSize({width:360,height:800});await home(page);await page.getByRole('button',{name:'Settings',exact:true}).click();await page.getByRole('dialog',{name:'Make yourself comfortable.',exact:true}).getByRole('button',{name:'Sign in',exact:true}).click();let dialog=await signInForm(page);await fitsPhone(page,dialog);await info.attach('account-mobile-sign-in-empty',{body:await page.screenshot(),contentType:'image/png'});await dialog.getByRole('button',{name:'Close',exact:true}).click();
 const navigation=page.getByRole('navigation',{name:'Main navigation'});await navigation.getByRole('button',{name:'Collection',exact:true}).click();await page.getByRole('button',{name:'Keep your progress',exact:true}).click();dialog=await signUpForm(page);await fitsPhone(page,dialog);await info.attach('account-mobile-sign-up-empty',{body:await page.screenshot(),contentType:'image/png'});await dialog.getByRole('button',{name:'Close',exact:true}).click();
 await navigation.getByRole('button',{name:'Player Feedback',exact:true}).click();await expect(page).toHaveURL(/\/feedback$/);await expect(page.getByRole('heading',{name:'Player feedback',exact:true})).toBeVisible();
 const feedback=page.locator('.feedback-account-note');await feedback.getByRole('button',{name:'Keep my progress',exact:true}).click();dialog=await signUpForm(page);await fitsPhone(page,dialog);await dialog.getByRole('button',{name:'Close',exact:true}).click();
 await feedback.getByRole('button',{name:'Sign in',exact:true}).click();dialog=await signInForm(page);await fitsPhone(page,dialog);await dialog.getByRole('button',{name:'Close',exact:true}).click();
 await expect(navigation).not.toContainText(/admin|inbox/i);await page.goto('/admin/feedback');await expect(page.getByRole('heading',{name:'Staff access required',exact:true})).toBeVisible();await page.getByRole('button',{name:'Sign in to staff account',exact:true}).click();dialog=await signInForm(page);await fitsPhone(page,dialog);
 await expect(dialog.getByRole('button',{name:'Keep my progress',exact:true})).toBeVisible();await dialog.getByRole('button',{name:'Close',exact:true}).click();expect((await page.request.get('/api/admin/feedback')).status()).toBe(403);
});
