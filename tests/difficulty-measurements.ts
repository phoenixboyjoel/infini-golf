import {createSimulation} from '@infini-golf/sim';
import {quantizeShot,type HoleSnapshot,type Replay,type Simulation} from '@infini-golf/shared';

const rest=(sim:Simulation)=>{for(let tick=0;tick<2600&&sim.state().status==='rolling';tick++)sim.step();return sim.state();};
function beforeShot(hole:HoleSnapshot,replay:Replay,index:number){
 const sim=createSimulation(hole);for(const command of replay.commands.slice(0,index)){sim.step(command.tick-sim.state().tick);if(!sim.shoot(command.x,command.y))throw Error(`Invalid proof prefix: ${hole.id}`);}
 sim.step(replay.commands[index].tick-sim.state().tick);return sim;
}
/** Independent local shot errors; later shots always begin from the exact authored prefix. */
export function measureShotRecovery(hole:HoleSnapshot,replay:Replay,index:number,target:{x:number;y:number}){
 const command=replay.commands[index],angle=Math.atan2(command.y,command.x),power=Math.hypot(command.x,command.y);
 let nearby=0,clears=0,penalties=0,ready=0;
 for(const angleError of [-2,-1,0,1,2])for(const powerError of [-40,-20,0,20,40]){
  const sim=beforeShot(hole,replay,index),q=quantizeShot(Math.cos(angle+angleError*Math.PI/180)*(power+powerError),Math.sin(angle+angleError*Math.PI/180)*(power+powerError));
  if(!sim.shoot(q.x,q.y))throw Error(`Illegal sample: ${hole.id}`);const state=rest(sim);
  if(state.penalties)penalties++;
  else{if(Math.hypot(state.position.x-target.x,state.position.y-target.y)<=1.25)nearby++;if(state.status==='holed')clears++;if(state.status==='ready')ready++;}
  sim.dispose();
 }
 return {samples:25,nearby,clears,penalties,ready};
}
export function nominalStop(hole:HoleSnapshot,replay:Replay,index:number){const sim=beforeShot(hole,replay,index),command=replay.commands[index];sim.shoot(command.x,command.y);const position=rest(sim).position;sim.dispose();return position;}
/** Actual launches every 50 ms for six seconds; gate passage means crossing to its far side. */
export function measureCrookedMillTiming(hole:HoleSnapshot,replay:Replay){
 let passed=0,clears=0,longest=0,run=0;
 for(let delay=0;delay<720;delay+=6){const sim=beforeShot(hole,replay,1);sim.step(delay);const command=replay.commands[1];sim.shoot(command.x,command.y);let crossed=false;
  for(let tick=0;tick<2600&&sim.state().status==='rolling';tick++){const state=sim.step();if(state.position.x>7.3)crossed=true;}
  if(crossed)passed++;if(sim.state().status==='holed'&&!sim.state().penalties)clears++;run=crossed?run+1:0;longest=Math.max(longest,run);sim.dispose();
 }
 return {samples:120,passed,clears,longestContiguousWindowMs:longest*50};
}
