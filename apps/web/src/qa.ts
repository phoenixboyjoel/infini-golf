import golden from '../../../packages/sim/fixtures/golden.json';
import currentGolden from '../../../packages/sim/fixtures/golden-v2.json';
import {initSim,verifyReplay} from '@infini-golf/sim';
import {canonicalString,type HoleSnapshot,type Replay,type SimState} from '@infini-golf/shared';
const output=document.querySelector<HTMLPreElement>('#results')!;
type Fixture={id:string;hole:HoleSnapshot;replay:Replay;state:SimState;checkpoints?:SimState[]};
document.querySelector('#run')!.addEventListener('click',async()=>{output.textContent='Running…';delete document.body.dataset.complete;const results=[];try{await initSim();for(const fixture of [...golden,...currentGolden] as Fixture[]){
 const result=await verifyReplay(fixture.hole,fixture.replay),equal=canonicalString(fixture.state)===canonicalString(result.state),checkpoints=[];
 for(const expected of fixture.checkpoints??[]){const replay={...fixture.replay,endTick:expected.tick,commands:fixture.replay.commands.filter(c=>c.tick<=expected.tick)},actual=await verifyReplay(fixture.hole,replay),matches=canonicalString(expected)===canonicalString(actual.state);checkpoints.push({tick:expected.tick,passed:actual.valid&&matches,elevation:actual.state.elevation,grounded:actual.state.grounded,movingObjects:actual.state.movingObjects,...(!matches?{expected,actual:actual.state}:{})});}
 results.push({id:fixture.id,physicsVersion:fixture.hole.physicsVersion,passed:equal&&result.valid&&checkpoints.every(c=>c.passed),position:result.state.position,strokes:result.strokes,checkpoints,...(!equal?{expected:fixture.state,actual:result.state}:{})});
 }output.textContent=JSON.stringify({browser:navigator.userAgent,passed:results.every(r=>r.passed),traceCount:results.length,checkpointCount:results.reduce((n,r)=>n+r.checkpoints.length,0),results},null,2);}catch(e){output.textContent=JSON.stringify({passed:false,error:e instanceof Error?e.message:String(e),results},null,2);}finally{document.body.dataset.complete='true';}});
