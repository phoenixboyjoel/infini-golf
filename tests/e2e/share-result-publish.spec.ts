import {expect,test,type Locator,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import type {Draft,HoleSnapshot} from '@infini-golf/shared';

// Keep the inherited protected-preview bypass cookie while giving each journey
// its own player. All draft, clear, and publication writes use visible controls.
test.use({serviceWorkers:'block',trace:'off',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
test.beforeEach(async({page,baseURL})=>{
 let preview=false;
 try{const url=new URL(baseURL||'');preview=url.protocol==='https:'&&/^infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(url.hostname);}catch{}
 test.skip(!preview,'Result and publication acceptance writes only to the isolated protected preview.');
 await page.context().clearCookies({name:'cg_session'});
});

async function ready(page:Page){
 await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();
 await expect(page.locator('.profile-chip')).toContainText('LEVEL');
 await expect(page.locator('.scene-status')).toHaveCount(0);
}
async function shoot(page:Page,angle:number,power:number){
 if(!await page.getByLabel('Aim degrees',{exact:true}).isVisible())await page.getByRole('button',{name:'Aim controls',exact:true}).click();
 await expect(page.getByRole('button',{name:'Shoot',exact:true})).toBeEnabled();
 await page.getByLabel('Aim degrees',{exact:true}).fill(String(angle));
 await page.getByLabel('Power percent',{exact:true}).fill(String(power));
 await page.getByRole('button',{name:'Shoot',exact:true}).click();
 await expect(page.getByTestId('strokes')).toHaveText(/^1\s*\/\s*12$/);
 await expect(page.locator('.result-card').getByRole('heading',{name:'Hole in one!',exact:true})).toBeVisible();
 await expect(page.locator('.result-card .reward-row')).toContainText('Verified');
}
async function sharedLink(page:Page,dialog:Locator,expected:{kind:'hole';id:string;version:number}){
 await expect(dialog.getByLabel('Course link',{exact:true})).toHaveValue(/^https:\/\//);
 const value=await dialog.getByLabel('Course link',{exact:true}).inputValue(),url=new URL(value);
 expect(url.pathname).toMatch(/^\/[A-HJ-NP-Z2-9]{7}$/);
 expect(url.search).toBe('');expect(url.hash).toBe('');
 const resolved=await page.request.get('/api/links/resolve/'+url.pathname.slice(1));
 expect(resolved.ok()).toBe(true);expect(await resolved.json()).toEqual(expected);
 const canonical=await page.request.get(`/api/holes/${encodeURIComponent(expected.id)}/share?v=${expected.version}`);
 expect(canonical.ok()).toBe(true);expect((await canonical.json()).url).toBe(value);
 return url;
}

test('a real one-stroke result shares the exact published version and Escape preserves the verified result',async({page},info)=>{
 test.setTimeout(90000);
 await page.goto('/');await page.getByLabel('Search holes',{exact:true}).fill('Hello, Cup');
 await page.getByRole('button',{name:'Play Hello, Cup',exact:true}).click();await ready(page);
 await shoot(page,-90,41.2);
 const result=page.locator('.result-card'),reward=await result.locator('.reward-row').innerText();
 const shareButton=result.getByRole('button',{name:'Share your result',exact:true});
 // Safari does not focus buttons on pointer clicks. Open with the keyboard so
 // the focus-restoration assertion checks an actual focused invoker.
 await shareButton.focus();await shareButton.press('Enter');
 const dialog=page.getByRole('dialog',{name:'Share this course',exact:true});await expect(dialog).toBeVisible();
 const link=await sharedLink(page,dialog,{kind:'hole',id:'hello-cup',version:2});
 await expect(dialog.locator('.share-intro')).toHaveText('1 stroke. Give a friend a score to chase.');
 await dialog.locator('summary').filter({hasText:'Preview your message'}).click();
 await expect(dialog.getByLabel('Share message',{exact:true})).toHaveValue(`I finished Hello, Cup in 1 stroke on infini.golf. Can you beat it?\n${link.href}`);
 await expect(dialog.locator('.share-preview')).toHaveAttribute('src','/share-images/holes/hello-cup.png?v=2');
 await info.attach('verified-result-share',{body:await page.screenshot(),contentType:'image/png'});
 await page.keyboard.press('Escape');
 await expect(dialog).toHaveCount(0);
 await expect(result.getByRole('heading',{name:'Hole in one!',exact:true})).toBeVisible();
 await expect(result.locator('.reward-row')).toHaveText(reward,{useInnerText:true});
 await expect(page.getByTestId('strokes')).toHaveText(/^1\s*\/\s*12$/);
 await expect(shareButton).toBeFocused();
});

test('saving, clearing and publishing the default draft exposes its real PNG and restores publication-dialog focus',async({page},info)=>{
 test.setTimeout(120000);
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Your next little adventure.',exact:true})).toBeVisible();
 await expect(page.locator('.profile-chip')).toContainText('LEVEL');
 await page.getByRole('button',{name:'Create a course',exact:true}).click();
 const builder=page.getByRole('region',{name:'Course builder',exact:true});await expect(builder).toBeVisible();
 const title=`Share garden ${info.project.name} ${crypto.randomUUID().slice(0,8)}`;
 await page.getByLabel('Hole title',{exact:true}).fill(title);
 const save=page.getByTitle('Save draft now');await expect(save).toBeEnabled();await save.click();await expect(save).toHaveText('Saved');
 const drafts=await page.request.get('/api/drafts');expect(drafts.ok()).toBe(true);
 const saved=(await drafts.json() as Draft[]).find(draft=>draft.hole.title===title);expect(saved).toBeTruthy();
 expect(saved!.hole.objects.find(part=>part.partId==='tee')).toMatchObject({x:4,y:8.5});
 expect(saved!.hole.objects.find(part=>part.partId==='cup')).toMatchObject({x:8,y:3.5});
 await expect(page.getByRole('button',{name:'Publish',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Test from tee',exact:true}).click();await ready(page);
 await expect(page.locator('.play-heading')).toContainText('CREATOR PLAYTEST');
 // The untouched starter layout clears along its tee-to-cup diagonal. This
 // ordinary numeric shot is verified by the server, not injected as a replay.
 await shoot(page,-51.3,48);
 await expect(page.getByRole('button',{name:'Share your result',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Return to editor',exact:true}).click();
 await expect(page.getByRole('button',{name:'Publish',exact:true})).toBeEnabled();
 const publication=page.waitForResponse(response=>new URL(response.url()).pathname===`/api/drafts/${saved!.id}/publish`&&response.request().method()==='POST');
 await page.getByRole('button',{name:'Publish',exact:true}).click();
 const response=await publication;expect(response.ok()).toBe(true);
 const published=await response.json() as {hole:HoleSnapshot;url:string};
 expect(published.hole).toMatchObject({id:saved!.id,title,version:1});
 expect(published.hole.objects).toEqual(saved!.hole.objects);
 const live=page.getByRole('dialog',{name:'Your green is live.',exact:true});await expect(live).toBeVisible();
 const originalLink=await live.getByLabel('Share this hole',{exact:true}).inputValue();
 await live.getByRole('button',{name:'Share this course',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Share this course',exact:true});await expect(dialog).toBeVisible();
 await expect(live).toHaveCount(0);await expect(page.getByRole('dialog')).toHaveCount(1);
 const link=await sharedLink(page,dialog,{kind:'hole',id:published.hole.id,version:published.hole.version});expect(link.href).toBe(originalLink);
 await dialog.locator('summary').filter({hasText:'Preview your message'}).click();
 await expect(dialog.getByLabel('Share message',{exact:true})).toHaveValue(`Try ${title} on infini.golf. A little course to pass around.\n${link.href}`);
 const imagePath=`/share-images/holes/${encodeURIComponent(published.hole.id)}.png?v=${published.hole.version}`;
 const image=dialog.getByRole('img',{name:`${title} share preview`,exact:true});await expect(image).toHaveAttribute('src',imagePath);
 await expect.poll(()=>image.evaluate(node=>{const img=node as HTMLImageElement;return [img.naturalWidth,img.naturalHeight];})).toEqual([1200,630]);
 const downloadEvent=page.waitForEvent('download');await dialog.getByRole('button',{name:'Save image',exact:true}).click();const download=await downloadEvent;
 expect(download.suggestedFilename()).toBe(`infini-golf-${link.pathname.slice(1)}.png`);expect(await download.failure()).toBeNull();
 const file=await download.path();expect(file).toBeTruthy();const bytes=await readFile(file!);
 expect(bytes.subarray(0,8).toString('hex')).toBe('89504e470d0a1a0a');expect([bytes.readUInt32BE(16),bytes.readUInt32BE(20)]).toEqual([1200,630]);
 const png=await page.request.get(imagePath,{headers:{'cache-control':'no-cache'}});expect(png.ok()).toBe(true);expect(png.headers()['content-type']).toContain('image/png');
 expect(bytes.equals(await png.body())).toBe(true);expect(png.headers().etag).toBe(`"${createHash('sha256').update(bytes).digest('hex')}"`);
 await info.attach('newly-published-share-image',{body:bytes,contentType:'image/png'});
 await dialog.getByRole('button',{name:'Close',exact:true}).click();
 await expect(dialog).toHaveCount(0);await expect(live).toBeVisible();await expect(page.getByRole('dialog')).toHaveCount(1);
 const field=live.getByLabel('Share this hole',{exact:true});await expect(field).toHaveValue(originalLink);await expect(field).toBeFocused();
 await page.keyboard.press('Shift+Tab');await expect(live.getByRole('button',{name:'Keep building',exact:true})).toBeFocused();
 await page.keyboard.press('Tab');await expect(field).toBeFocused();
});
