import * as THREE from 'three';
import type {RangeFlight,RangeShot} from './range-model';
import {rangeMetersToWorld} from './range-space';

export type RangeCameraPose={position:THREE.Vector3;target:THREE.Vector3};
export const easeRangeCamera=(value:number)=>{const t=Math.max(0,Math.min(1,value));return t*t*(3-2*t);};
export const RANGE_BALL_RADIUS=.22;
export const RANGE_GROUND_Y=.095;
export function rangeBallPosition(frame?:RangeFlight|null){return new THREE.Vector3(frame?rangeMetersToWorld(frame.x):0,frame ? RANGE_GROUND_Y+RANGE_BALL_RADIUS+rangeMetersToWorld(frame.z)+.105*Math.max(0,1-frame.distance/2) : .42,frame?-rangeMetersToWorld(frame.y):0);}
export const rangeBallSpin=(frame?:RangeFlight|null)=>rangeMetersToWorld(frame?.distance??0)/RANGE_BALL_RADIUS;

/** Presentation only: meter coordinates become miniature-world coordinates. */
export function rangeCameraPose(yawDegrees:number,zoom:number,pan:THREE.Vector3,shot?:RangeShot|null,frame?:RangeFlight|null,weight=1):RangeCameraPose{
 const yaw=yawDegrees*Math.PI/180,distance=1/Math.max(.65,Math.min(2.6,zoom));
 const position=new THREE.Vector3(Math.sin(yaw)*7*distance,6*distance,Math.cos(yaw)*7*distance).add(pan);
 const target=new THREE.Vector3(-Math.sin(yaw)*5.5,0,-Math.cos(yaw)*5.5).add(pan);
 if(!shot||!frame)return {position,target};
 const follow=easeRangeCamera((frame.distance/Math.max(1,shot.carry)-.008)/.11)*Math.max(0,Math.min(1,weight));
 const ball=rangeBallPosition(frame),direction=new THREE.Vector3(Math.sin(shot.command.angle*Math.PI/180),0,-Math.cos(shot.command.angle*Math.PI/180));
 const followPosition=new THREE.Vector3(ball.x+Math.sin(yaw)*8*distance,6*distance+rangeMetersToWorld(frame.z)*.98,ball.z+Math.cos(yaw)*8*distance);
 const followTarget=ball.clone().addScaledVector(direction,2.8);followTarget.y=.25+rangeMetersToWorld(frame.z)*.95;
 position.lerp(followPosition,follow);target.lerp(followTarget,follow);
 return {position,target};
}

/** Continuous damping is independent of frame rate and never overshoots a pose. */
export function easeRangePose(current:RangeCameraPose,target:RangeCameraPose,seconds:number){
 const fraction=1-Math.exp(-Math.max(0,Math.min(.1,seconds))*8);
 current.position.lerp(target.position,fraction);current.target.lerp(target.target,fraction);
 return current.position.distanceToSquared(target.position)+current.target.distanceToSquared(target.target)>1e-6;
}
