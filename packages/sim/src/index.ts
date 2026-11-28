import {LEGACY_PHYSICS_VERSION,LEGACY_CATALOG_VERSION,PHYSICS_VERSION,CATALOG_VERSION,replaySchema,type HoleSnapshot,type Replay,type SimOptions,type SimState,type Simulation} from '@infini-golf/shared';
import * as legacy from './legacy.ts';
import * as current from './engine-v2.ts';
export {TUNING,direction,deterministicSin,floorAt,partElevation,movingTransform} from './engine-v2.ts';
export type {ShotPreview} from './engine-v2.ts';
export type {Floor} from './terrain.ts';
const engines=new WeakMap<Simulation,typeof legacy|typeof current>();let initialization:Promise<void>|undefined;
export function initSim():Promise<void>{return initialization??=(async()=>{await legacy.initSim();await current.initSim();})();}
export function createSimulation(hole:HoleSnapshot,options:SimOptions={}):Simulation{
 const engine=hole.physicsVersion===LEGACY_PHYSICS_VERSION?legacy:hole.physicsVersion===PHYSICS_VERSION?current:undefined;if(!engine)throw Error('Unsupported physics version.');
 const sim=engine.createSimulation(hole,options);engines.set(sim,engine);return sim;
}
export function previewShot(sim:Simulation,x:number,y:number,range=4){return engines.get(sim)?.previewShot(sim,x,y,range)??{segments:[]};}
export function previewPhases(sim:Simulation,ticksAhead=120){return engines.get(sim)?.previewPhases(sim,ticksAhead)??{};}
export async function verifyReplay(hole:HoleSnapshot,input:Replay,options:SimOptions={}):Promise<{valid:boolean;completed:boolean;strokes:number;penalties:number;state:SimState;error?:string}>{
 await initSim();const sim=createSimulation(hole,options);const invalid=(error:string)=>({valid:false,completed:false,strokes:sim.state().strokes,penalties:sim.state().penalties,state:sim.state(),error});
 try{
  const parsed=replaySchema.safeParse(input);if(!parsed.success)return invalid('Malformed replay or incompatible physics/catalog version.');const replay=parsed.data;
  if(replay.physicsVersion!==hole.physicsVersion||replay.catalogVersion!==hole.catalogVersion)return invalid('Replay versions do not match this immutable hole.');
  if((replay.physicsVersion===LEGACY_PHYSICS_VERSION?LEGACY_CATALOG_VERSION:CATALOG_VERSION)!==replay.catalogVersion)return invalid('Physics and catalog versions must match.');
  if(replay.seed!==(options.seed??1))return invalid('Replay seed does not match the authorized attempt.');let previous=-1;
  for(const command of replay.commands){if(command.tick<previous||command.tick>replay.endTick)return invalid('Commands are not in legal tick order.');const state=sim.state();if(command.tick<state.tick||state.status==='holed'||state.status==='dnf')return invalid('Commands continue after the attempt ended.');sim.step(command.tick-state.tick);if(sim.state().tick!==command.tick)return invalid('Command follows the end of the attempt.');
   if(command.type==='shot'){if(!sim.shoot(command.x,command.y))return invalid('Shot is too weak, too strong, or taken before settling.');}
   else if(command.type==='mulligan'){if(command.x||command.y)return invalid('Mulligan cannot contain a shot vector.');if(!sim.mulligan?.())return invalid('Mulligan is unavailable in this attempt.');}
   else{if(command.x||command.y)return invalid('Reset cannot contain a shot vector.');sim.reset();}previous=command.tick;
  }
  sim.step(replay.endTick-sim.state().tick);const state=sim.state();if(state.tick!==replay.endTick)return invalid('Replay contains ticks after completion.');return {valid:true,completed:state.status==='holed',strokes:state.strokes,penalties:state.penalties,state};
 }finally{sim.dispose();}
}
