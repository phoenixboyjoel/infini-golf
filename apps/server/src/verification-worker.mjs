import {parentPort} from 'node:worker_threads';
import {initSim,verifyReplay} from '@infini-golf/sim';
await initSim();
parentPort.on('message',async({id,hole,replay,options})=>{
  try {parentPort.postMessage({id,result:await verifyReplay(hole,replay,options)});}
  catch(error){parentPort.postMessage({id,error:String(error?.message||error)});}
});
