export type ServiceWorkerUpdates={check:()=>Promise<void>;activate:(worker:ServiceWorker)=>Promise<void>;dispose:()=>void};
type Options={now?:()=>number;minimumCheckIntervalMs?:number;activationTimeoutMs?:number};

/** Event-driven update discovery. Installation never reloads or interrupts a game. */
export function createServiceWorkerUpdates(container:ServiceWorkerContainer,onWaiting:(worker:ServiceWorker|null)=>void,options:Options={}):ServiceWorkerUpdates{
 const now=options.now??Date.now,interval=options.minimumCheckIntervalMs??60_000,activationTimeout=options.activationTimeoutMs??15_000;
 let disposed=false,registration:ServiceWorkerRegistration|undefined,registering:Promise<ServiceWorkerRegistration>|undefined,checking:Promise<void>|undefined,lastCheck=-Infinity,shown:ServiceWorker|null=null;
 let activating:Promise<void>|undefined,cancelActivation:(()=>void)|undefined;
 const workers=new Map<ServiceWorker,()=>void>();
 const show=(worker:ServiceWorker|null)=>{if(!disposed&&shown!==worker){shown=worker;onWaiting(worker);}};
 const announce=()=>show(container.controller&&registration?.waiting?.state==='installed'?registration.waiting:null);
 const watch=(worker:ServiceWorker|null)=>{
  if(!worker||workers.has(worker))return;
  const changed=()=>{
   if(disposed)return;
   if(worker.state==='installed'&&container.controller)show(worker);
   else if(worker.state==='activated'||worker.state==='redundant'){
    worker.removeEventListener('statechange',changed);workers.delete(worker);announce();
   }
  };
  workers.set(worker,changed);worker.addEventListener('statechange',changed);changed();
 };
 const updateFound=()=>watch(registration?.installing??null);
 const controllerChanged=()=>announce();
 container.addEventListener('controllerchange',controllerChanged);
 const ensureRegistration=():Promise<ServiceWorkerRegistration>=>{
  if(registration)return Promise.resolve(registration);
  if(registering)return registering;
  lastCheck=now();
  registering=container.register('/sw.js',{updateViaCache:'none'}).then(value=>{
   if(!disposed){registration=value;value.addEventListener('updatefound',updateFound);watch(value.installing);watch(value.waiting);announce();}
   return value;
  }).finally(()=>{registering=undefined;});
  return registering;
 };
 void ensureRegistration().catch(()=>{});
 return {
  check(){
   if(disposed)return Promise.resolve();
   if(checking)return checking;
   if(!registration&&!registering&&now()-lastCheck<interval)return Promise.resolve();
   checking=(async()=>{
    const value=await ensureRegistration();if(disposed)return;
    watch(value.installing);watch(value.waiting);announce();
    if(now()-lastCheck<interval)return;
    lastCheck=now();await value.update();if(disposed)return;watch(value.installing);watch(value.waiting);announce();
   })().catch(()=>{}).finally(()=>{checking=undefined;});
   return checking;
  },
  activate(worker){
   if(disposed)return Promise.reject(Error('Update checking has closed. Reopen the page to try again.'));
   if(container.controller===worker&&worker.state==='activated')return Promise.resolve();
   if(activating)return activating;
   if(worker.state==='redundant')return Promise.reject(Error('That update was replaced. Check for updates and try again.'));
   activating=new Promise<void>((resolve,reject)=>{
    let timeout:ReturnType<typeof setTimeout>|undefined,settled=false;
    const finish=(error?:Error)=>{if(settled)return;settled=true;clearTimeout(timeout);container.removeEventListener('controllerchange',changed);cancelActivation=undefined;error?reject(error):resolve();};
    const changed=()=>finish();
    cancelActivation=()=>finish(Error('Update checking has closed.'));
    container.addEventListener('controllerchange',changed);
    timeout=setTimeout(()=>finish(Error('The update did not finish. Please try again.')),activationTimeout);
    try{worker.postMessage('ACTIVATE_UPDATE');}catch{finish(Error('The update could not start. Please try again.'));}
   }).finally(()=>{activating=undefined;});
   return activating;
  },
  dispose(){
   disposed=true;registration?.removeEventListener('updatefound',updateFound);container.removeEventListener('controllerchange',controllerChanged);
   for(const [worker,listener] of workers)worker.removeEventListener('statechange',listener);workers.clear();cancelActivation?.();
  }
 };
}
