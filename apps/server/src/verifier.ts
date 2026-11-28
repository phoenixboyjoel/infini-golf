import {Worker} from 'node:worker_threads';
import type {HoleSnapshot,Replay,SimOptions,SimState} from '@infini-golf/shared';
export type VerifiedReplay={valid:boolean;completed:boolean;strokes:number;penalties:number;state:SimState;error?:string};
type Job={id:number;hole:HoleSnapshot;replay:Replay;options?:SimOptions;resolve:(v:VerifiedReplay)=>void;reject:(e:Error)=>void};
export class ReplayVerifier {
  private worker?:Worker;
  private queue:Job[]=[];
  private active?:Job;
  private timer?:ReturnType<typeof setTimeout>;
  private serial=0;
  private closed=false;
  verify(hole:HoleSnapshot,replay:Replay,options?:SimOptions):Promise<VerifiedReplay>{
    if(this.closed)return Promise.reject(Error('Replay verifier closed.'));
    if(this.queue.length>=8)return Promise.reject(Object.assign(Error('Replay queue is busy. Try again shortly.'),{statusCode:503}));
    return new Promise((resolve,reject)=>{this.queue.push({id:++this.serial,hole,replay,options,resolve,reject});this.next();});
  }
  private next(){
    if(this.active||this.closed||!this.queue.length)return;
    if(!this.worker){
      const worker=new Worker(new URL('./verification-worker.mjs',import.meta.url),{execArgv:[]});this.worker=worker;
      worker.on('message',(message)=>{
        if(this.worker!==worker||this.active?.id!==message.id)return;
        clearTimeout(this.timer);const job=this.active!;this.active=undefined;
        message.error?job.reject(Object.assign(Error(message.error),{statusCode:422})):job.resolve(message.result);this.next();
      });
      worker.on('error',(error)=>{if(this.worker!==worker)return;clearTimeout(this.timer);this.active?.reject(error);this.active=undefined;this.worker=undefined;this.next();});
    }
    this.active=this.queue.shift()!;this.worker.postMessage(this.activePayload());
    this.timer=setTimeout(()=>{
      this.active?.reject(Object.assign(Error('Replay verification timed out. Shorten the attempt and retry.'),{statusCode:422}));
      this.active=undefined;const old=this.worker;this.worker=undefined;void old?.terminate();this.next();
    },10000);
  }
  private activePayload(){const {id,hole,replay,options}=this.active!;return {id,hole,replay,options};}
  async close(){this.closed=true;clearTimeout(this.timer);this.active?.reject(Error('Verifier closing'));for(const j of this.queue)j.reject(Error('Verifier closing'));await this.worker?.terminate();}
}
