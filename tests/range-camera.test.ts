import {describe,it,expect} from 'vitest';
import * as THREE from 'three';
import {rangeCameraPose,easeRangePose,rangeBallPosition,rangeBallSpin,RANGE_BALL_RADIUS} from '../apps/web/src/range-camera';
import {RANGE_TARGETS,resolveShot,sampleFlight} from '../apps/web/src/range-model';
import {rangeMetersToWorld} from '../apps/web/src/range-space';

function cameraFor(width:number,height:number){return new THREE.PerspectiveCamera(width<560?64:58,width/height,.08,200);}
function applyPose(camera:THREE.PerspectiveCamera,pose:ReturnType<typeof rangeCameraPose>){camera.position.copy(pose.position);camera.lookAt(pose.target);camera.updateMatrixWorld();}
describe('driving range perspective camera',()=>{
 it.each([[326,400],[680,400],[1256,580]])('leaves a full pull below the tee and frames all five targets at %ix%i',(width,height)=>{
  const camera=cameraFor(width,height);applyPose(camera,rangeCameraPose(0,1,new THREE.Vector3()));const ball=new THREE.Vector3(0,.42,0).project(camera),ballY=(1-ball.y)*height/2;
  expect(ballY).toBeGreaterThan(height*.5);expect(height-ballY).toBeGreaterThan(112);
  for(const target of RANGE_TARGETS){const p=new THREE.Vector3(rangeMetersToWorld(target.x),1,-rangeMetersToWorld(target.y)).project(camera);expect(Math.abs(p.x),target.name).toBeLessThan(.95);expect(Math.abs(p.y),target.name).toBeLessThan(.85);expect(p.z).toBeLessThan(1);}
 });
 it.each([0,45,90,135,180,225,270,315])('keeps legal flights visible while following from %i°',yaw=>{
  for(const [width,height] of [[326,400],[1256,580]])for(const angle of [-50,0,50])for(const power of [20,55,100]){
   const camera=cameraFor(width,height),shot=resolveShot({angle,power}),pose=rangeCameraPose(yaw,1,new THREE.Vector3());
   for(let time=0;time<=shot.duration;time+=1.8/60){const frame=sampleFlight(shot,time);easeRangePose(pose,rangeCameraPose(yaw,1,new THREE.Vector3(),shot,frame),1/60);applyPose(camera,pose);const p=rangeBallPosition(frame).project(camera),label=`${width}px ${angle}° ${power}% ${frame.phase} t${time.toFixed(2)} (${p.x.toFixed(2)},${p.y.toFixed(2)})`;expect(Math.abs(p.x),label).toBeLessThan(.96);expect(Math.abs(p.y),label).toBeLessThan(.94);expect(p.z,label).toBeGreaterThan(-1);expect(p.z,label).toBeLessThan(1);}
  }
 });
 it('returns exactly to the tee without mutating shot or physics data',()=>{
  const pan=new THREE.Vector3(),shot=resolveShot({angle:-4,power:88}),before=JSON.stringify(shot),frame=sampleFlight(shot,shot.duration),tee=rangeCameraPose(0,1,pan),returned=rangeCameraPose(0,1,pan,shot,frame,0);
  expect(returned.position.equals(tee.position)).toBe(true);expect(returned.target.equals(tee.target)).toBe(true);expect(JSON.stringify(shot)).toBe(before);
 });
 it('grounds and rotates the rolling ball by actual horizontal distance',()=>{
  const shot=resolveShot({angle:32,power:80}),early=sampleFlight(shot,shot.rollStartTime+.2),late=sampleFlight(shot,shot.rollStartTime+shot.rollDuration*.8);
  expect(early.phase).toBe('roll');expect(late.phase).toBe('roll');expect(rangeBallPosition(early).y).toBeCloseTo(.315);expect(rangeBallPosition(late).y).toBeCloseTo(.315);
  expect(rangeBallSpin(late)-rangeBallSpin(early)).toBeCloseTo(rangeMetersToWorld(late.distance-early.distance)/RANGE_BALL_RADIUS);expect(rangeBallSpin(early)).toBe(rangeBallSpin(sampleFlight(shot,shot.rollStartTime+.2)));
 });
});
