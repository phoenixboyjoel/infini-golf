import {afterEach,describe,expect,it,vi} from 'vitest';
import {createServiceWorkerUpdates} from '../apps/web/src/sw-registration';

class Worker extends EventTarget{
 state:ServiceWorkerState='installing';postMessage=vi.fn();
 become(state:ServiceWorkerState){this.state=state;this.dispatchEvent(new Event('statechange'));}
}
class Registration extends EventTarget{
 installing:Worker|null=null;waiting:Worker|null=null;update=vi.fn(async()=>this);
}
class Container extends EventTarget{
 controller:Worker|null=new Worker();registration=new Registration();register=vi.fn(async()=>this.registration);
}
const asWorker=(worker:Worker)=>worker as unknown as ServiceWorker;
const setup=(container=new Container(),options={})=>{const waiting=vi.fn(),updates=createServiceWorkerUpdates(container as unknown as ServiceWorkerContainer,waiting,options);return {container,waiting,updates};};
afterEach(()=>vi.useRealTimers());

describe('safe service worker update discovery',()=>{
 it('finds an already waiting update without activating it and bypasses cached update scripts',async()=>{
  const container=new Container(),worker=new Worker();worker.state='installed';container.registration.waiting=worker;
  const {updates,waiting}=setup(container);await updates.check();
  expect(container.register).toHaveBeenCalledWith('/sw.js',{updateViaCache:'none'});expect(waiting).toHaveBeenLastCalledWith(worker);expect(worker.postMessage).not.toHaveBeenCalled();updates.dispose();
 });
 it('observes an installation already underway before registration resolves',async()=>{
  const container=new Container(),worker=new Worker();container.registration.installing=worker;
  const {updates,waiting}=setup(container);await updates.check();container.registration.waiting=worker;worker.become('installed');
  expect(waiting).toHaveBeenLastCalledWith(worker);updates.dispose();
 });
 it('does not advertise the first installation as an update',async()=>{
  const container=new Container(),worker=new Worker();container.controller=null;worker.state='installed';container.registration.waiting=worker;
  const {updates,waiting}=setup(container);await updates.check();expect(waiting).not.toHaveBeenCalled();updates.dispose();
 });
 it('coalesces checks and limits repeated route/focus events without a polling timer',async()=>{
  let time=0;const {container,updates}=setup(new Container(),{now:()=>time});await updates.check();expect(container.registration.update).not.toHaveBeenCalled();
  time=60_001;const first=updates.check(),second=updates.check();expect(second).toBe(first);await first;expect(container.registration.update).toHaveBeenCalledTimes(1);
  await updates.check();expect(container.registration.update).toHaveBeenCalledTimes(1);time+=60_000;await updates.check();expect(container.registration.update).toHaveBeenCalledTimes(2);updates.dispose();
 });
 it('also bounds registration retries after an offline start',async()=>{
  let time=0;const container=new Container();container.register.mockRejectedValueOnce(Error('Offline'));
  const {updates}=setup(container,{now:()=>time});await expect(updates.check()).resolves.toBeUndefined();
  await updates.check();expect(container.register).toHaveBeenCalledTimes(1);time=60_001;await updates.check();expect(container.register).toHaveBeenCalledTimes(2);updates.dispose();
 });
 it('keeps an update-network failure quiet and permits a later explicit check',async()=>{
  let time=0;const {container,updates}=setup(new Container(),{now:()=>time});await updates.check();container.registration.update.mockRejectedValueOnce(Error('Offline'));
  time=60_001;await expect(updates.check()).resolves.toBeUndefined();time+=60_000;await updates.check();expect(container.registration.update).toHaveBeenCalledTimes(2);updates.dispose();
 });
 it('installs the activation listener before posting and resolves only when control changes',async()=>{
  const {container,updates}=setup(),worker=new Worker();worker.state='installed';worker.postMessage.mockImplementation(()=>{container.controller=worker;worker.state='activated';container.dispatchEvent(new Event('controllerchange'));});
  await updates.activate(asWorker(worker));expect(worker.postMessage).toHaveBeenCalledWith('ACTIVATE_UPDATE');updates.dispose();
 });
 it('supports an already controlling worker without waiting for another event',async()=>{
  const {container,updates}=setup(),worker=container.controller!;worker.state='activated';await updates.activate(asWorker(worker));expect(worker.postMessage).not.toHaveBeenCalled();updates.dispose();
 });
 it('times out without silently reloading and removes its activation listener',async()=>{
  vi.useFakeTimers();const {container,updates}=setup(new Container(),{activationTimeoutMs:1000}),worker=new Worker();worker.state='installed';const removed=vi.spyOn(container,'removeEventListener');
  const result=expect(updates.activate(asWorker(worker))).rejects.toThrow('did not finish');await vi.advanceTimersByTimeAsync(1000);await result;expect(removed).toHaveBeenCalledWith('controllerchange',expect.any(Function));updates.dispose();
 });
 it('disposes registration and worker listeners, including during activation',async()=>{
  const container=new Container(),worker=new Worker();container.registration.installing=worker;const {updates,waiting}=setup(container);await updates.check();
  const result=expect(updates.activate(asWorker(worker))).rejects.toThrow('closed');updates.dispose();await result;worker.become('installed');expect(waiting).not.toHaveBeenCalled();
 });
});
