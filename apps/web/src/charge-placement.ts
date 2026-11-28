export type ChargePoint={x:number;y:number};
export type ChargeRect={left:number;top:number;width:number;height:number};
type ChargePlacementInput={bounds:ChargeRect;ball:ChargePoint;ballRadius:number;arrowStart?:ChargePoint;arrowEnd:ChargePoint;width:number;height:number;obstacles?:ChargeRect[]};
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const area=(a:ChargeRect,b:ChargeRect)=>Math.max(0,Math.min(a.left+a.width,b.left+b.width)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.top+a.height,b.top+b.height)-Math.max(a.top,b.top));
function crosses(rect:ChargeRect,a:ChargePoint,b:ChargePoint,padding:number){
 let low=0,high=1;for(const [start,end,min,max] of [[a.x,b.x,rect.left-padding,rect.left+rect.width+padding],[a.y,b.y,rect.top-padding,rect.top+rect.height+padding]]){const delta=end-start;if(Math.abs(delta)<1e-8){if(start<min||start>max)return false;continue;}const t1=(min-start)/delta,t2=(max-start)/delta;low=Math.max(low,Math.min(t1,t2));high=Math.min(high,Math.max(t1,t2));if(low>high)return false;}return true;
}

/** Prefer behind the ball; edge fallbacks must still leave the ball and arrow clear. */
export function placeChargeBubble({bounds,ball,ballRadius,arrowStart=ball,arrowEnd,width,height,obstacles=[]}:ChargePlacementInput):(ChargeRect&{placement:'opposite'|'edge'})|null{
 if(![bounds.left,bounds.top,bounds.width,bounds.height,ball.x,ball.y,ballRadius,arrowStart.x,arrowStart.y,arrowEnd.x,arrowEnd.y,width,height].every(Number.isFinite)||width<=0||height<=0||bounds.width<width||bounds.height<height)return null;
 const length=Math.hypot(arrowEnd.x-arrowStart.x,arrowEnd.y-arrowStart.y),dx=length>1e-5?(arrowEnd.x-arrowStart.x)/length:0,dy=length>1e-5?(arrowEnd.y-arrowStart.y)/length:-1,halfW=width/2,halfH=height/2,gap=Math.max(0,ballRadius)+10,candidates:ChargeRect[]=[];
 const add=(x:number,y:number)=>candidates.push({left:clamp(x-halfW,bounds.left,bounds.left+bounds.width-width),top:clamp(y-halfH,bounds.top,bounds.top+bounds.height-height),width,height});
 for(const angle of [0,Math.PI/6,-Math.PI/6,Math.PI/3,-Math.PI/3,Math.PI/2,-Math.PI/2,Math.PI*2/3,-Math.PI*2/3,Math.PI]){const ux=-dx*Math.cos(angle)+dy*Math.sin(angle),uy=-dx*Math.sin(angle)-dy*Math.cos(angle),distance=gap+Math.abs(ux)*halfW+Math.abs(uy)*halfH;for(const scale of [1,1.5,2])add(ball.x+ux*distance*scale,ball.y+uy*distance*scale);}
 // Corners and a sparse edge grid handle balls close to the screen or toolbar edges.
 for(let x=bounds.left+halfW;x<=bounds.left+bounds.width-halfW+.1;x+=Math.max(24,(bounds.width-width)/4))for(const y of [bounds.top+halfH,bounds.top+bounds.height-halfH])add(x,y);
 for(let y=bounds.top+halfH;y<=bounds.top+bounds.height-halfH+.1;y+=Math.max(24,(bounds.height-height)/4))for(const x of [bounds.left+halfW,bounds.left+bounds.width-halfW])add(x,y);
 let best:(ChargeRect&{placement:'opposite'|'edge'})|null=null,bestScore=Infinity;
 for(const rect of candidates){const nearestX=clamp(ball.x,rect.left,rect.left+width),nearestY=clamp(ball.y,rect.top,rect.top+height);if(Math.hypot(ball.x-nearestX,ball.y-nearestY)<gap||crosses(rect,arrowStart,arrowEnd,9))continue;const cx=rect.left+halfW-ball.x,cy=rect.top+halfH-ball.y,along=cx*dx+cy*dy,side=cx*-dy+cy*dx,opposite=along+Math.abs(dx)*halfW+Math.abs(dy)*halfH<=-Math.max(0,ballRadius),score=obstacles.reduce((sum,obstacle)=>sum+area(rect,obstacle),0)*1000+(opposite?0:2000)+Math.max(0,along)*10+Math.abs(side)*2+Math.hypot(cx,cy);if(score<bestScore){bestScore=score;best={...rect,placement:opposite?'opposite':'edge'};}}
 return best;
}

/** Use actual rendered dimensions and the visible viewport; controls are soft exclusions. */
export function positionChargeBubble(host:HTMLElement,bubble:HTMLElement,ball:ChargePoint,arrowStart:ChargePoint,arrowEnd:ChargePoint,ballRadius:number){
 const rect=host.getBoundingClientRect(),viewport=window.visualViewport,visibleLeft=viewport?.offsetLeft??0,visibleTop=viewport?.offsetTop??0,visibleRight=visibleLeft+(viewport?.width??innerWidth),visibleBottom=visibleTop+(viewport?.height??innerHeight),left=Math.max(0,visibleLeft-rect.left)+8,top=Math.max(0,visibleTop-rect.top)+8,right=Math.min(rect.width,visibleRight-rect.left)-8,bottom=Math.min(rect.height,visibleBottom-rect.top)-8;
 if(ball.x<left-8||ball.x>right+8||ball.y<top-8||ball.y>bottom+8){bubble.hidden=true;return;}
 const scope=host.closest('.play-stage,.portal-stage')??host.parentElement??host,obstacles:ChargeRect[]=[];
 for(const control of scope.querySelectorAll<HTMLElement>('.camera-tools,.stage-actions,.portal-aim,.cancel-shot,[data-range-cancel],.range-target-label:not([hidden])')){const box=control.getBoundingClientRect();if(box.width&&box.height&&box.right>rect.left&&box.left<rect.right&&box.bottom>rect.top&&box.top<rect.bottom)obstacles.push({left:box.left-rect.left-4,top:box.top-rect.top-4,width:box.width+8,height:box.height+8});}
 const placement=placeChargeBubble({bounds:{left,top,width:right-left,height:bottom-top},ball,ballRadius,arrowStart,arrowEnd,width:bubble.offsetWidth,height:bubble.offsetHeight,obstacles});
 bubble.hidden=!placement;if(placement){bubble.style.left=placement.left+'px';bubble.style.top=placement.top+'px';bubble.dataset.placement=placement.placement;}
}
