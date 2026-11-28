import * as THREE from 'three';
import type {SimState} from '@infini-golf/shared';

type Behavior='sleeping'|'chasing'|'swatting'|'returning';
type Weights={awake:number;run:number;swat:number};
type CatRig={root:THREE.Object3D;behavior:Behavior;from:Weights;to:Weights;since:number;phase:number};
type Rest={node:THREE.Object3D;position:THREE.Vector3;quaternion:THREE.Quaternion;scale:THREE.Vector3};
type Kind='sway'|'flag'|'fan'|'mill'|'drop'|'foam'|'splash'|'ripple'|'body'|'head'|'eyes'|'ear'|'tail'|'paw';
type Entry=Rest&{kind:Kind;cat?:CatRig};
const TAU=Math.PI*2;
const fraction=(n:number)=>(n%1+1)%1;
const still=():Weights=>({awake:0,run:0,swat:0});
const target=(behavior:Behavior):Weights=>({awake:behavior==='sleeping'?0:1,run:behavior==='chasing'||behavior==='returning'?1:0,swat:behavior==='swatting'?1:0});
const behaviorOf=(cat:CatRig,movingObjects?:SimState['movingObjects']):Behavior=>movingObjects?.[cat.root.userData.partId]?.behavior??cat.root.userData.behavior??'sleeping';
const ease=(n:number)=>{const t=Math.max(0,Math.min(1,n));return t*t*(3-2*t);};
const weights=(cat:CatRig,time:number):Weights=>{const t=ease((time-cat.since)/.28);return{awake:THREE.MathUtils.lerp(cat.from.awake,cat.to.awake,t),run:THREE.MathUtils.lerp(cat.from.run,cat.to.run,t),swat:THREE.MathUtils.lerp(cat.from.swat,cat.to.swat,t)};};
const restore=({node,position,quaternion,scale}:Rest)=>{node.position.copy(position);node.quaternion.copy(quaternion);node.scale.copy(scale);};
export type ScenerySway={amplitude:number;speed:number;phase:number};
export function sampleScenerySway(seconds:number,sway:ScenerySway,reduced=false){const beat=seconds*sway.speed+sway.phase;return reduced?{x:0,z:0}:{x:Math.sin(beat*.73+.8)*sway.amplitude*.42,z:Math.sin(beat)*sway.amplitude};}
export type SceneryAnimator={readonly animatedCount:number;update:(seconds:number,reducedMotion:boolean,movingObjects?:SimState['movingObjects'])=>void;reset:()=>void;dispose:()=>void};

