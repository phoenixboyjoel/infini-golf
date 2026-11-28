import {expect,type Locator,type Page} from '@playwright/test';

/** Read rendered geometry only; no camera/aim implementation is reproduced here. */
export async function readableClearOfAim(page:Page,scene:Locator,bubble:Locator){
 await expect(bubble).toBeVisible();
 await expect.poll(async()=>{
  const box=await bubble.boundingBox(),board=await scene.boundingBox();if(!box||!board)return false;
  const attrs=await scene.evaluate(element=>({...((element as HTMLElement).dataset)})),ball={x:board.x+Number(attrs.ballX),y:board.y+Number(attrs.ballY)},start={x:board.x+Number(attrs.aimStartX),y:board.y+Number(attrs.aimStartY)},end={x:board.x+Number(attrs.aimTipX),y:board.y+Number(attrs.aimTipY)},radius=Number(attrs.ballRadius),viewport=page.viewportSize()!;
  if(![ball.x,ball.y,start.x,start.y,end.x,end.y,radius].every(Number.isFinite))return false;
  if(box.x<0||box.y<0||box.x+box.width>viewport.width||box.y+box.height>viewport.height)return false;
  const nearestX=Math.max(box.x,Math.min(box.x+box.width,ball.x)),nearestY=Math.max(box.y,Math.min(box.y+box.height,ball.y));
  if(Math.hypot(nearestX-ball.x,nearestY-ball.y)<radius+8)return false;
  for(let i=0;i<=300;i++){const x=start.x+(end.x-start.x)*i/300,y=start.y+(end.y-start.y)*i/300;if(x>box.x-7&&x<box.x+box.width+7&&y>box.y-7&&y<box.y+box.height+7)return false;}
  if(await bubble.getAttribute('data-placement')==='opposite')for(const x of [box.x,box.x+box.width])for(const y of [box.y,box.y+box.height])if((x-ball.x)*(end.x-start.x)+(y-ball.y)*(end.y-start.y)>1)return false;
  return true;
 },{message:'The power readout stays inside the viewport and clear of the ball and projected arrow.'}).toBe(true);
 const colors=await bubble.evaluate(element=>{const style=getComputedStyle(element),value=getComputedStyle(element.querySelector('strong')!);return{foreground:value.color,background:style.backgroundColor,pointerEvents:style.pointerEvents};});
 expect(colors.foreground).toBe('rgb(255, 255, 255)');const channels=colors.background.match(/[\d.]+/g)!.map(Number);expect(channels).toHaveLength(3);expect(Math.max(...channels),'An opaque near-black background keeps power readable.').toBeLessThanOrEqual(35);expect(colors.pointerEvents).toBe('none');
}
