import {afterEach,expect,it,vi} from 'vitest';
import * as THREE from 'three';
import {makeRangeRenderer,type RangeRenderState} from '../apps/web/src/range-scene-renderer';
import {makeRangeWorld,disposeRangeWorld} from '../apps/web/src/range-scene-world';
import {resolveShot,sampleFlight} from '../apps/web/src/range-model';
import {rangeBallPosition} from '../apps/web/src/range-camera';

type Paint={color:string;points:number[][];alpha:number};
function surface(){
 const paints:Paint[]=[],path:number[][]=[],stack:number[]=[];
 const context={fillStyle:'',strokeStyle:'',globalAlpha:1,lineWidth:1,shadowColor:'',shadowBlur:0,setTransform:vi.fn(),clearRect:vi.fn(),fillRect:vi.fn(),createLinearGradient:()=>({addColorStop:vi.fn()}),save:()=>stack.push(context.globalAlpha),restore:()=>{context.globalAlpha=stack.pop()??1;},clip:vi.fn(),beginPath:()=>{path.length=0;},closePath:()=>{},moveTo:(x:number,y:number)=>path.push([x,y]),lineTo:(x:number,y:number)=>path.push([x,y]),arc:(x:number,y:number,r:number)=>path.push([x,y,r]),ellipse:(x:number,y:number,rx:number,ry:number,angle:number)=>path.push([x,y,rx,ry,angle]),fill:()=>paints.push({color:String(context.fillStyle),points:structuredClone(path),alpha:context.globalAlpha}),stroke:vi.fn()};
 const canvas={width:0,height:0,remove:vi.fn(),getContext:()=>context};vi.stubGlobal('document',{createElement:()=>canvas});vi.stubGlobal('devicePixelRatio',1);
 const renderer=makeRangeRenderer(true),world=makeRangeWorld(),camera=new THREE.OrthographicCamera(-50,50,40,-40,.1,300);camera.position.set(20,70,20);camera.lookAt(0,0,-22);camera.updateMatrixWorld();renderer.size(800,600,false);world.ball.position.copy(rangeBallPosition(null));
 const state:RangeRenderState={command:{angle:0,power:55},aiming:false,flight:null,frame:null,scores:[],scenerySeconds:0};
 const draw=()=>{paints.length=0;renderer.render(world,camera,state);return structuredClone(paints);};
 const dispose=()=>{renderer.dispose();disposeRangeWorld(world.scene);};return{renderer,world,camera,state,draw,dispose};
}
afterEach(()=>vi.unstubAllGlobals());

it('Canvas follows the scene ball pose and does not resurrect a ball in a restored completed basket',()=>{
 const {world,camera,state,draw,dispose}=surface();state.scores=[resolveShot({angle:10,power:65})];
 const tee=draw().find(p=>p.color==='#fffef7')!;expect(tee).toBeDefined();
 world.ball.position.set(2,1,-5);const moved=draw().find(p=>p.color==='#fffef7')!,expected=world.ball.position.clone().project(camera);expect(moved.points[0][0]).toBeCloseTo((expected.x+1)*400,8);expect(moved.points[0][1]).toBeCloseTo((1-expected.y)*300,8);expect(moved.points).not.toEqual(tee.points);
 world.ball.visible=false;const complete=draw();expect(complete.some(p=>p.color==='#fffef7')).toBe(false);expect(complete.some(p=>p.color==='#365d43')).toBe(false);expect(complete.some(p=>p.color==='#73b76a')).toBe(true);dispose();
});

it('Canvas suppresses the moving trail for reduced motion while preserving the same ball position',()=>{
 const {world,state,draw,dispose}=surface();state.flight=resolveShot({angle:0,power:55});state.frame=sampleFlight(state.flight,state.flight.carryDuration*.4);world.ball.position.copy(rangeBallPosition(state.frame));
 const normal=draw(),ball=normal.find(p=>p.color==='#fffef7');expect(normal.some(p=>p.color==='#fff3c6')).toBe(true);expect(ball).toBeDefined();
 state.reducedMotion=true;const reduced=draw();expect(reduced.some(p=>p.color==='#fff3c6')).toBe(false);expect(reduced.find(p=>p.color==='#fffef7')).toEqual(ball);dispose();
});

it('Canvas foliage follows the explicit scenery clock, freezes with it, and returns to a still reduced-motion pose',()=>{
 const {state,draw,dispose}=surface(),foliage=(paint:Paint[])=>paint.filter(p=>['#507d5c','#83a875','#ed8c74'].includes(p.color));
 const first=foliage(draw());expect(first.length).toBeGreaterThan(10);state.scenerySeconds=.6;const later=foliage(draw());expect(later).not.toEqual(first);expect(foliage(draw())).toEqual(later);
 state.reducedMotion=true;const still=foliage(draw());state.scenerySeconds=600;expect(foliage(draw())).toEqual(still);expect(still).not.toEqual(later);dispose();
});

it('paints cottages and trees in one depth order when viewing the range from either end',()=>{
 const {camera,draw,dispose}=surface();
 try{for(const [z,cottageBehind] of [[-100,true],[80,false]] as const){camera.position.set(0,70,z);camera.lookAt(0,0,-22);camera.updateMatrixWorld();const paints=draw(),cottage=paints.findIndex(p=>p.color==='#ca7868'),firstTree=paints.findIndex(p=>p.color==='#507d5c'),lastTree=paints.findLastIndex(p=>p.color==='#507d5c');expect(cottage).toBeGreaterThanOrEqual(0);expect(firstTree).toBeGreaterThanOrEqual(0);if(cottageBehind)expect(cottage).toBeLessThan(firstTree);else expect(cottage).toBeGreaterThan(lastTree);}}finally{dispose();}
});
