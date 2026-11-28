import * as THREE from 'three';
import type {SimEvent,SimState} from '@infini-golf/shared';

export const BALL_FEEDBACK_CAPACITY=Object.freeze({rings:8,motes:24});
export type BallFeedbackPosition={x:number;y:number;z:number};
export type BallFeedbackFrame={ballScale:BallFeedbackPosition;sinkOffsetY:number};
export type BallFeedbackOptions={reducedMotion:boolean;position:BallFeedbackPosition;groundY?:number};
export type BallFeedbackColors={trailColor?:string;effectColor?:string};
export type BallFeedback={
  group:THREE.Group;
  setColors:(colors:BallFeedbackColors)=>void;
  observe:(state:SimState,seconds:number)=>void;
  update:(seconds:number,options:BallFeedbackOptions)=>BallFeedbackFrame;
  dispose:()=>void;
};
type Ring={mesh:THREE.Mesh<THREE.RingGeometry,THREE.MeshBasicMaterial>;born:number;life:number;start:number;grow:number};
type Mote={mesh:THREE.Mesh<THREE.IcosahedronGeometry,THREE.MeshBasicMaterial>;born:number;life:number;x:number;y:number;z:number;vx:number;vy:number;vz:number;size:number};
const cream='#fff2ca',mint='#b8ddbf',gold='#e8c77e';
const finite=(value:number|undefined,fallback=0)=>typeof value==='number'&&Number.isFinite(value)?value:fallback;
const clamp=(value:number)=>Math.max(0,Math.min(1,value));
const eventKey=(event:SimEvent|undefined)=>event?`${event.tick}:${event.type}:${event.objectId??''}`:'';

/** Presentation only. Initialize AFTER restoring a replay. Observe once per render,
 * then update with the unsunk ball center and a clock frozen during pause/hidden.
 * Effects use event-time snapshots, not collision guesses or cup proximity, so
 * this does not duplicate cup-skip feedback. No simulation values are modified.
 * Call dispose() before the scene's generic cleanup; all resources are owned here. */
