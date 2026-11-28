import {expect,test,type Page} from '@playwright/test';
import type {Profile} from '@infini-golf/shared';
import solutions from '../../packages/content/src/solutions.json' with {type:'json'};

// Currency and ownership are changed only by visible golf/shop controls.
// Read-only collection requests verify persistence without granting test funds.
async function profile(page:Page):Promise<Profile>{const response=await page.request.get('/api/collection');expect(response.ok()).toBe(true);return response.json();}
async function ready(page:Page){await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();await expect(page.locator('.profile-chip')).toContainText('LEVEL');await expect(page.locator('.scene-status')).toHaveCount(0);}
async function shop(page:Page){await page.getByRole('button',{name:'Collection',exact:true}).click();await page.getByRole('button',{name:'Styles & shop',exact:true}).click();await expect(page.getByRole('heading',{name:'Make your game yours',exact:true})).toBeVisible();}
const coral=(page:Page)=>page.locator('.cosmetic-card').filter({has:page.getByRole('heading',{name:'Coral Pop',exact:true})});
async function clearThroughControls(page:Page,id:keyof typeof solutions,title:string){
 await page.getByRole('button',{name:'Play',exact:true}).click();
 await page.getByRole('textbox',{name:'Search holes',exact:true}).fill(title);
 await page.locator('.hole-card').filter({has:page.getByRole('heading',{name:title,exact:true})}).click();await ready(page);
 await expect(page.locator('.play-heading h1')).toContainText(title);
 for(const command of solutions[id].commands){
  if(command.type!=='shot')throw Error('The shop journey uses static authored holes with visible shot controls.');
  if(!await page.getByLabel('Aim degrees',{exact:true}).isVisible())await page.getByRole('button',{name:'Aim controls',exact:true}).click();
  const shoot=page.getByRole('button',{name:'Shoot',exact:true});await expect(shoot).toBeEnabled();
  await page.getByLabel('Aim degrees',{exact:true}).fill(String(Math.atan2(command.y,command.x)*180/Math.PI));
  await page.getByLabel('Power percent',{exact:true}).fill(String(Math.hypot(command.x,command.y)/10));
  const before=await page.getByTestId('strokes').innerText();await shoot.click();await expect(page.getByTestId('strokes')).not.toHaveText(before);
 }
 await expect(page.locator('.reward-row')).toContainText('Verified');await expect(page.locator('.reward-row')).toContainText('+25 coins');
}

test('earned coins buy Coral Pop once and equipped ownership survives reload',async({page},info)=>{
 test.setTimeout(150000);
 await page.goto('/h/hello-cup?v=1');await ready(page);const original=await profile(page);expect(original.coins).toBe(0);expect(original.cosmetics).not.toContain('ball-coral');
 await shop(page);await expect(coral(page).getByRole('button',{name:'120 coins',exact:true})).toBeVisible();
 await coral(page).getByRole('button',{name:'120 coins',exact:true}).click();await expect(page.getByRole('status')).toContainText('Not enough earned coins');
 const insufficient=await profile(page);expect(insufficient.coins).toBe(0);expect(insufficient.cosmetics).not.toContain('ball-coral');await page.getByRole('button',{name:'Dismiss notification',exact:true}).click();

 const holes=[['hello-cup','Hello, Cup'],['bank-on-it','Bank on It'],['sand-wishes','Sand Wishes'],['rough-edges','Rough Edges'],['cold-feet','Cold Feet']] as const;
 for(const [index,[id,title]] of holes.entries()){
  await clearThroughControls(page,id,title);const earned=await profile(page);expect(earned.coins).toBe((index+1)*25);expect(earned.firstClears).toContain(id);
 }
 const beforeBuy=await profile(page);expect(beforeBuy.coins).toBe(125);
 await shop(page);await expect(page.locator('.header-player .coins')).toHaveText(/●\s*125/);
 await coral(page).getByRole('button',{name:'120 coins',exact:true}).click();await expect(coral(page).getByRole('button',{name:'Equip',exact:true})).toBeVisible();
 const purchased=await profile(page);expect(purchased.coins).toBe(5);expect(purchased.cosmetics.filter(id=>id==='ball-coral')).toHaveLength(1);await expect(page.locator('.header-player .coins')).toHaveText(/●\s*5/);
 await coral(page).getByRole('button',{name:'Equip',exact:true}).click();await expect(coral(page).getByRole('button',{name:'Equipped',exact:true})).toBeVisible();
 const equipped=await profile(page);expect(equipped.equipped.ball).toBe('ball-coral');expect(equipped.coins).toBe(5);
 // Re-selecting an owned, equipped cosmetic cannot create a second charge.
 await coral(page).getByRole('button',{name:'Equipped',exact:true}).click();expect((await profile(page)).coins).toBe(5);
 await coral(page).screenshot({path:`docs/evidence/shop-${info.project.name}-coral-equipped.png`});
 await page.reload();await expect(page.getByRole('heading',{name:'Your next little adventure.',exact:true})).toBeVisible();await shop(page);await expect(coral(page).getByRole('button',{name:'Equipped',exact:true})).toBeVisible();
 const restored=await profile(page);expect(restored.id).toBe(original.id);expect(restored.coins).toBe(5);expect(restored.equipped.ball).toBe('ball-coral');expect(restored.cosmetics.filter(id=>id==='ball-coral')).toHaveLength(1);await expect(page.locator('.header-player .coins')).toHaveText(/●\s*5/);
 await info.attach('persisted-earned-purchase',{body:JSON.stringify({playerId:restored.id,clearedHoles:holes.map(([id])=>id),earned:beforeBuy.coins,price:120,remaining:restored.coins,ownedCount:restored.cosmetics.filter(id=>id==='ball-coral').length,equipped:restored.equipped.ball},null,2),contentType:'application/json'});
});
