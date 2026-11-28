import {describe,it,expect} from 'vitest';
import {placeChargeBubble,type ChargePoint,type ChargeRect} from '../apps/web/src/charge-placement';
const bounds={left:8,top:8,width:344,height:384},size={width:96,height:55};
function clear(rect:ChargeRect,ball:ChargePoint,tip:ChargePoint,radius=12){
 const x=Math.max(rect.left,Math.min(rect.left+rect.width,ball.x)),y=Math.max(rect.top,Math.min(rect.top+rect.height,ball.y));expect(Math.hypot(x-ball.x,y-ball.y)).toBeGreaterThanOrEqual(radius+9.99);
 for(let i=0;i<=300;i++){const px=ball.x+(tip.x-ball.x)*i/300,py=ball.y+(tip.y-ball.y)*i/300;expect(px>rect.left-8&&px<rect.left+rect.width+8&&py>rect.top-8&&py<rect.top+rect.height+8,`arrow t=${i/300}`).toBe(false);}
}
describe('screen-space shot power placement',()=>{
 it.each(Array.from({length:16},(_,i)=>i*22.5))('places the whole readout opposite a %i° projected arrow',degrees=>{
  const angle=degrees*Math.PI/180,ball={x:180,y:200},tip={x:ball.x+Math.cos(angle)*130,y:ball.y+Math.sin(angle)*130},rect=placeChargeBubble({bounds,ball,ballRadius:12,arrowEnd:tip,...size})!;
  expect(rect).not.toBeNull();expect(rect.placement).toBe('opposite');for(const x of [rect.left,rect.left+rect.width])for(const y of [rect.top,rect.top+rect.height])expect((x-ball.x)*Math.cos(angle)+(y-ball.y)*Math.sin(angle)).toBeLessThan(-12);clear(rect,ball,tip);
 });
 it('keeps edge fallbacks inside the viewport and clear in every direction',()=>{
  for(const ball of [{x:18,y:18},{x:342,y:18},{x:18,y:382},{x:342,y:382},{x:180,y:18},{x:180,y:382},{x:18,y:200},{x:342,y:200}])for(let angle=0;angle<Math.PI*2;angle+=Math.PI/8){const tip={x:ball.x+Math.cos(angle)*280,y:ball.y+Math.sin(angle)*280},rect=placeChargeBubble({bounds,ball,ballRadius:12,arrowEnd:tip,...size})!;expect(rect).not.toBeNull();expect(rect.left).toBeGreaterThanOrEqual(bounds.left);expect(rect.top).toBeGreaterThanOrEqual(bounds.top);expect(rect.left+rect.width).toBeLessThanOrEqual(bounds.left+bounds.width);expect(rect.top+rect.height).toBeLessThanOrEqual(bounds.top+bounds.height);clear(rect,ball,tip);}
 });
 it('uses a clear side when camera or cancel controls occupy the preferred location',()=>{
  const ball={x:180,y:200},arrowEnd={x:180,y:80},obstacle={left:110,top:220,width:140,height:165},rect=placeChargeBubble({bounds,ball,ballRadius:12,arrowEnd,...size,obstacles:[obstacle]})!;expect(rect).not.toBeNull();expect(rect.left+rect.width<=obstacle.left||rect.left>=obstacle.left+obstacle.width||rect.top+rect.height<=obstacle.top).toBe(true);clear(rect,ball,arrowEnd);
 });
 it('respects only the visible portion of a scrolled scene',()=>{
  const clipped={left:8,top:180,width:344,height:160},ball={x:180,y:260},arrowEnd={x:180,y:100},rect=placeChargeBubble({bounds:clipped,ball,ballRadius:12,arrowEnd,...size})!;expect(rect.top).toBeGreaterThanOrEqual(180);expect(rect.top+rect.height).toBeLessThanOrEqual(340);clear(rect,ball,arrowEnd);
 });
 it('does not place an obstructing or invalid readout when no safe area exists',()=>{
  expect(placeChargeBubble({bounds:{left:0,top:0,width:96,height:55},ball:{x:48,y:28},ballRadius:12,arrowEnd:{x:48,y:0},...size})).toBeNull();expect(placeChargeBubble({bounds,ball:{x:180,y:200},ballRadius:12,arrowEnd:{x:NaN,y:0},...size})).toBeNull();
 });
});