export function createBallFeedback(initial:SimState):BallFeedback{
  const group=new THREE.Group();group.name='ball-feedback';
  const trailColor=new THREE.Color(cream),effectColor=new THREE.Color(gold);
  const ringGeometry=new THREE.RingGeometry(.91,1,40),moteGeometry=new THREE.IcosahedronGeometry(1,0);
  const makeMaterial=()=>new THREE.MeshBasicMaterial({color:cream,transparent:true,opacity:0,depthWrite:false});
  const rings:Ring[]=Array.from({length:BALL_FEEDBACK_CAPACITY.rings},()=>{
    const mesh=new THREE.Mesh(ringGeometry,makeMaterial());mesh.rotation.x=-Math.PI/2;mesh.visible=false;mesh.renderOrder=4;mesh.userData.courseRole='feedback-ring';group.add(mesh);
    return {mesh,born:-Infinity,life:1,start:0,grow:0};
  });
  const motes:Mote[]=Array.from({length:BALL_FEEDBACK_CAPACITY.motes},()=>{
    const mesh=new THREE.Mesh(moteGeometry,makeMaterial());mesh.visible=false;mesh.renderOrder=4;mesh.userData.courseRole='feedback-mote';group.add(mesh);
    return {mesh,born:-Infinity,life:1,x:0,y:0,z:0,vx:0,vy:0,vz:0,size:.035};
  });
  const settledRing=new THREE.Mesh(ringGeometry,makeMaterial());settledRing.rotation.x=-Math.PI/2;settledRing.visible=false;settledRing.material.color.set(gold);settledRing.material.opacity=.36;settledRing.scale.setScalar(.4);settledRing.userData.courseRole='feedback-ring';group.add(settledRing);
  let ringIndex=0,moteIndex=0,disposed=false,reduced=false,time=0,cursor=initial.events.length,lastEvent=eventKey(initial.events.at(-1)),lastTick=initial.tick,lastStrokes=initial.strokes;
  let status=initial.status,velocity={...initial.velocity},cupAt:number|null=initial.status==='holed'?-Infinity:null,impactAt=-Infinity,impactStrength=0;
  let previousPosition={...initial.position},previousElevation=initial.elevation;
  let lastTrail=-Infinity,lastTrailPosition:BallFeedbackPosition|null=null,lastUpdatedAt=0;
  const clock=(seconds:number)=>time=Math.max(time,finite(seconds,time),0);
  const clear=()=>{for(const item of [...rings,...motes]){item.born=-Infinity;item.mesh.visible=false;}settledRing.visible=false;impactAt=-Infinity;impactStrength=0;lastTrail=-Infinity;lastTrailPosition=null;};
  function setColors(colors:BallFeedbackColors){if(disposed)return;trailColor.set(colors.trailColor??cream);effectColor.set(colors.effectColor??gold);settledRing.material.color.copy(effectColor);}
  function ring(x:number,y:number,z:number,at:number,color:THREE.ColorRepresentation,start:number,grow:number,life=.5){
    if(reduced)return;const slot=rings[ringIndex++%rings.length];Object.assign(slot,{born:at,life,start,grow});slot.mesh.position.set(x,y+.055,z);slot.mesh.material.color.set(color);
  }
  function mote(x:number,y:number,z:number,at:number,vx:number,vy:number,vz:number,color:THREE.ColorRepresentation,life=.65,size=.035){
    if(reduced)return;const slot=motes[moteIndex++%motes.length];Object.assign(slot,{born:at,life,x,y,z,vx,vy,vz,size});slot.mesh.material.color.set(color);
  }
  function burst(state:SimState,at:number,count:number,celebrating=false){
    const x=finite(state.position.x),z=finite(state.position.y),y=finite(state.elevation),speed=Math.hypot(finite(state.velocity.x),finite(state.velocity.y));
    const dx=speed?finite(state.velocity.x)/speed:0,dz=speed?finite(state.velocity.y)/speed:1;
    for(let i=0;i<count;i++){
      const angle=i*2.3999632297,side=(i-(count-1)/2)*.14;
      mote(x,y+.12,z,at,celebrating?Math.cos(angle)*(.55+i%3*.18):-dx*.45-dz*side,celebrating?1.05+i%3*.2:.5+i%2*.1,celebrating?Math.sin(angle)*(.55+i%3*.18):-dz*.45+dx*side,celebrating?(i%2?cream:effectColor):trailColor,celebrating?.95:.5,celebrating?.044:.03);
    }
  }
  function observe(state:SimState,seconds:number){
    if(disposed)return;const at=clock(seconds);
    const rewound=state.tick<lastTick||state.strokes<lastStrokes||state.events.length<cursor||(cursor>0&&eventKey(state.events[cursor-1])!==lastEvent);
    if(rewound){clear();cupAt=state.status==='holed'?-Infinity:null;cursor=state.events.length;}
    // A delayed render never releases an unbounded backlog of visual bursts.
    for(let i=Math.max(cursor,state.events.length-16);i<state.events.length;i++){
      const event=state.events[i],x=finite(state.position.x),z=finite(state.position.y),y=finite(state.elevation);
      if(event.type==='reset'||event.type==='penalty'||event.type==='water'||event.type==='portal'){clear();cupAt=null;continue;}
      if(event.type==='shot'){
        // The first post-shot snapshot may already be several physics ticks on.
        // Its preceding observed resting position is the real launch location.
        const launch={...state,position:previousPosition,elevation:previousElevation};
        clear();cupAt=null;ring(finite(launch.position.x),finite(launch.elevation),finite(launch.position.y),at,trailColor,.19,.65,.48);burst(launch,at,5);
      }else if(event.type==='rail'||event.type==='bumper'||event.type==='land'||event.type==='windmill'){
        ring(x,y,z,at,event.type==='bumper'?gold:mint,.14,event.type==='land'?.57:.38,.42);
        impactAt=at;impactStrength=event.type==='land'?.18:event.type==='bumper'?.16:.11;
      }else if(event.type==='cup'&&state.status==='holed'){
        cupAt=at;impactAt=-Infinity;
        ring(x,y,z,at,effectColor,.29,.75,.85);ring(x,y,z,at+.13,cream,.24,.85,.95);ring(x,y,z,at+.28,effectColor,.28,.64,.8);burst(state,at,10,true);
      }
    }
    // A restored completed state settles quietly, without inventing a capture.
    if(state.status==='holed'&&cupAt===null)cupAt=-Infinity;
    if(state.status!=='holed')cupAt=null;
    status=state.status;velocity={x:finite(state.velocity.x),y:finite(state.velocity.y)};cursor=state.events.length;lastEvent=eventKey(state.events.at(-1));lastTick=state.tick;lastStrokes=state.strokes;
    previousPosition={...state.position};previousElevation=state.elevation;
  }
  function update(seconds:number,options:BallFeedbackOptions):BallFeedbackFrame{
    if(disposed)return {ballScale:{x:1,y:1,z:1},sinkOffsetY:0};
    const at=clock(seconds),advanced=at>lastUpdatedAt,position={x:finite(options.position.x),y:finite(options.position.y),z:finite(options.position.z)},ground=finite(options.groundY??position.y-.19);lastUpdatedAt=at;
    if(options.reducedMotion!==reduced){clear();reduced=options.reducedMotion;if(reduced&&cupAt!==null)cupAt=-Infinity;}
    if(advanced&&!reduced&&status==='rolling'&&Math.hypot(velocity.x,velocity.y)>.8&&at-lastTrail>=.055&&(!lastTrailPosition||Math.hypot(position.x-lastTrailPosition.x,position.z-lastTrailPosition.z)>.045)){
      mote(position.x,position.y-.065,position.z,at,-velocity.x*.018,.12,-velocity.y*.018,trailColor,.38,.025);lastTrail=at;lastTrailPosition=position;
    }
    for(const slot of rings){const age=at-slot.born,progress=age/slot.life;slot.mesh.visible=!reduced&&age>=0&&progress<1;if(!slot.mesh.visible)continue;slot.mesh.scale.setScalar(slot.start+slot.grow*(1-Math.pow(1-progress,2)));slot.mesh.material.opacity=.5*Math.pow(1-progress,2);}
    for(const slot of motes){const age=at-slot.born,progress=age/slot.life;slot.mesh.visible=!reduced&&age>=0&&progress<1;if(!slot.mesh.visible)continue;slot.mesh.position.set(slot.x+slot.vx*age,slot.y+slot.vy*age-1.3*age*age,slot.z+slot.vz*age);slot.mesh.scale.setScalar(slot.size*(1-progress*.5));slot.mesh.material.opacity=.68*Math.pow(1-progress,1.5);}
    settledRing.visible=status==='holed';settledRing.position.set(position.x,ground+.045,position.z);
    if(cupAt!==null){const t=reduced||cupAt===-Infinity?1:clamp((at-cupAt)/.35),ease=1-Math.pow(1-t,3),size=t===1?.3:1-.7*ease;return {ballScale:{x:size,y:size,z:size},sinkOffsetY:ease?-.16*ease:0};}
    const impactAge=at-impactAt,compression=!reduced&&impactAge>=0&&impactAge<.24?impactStrength*Math.sin(Math.PI*impactAge/.24)*(1-impactAge/.24):0;
    return {ballScale:{x:1+compression*.5,y:1-compression,z:1+compression*.5},sinkOffsetY:0};
  }
  function dispose(){if(disposed)return;disposed=true;group.removeFromParent();ringGeometry.dispose();moteGeometry.dispose();for(const child of group.children)(child as THREE.Mesh<THREE.BufferGeometry,THREE.Material>).material.dispose();group.clear();}
  return {group,setColors,observe,update,dispose};
}