/** Cached visual handles only. The caller owns time, pause, simulation roots and GPU disposal. */
export function createSceneryAnimator(root:THREE.Object3D):SceneryAnimator{
 const entries:Entry[]=[],cats:CatRig[]=[],byRoot=new Map<THREE.Object3D,CatRig>();let previous:number|undefined,disposed=false;
 root.traverse(node=>{
  if(node.userData.cat){const cat:CatRig={root:node,behavior:'sleeping',from:still(),to:still(),since:0,phase:fraction(node.position.x*.137+node.position.z*.193)*TAU};cats.push(cat);byRoot.set(node,cat);}
  const data=node.userData;let kind:Kind|undefined;
  if(data.scenerySway)kind='sway';else if(data.flag)kind='flag';else if(data.fan)kind='fan';else if(data.windmill)kind='mill';else if(data.waterfallDrop)kind='drop';else if(data.waterfallFoam)kind='foam';else if(data.waterfallSplash)kind='splash';else if(data.waterfallRipple)kind='ripple';else if(data.catBody)kind='body';else if(data.catHead)kind='head';else if(data.catEyes)kind='eyes';else if(data.catEar!==undefined)kind='ear';else if(data.catTail)kind='tail';else if(data.catPaw!==undefined)kind='paw';
  if(!kind)return;let parent:THREE.Object3D|null=node,cat:CatRig|undefined;while(parent&&!cat){cat=byRoot.get(parent);parent=parent.parent;}
  entries.push({node,kind,cat,position:node.position.clone(),quaternion:node.quaternion.clone(),scale:node.scale.clone()});
 });
 const reset=()=>{for(const entry of entries)restore(entry);for(const cat of cats){cat.behavior='sleeping';cat.from=still();cat.to=still();cat.since=0;}previous=undefined;};
 return{
  get animatedCount(){return entries.length;},
  update(seconds,reducedMotion,movingObjects){
   if(disposed)return;const time=Number.isFinite(seconds)?Math.max(0,seconds):0;
   if(reducedMotion){
    reset();
    // Keep the cat's real alert state legible without rhythmic motion. These
    // static poses also provide a gentle starting point when motion is enabled.
    for(const cat of cats){cat.behavior=behaviorOf(cat,movingObjects);cat.to=target(cat.behavior);cat.from={...cat.to,run:0};cat.since=time;}
    for(const entry of entries){if(!entry.cat)continue;const {node,kind,cat}=entry,pose=cat.from;if(!pose.awake)continue;
     if(kind==='eyes')node.scale.y*=4.8;
     else if(kind==='head'){node.position.y+=.045;node.position.x+=pose.swat*.045;node.rotateZ(-.08+pose.swat*.13);}
     else if(kind==='ear')node.rotateX(node.userData.catEar*.14);
     else if(kind==='tail')node.rotateZ(.22+pose.swat*.12);
     else if(kind==='paw'&&!node.userData.catRearPaw&&pose.swat){node.position.x+=.17;node.position.y+=.11;node.rotateZ(-.25);}
    }
    previous=time;return;
   }
   // A restarted scene/clock must not inherit a transition from its former round.
   if(previous!==undefined&&time<previous)reset();previous=time;
   const poses=new Map<CatRig,Weights>();
   for(const cat of cats){const behavior=behaviorOf(cat,movingObjects);if(behavior!==cat.behavior){cat.from=weights(cat,time);cat.to=target(behavior);cat.since=time;cat.behavior=behavior;}poses.set(cat,weights(cat,time));}
   for(const entry of entries){
    restore(entry);const {node,kind,cat}=entry,data=node.userData,pose=cat?poses.get(cat)!:still(),phase=cat?.phase??0;
    switch(kind){
     case 'sway':{const sway=sampleScenerySway(time,data.scenerySway);node.rotateZ(sway.z);node.rotateX(sway.x);break;}
     case 'flag':node.rotateY(Math.sin(time*2.2)*.19);node.rotateZ(Math.sin(time*3.1+.7)*.035);break;
     case 'fan':node.rotateX(time*6);break;
     case 'mill':node.rotateZ(time*.48);break;
     case 'drop':{const {height,offset}=data.waterfallDrop,speed=data.waterfallSpeed??1;node.position.y=.12+fraction(offset-time*speed/height)*height;node.scale.y=entry.scale.y*(.8+.45*Math.sin((offset+time*.35)*TAU)**2);break;}
     case 'foam':{const {start,length,offset}=data.waterfallFoam,speed=data.waterfallSpeed??1;node.position.x=start+fraction(offset+time*speed/length)*length;node.position.z+=Math.sin(time*2+offset*TAU)*.035;node.scale.x=entry.scale.x*(.85+.3*Math.sin(time*3+offset*TAU)**2);break;}
     case 'splash':{const {offset,spread}=data.waterfallSplash,t=fraction(time*(data.waterfallSpeed??1)+offset),arc=Math.sin(t*Math.PI);node.position.x+=t*.1;node.position.y+=arc*.22;node.position.z+=spread*t*.07;node.scale.multiplyScalar(.35+.65*arc);break;}
     case 'ripple':{const t=fraction(time*(data.waterfallSpeed??1)+data.waterfallRipple.offset),size=.15+1.3*Math.sin(t*Math.PI);node.scale.set(entry.scale.x*size,entry.scale.y*size,entry.scale.z*size);break;}
     case 'body':{const breath=Math.sin(time*2+phase)*(1-pose.awake),bounce=Math.sin(time*13+phase)**2;node.scale.y*=1+breath*.055+pose.run*(bounce*.09-.025);node.scale.z*=1-breath*.016;node.position.y+=breath*.009+pose.run*bounce*.065+pose.swat*.02;node.rotateZ(Math.sin(time*13+phase)*pose.run*.045);break;}
     case 'head':node.position.y+=pose.awake*.045+pose.run*Math.sin(time*13+phase+.5)*.023;node.position.x+=pose.swat*.045;node.rotateZ(Math.sin(time*1.7+phase)*.035*(1-pose.awake)-pose.awake*.08+pose.swat*.13);node.rotateY(Math.sin(time*1.2+phase)*.07*(1-pose.run));break;
     case 'eyes':{const blink=1-Math.max(0,1-Math.abs(fraction(time/4.7+phase/TAU)-.92)/.025)*.92;node.scale.y*=1+pose.awake*(3.8*blink);break;}
     case 'ear':{const side=data.catEar;node.rotateX(side*(pose.awake*.14+Math.sin(time*1.6+phase+side)*.06));node.rotateZ(pose.run*.09+pose.swat*.07);break;}
     case 'tail':node.rotateY(Math.sin(time*1.5+phase)*.1*(1-pose.awake)+Math.sin(time*4.2+phase)*.34*pose.awake);node.rotateZ(pose.awake*.22+pose.swat*.12);break;
     case 'paw':{const side=data.catPaw,rear=!!data.catRearPaw,gait=Math.sin(time*13+phase+((side<0)!==rear?0:Math.PI));node.position.x+=pose.run*gait*.08;node.position.y+=pose.run*Math.max(0,-gait)*.065;if(!rear){const swat=Math.sin(time*15+phase+(side>0?Math.PI:0))*.5+.5;node.position.x+=pose.swat*(.09+.17*swat);node.position.y+=pose.swat*(.055+.12*Math.sin(swat*Math.PI));node.rotateZ(-pose.swat*swat*.55);}break;}
    }
   }
  },
  reset,
  dispose(){if(disposed)return;reset();entries.length=0;cats.length=0;byRoot.clear();disposed=true;},
 };
}
