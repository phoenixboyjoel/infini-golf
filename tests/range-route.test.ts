import {afterEach,describe,expect,it,vi} from 'vitest';
import {isRangePath,rangeRetryUrl} from '../apps/web/src/range-route';
import {navigationResponse} from '../apps/web/src/navigation-response';

afterEach(()=>vi.useRealTimers());
const request=new Request('https://infini.golf/range');
const oldShell=()=>new Response('<h1>Hello, Cup</h1>',{headers:{'Content-Type':'text/html'}});

describe('range route recovery',()=>{
 it('recognizes mixed case and trailing slash without treating unrelated paths as the range',()=>{
  for(const path of ['/range','/range/','/Range','/RANGE/'])expect(isRangePath(path)).toBe(true);
  for(const path of ['/','/h/range','/range-extra','/range/private','/range//'])expect(isRangePath(path)).toBe(false);
 });
 it('retries the actual emitted range module with a distinct URL for each attempt',()=>{
  const origin='https://infini.golf',assets=[origin+'/assets/geometry-abc.js',origin+'/assets/DrivingRange-abc_123.js'];
  expect(rangeRetryUrl(assets,origin,'first')).toBe(origin+'/assets/DrivingRange-abc_123.js?range-retry=first');
  expect(rangeRetryUrl(assets,origin,'second')).toBe(origin+'/assets/DrivingRange-abc_123.js?range-retry=second');
 });
 it('refuses foreign, unrelated, credentialed or already modified module URLs',()=>{
  const origin='https://infini.golf';
  for(const href of ['https://elsewhere.example/assets/DrivingRange-abc.js','https://user:pass@infini.golf/assets/DrivingRange-abc.js','/assets/Other-abc.js','/assets/DrivingRange-abc.js?override=1','/assets/DrivingRange-abc.js#other','javascript:alert(1)','/src/DrivingRange.tsx'])expect(rangeRetryUrl([href],origin,'retry')).toBeUndefined();
  expect(rangeRetryUrl([],origin,'retry')).toBeUndefined();
 });
 it('fetches the new route document instead of serving a pre-range cached homepage',async()=>{
  const cache={match:vi.fn(async()=>oldShell())},fetcher=vi.fn(async()=>new Response('<h1>Meadow Range</h1>'));
  const result=await navigationResponse(request,cache,fetcher);
  expect(await result.text()).toBe('<h1>Meadow Range</h1>');
  expect(fetcher).toHaveBeenCalledWith(request,{cache:'no-cache'});
  expect(cache.match).toHaveBeenCalledWith('/');
 });
 it('retains the cached shell offline and during a server outage',async()=>{
  for(const fetcher of [async()=>{throw Error('Offline');},async()=>new Response('Unavailable',{status:503})]){
   const result=await navigationResponse(request,{match:async()=>oldShell()},fetcher);
   expect(await result.text()).toBe('<h1>Hello, Cup</h1>');
  }
 });
 it('bounds an unresponsive connection without replacing or mutating the cached shell',async()=>{
  vi.useFakeTimers();const shell=oldShell(),cache={match:async()=>shell,put:vi.fn()};
  const pending=navigationResponse(request,cache,()=>new Promise(()=>{}),5000);
  await vi.advanceTimersByTimeAsync(5000);
  expect(await pending).toBe(shell);expect(cache.put).not.toHaveBeenCalled();
 });
 it('preserves missing/removed route responses instead of resurrecting the offline homepage',async()=>{
  for(const status of [404,410]){
   const result=await navigationResponse(request,{match:async()=>oldShell()},async()=>new Response('Unavailable',{status}));
   expect(result.status).toBe(status);
  }
 });
 it('does not manufacture a cached page when a first visit is offline',async()=>{
  await expect(navigationResponse(request,{match:async()=>undefined},async()=>{throw Error('Offline');})).rejects.toThrow('Offline');
 });
});
