/** Re-record only for an intentional physics-version change. Browser parity consumes the committed file. */
import {writeFileSync} from 'node:fs';
import {createSimulation,initSim} from '../src/index.ts';
import {getHole} from '@infini-golf/content';
await initSim();
const cases=[
 {id:'straight-cup',holeId:'hello-cup',shot:[0,-420],ticks:900,required:'cup'},
 {id:'rail-ricochet',holeId:'hello-cup',shot:[-600,-700],ticks:1200,required:'rail'},
 {id:'water-reset',holeId:'waterline',shot:[100,-400],ticks:600,required:'water'},
 {id:'portal-transfer',holeId:'shortcut-department',shot:[0,-400],ticks:600,required:'portal'},
 {id:'moving-spinner',holeId:'spin-class',shot:[0,-500],ticks:1200,required:'rail'},
 {id:'switch-gate',holeId:'switch-sides',shot:[0,-420],ticks:900,required:'switch'},
 {id:'ramp-ascent',holeId:'uphill-garden',shot:[0,-670],ticks:900,required:'ramp'},
 {id:'terrace-flight',holeId:'skybridge',shot:[825,0],ticks:1200,required:'fall'},
 {id:'windmill-gate',holeId:'windmill-way',shot:[500,0],ticks:900,required:'windmill'},
 {id:'vertical-loop',holeId:'loop-the-loop',shot:[783,0],ticks:1200,required:'loop'},
 {id:'cat-swat',holeId:'catnap-meadows',shot:[200,0],ticks:900,required:'cat'},
];
const golden=cases.map((test,index)=>{const hole=structuredClone(getHole(test.holeId)!);if(test.id==='cat-swat')Object.assign(hole.objects.find(p=>p.partId==='tee')!,{x:14.5,y:7});const sim=createSimulation(hole);sim.shoot(test.shot[0],test.shot[1]);const checkpoints=[];if(index>=6)for(const tick of [5,30,60,90,120,180,240]){sim.step(Math.max(0,tick-sim.state().tick));checkpoints.push(sim.state());if(sim.state().status==='holed')break;}sim.step(Math.max(0,test.ticks-sim.state().tick));const state=sim.state();if(!state.events.some(e=>e.type===test.required))throw Error(`Golden scenario ${test.id} failed to exercise ${test.required}`);const result={id:test.id,hole,replay:sim.replay(),state,...(checkpoints.length?{checkpoints}:{})};sim.dispose();return result;});
writeFileSync(new URL('../fixtures/golden-v2.json',import.meta.url),JSON.stringify(golden,null,2)+'\n');
console.log('Recorded eleven ig2 Node traces; the six legacy golden.json traces remain frozen. This command does not prove browser parity.');
