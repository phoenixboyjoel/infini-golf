import {expect,it} from 'vitest';
import {createApp} from '../apps/server/src/app.ts';

it('marks the feedback portal as private and unindexable without embedding account data',async()=>{
 const app=await createApp({dbPath:':memory:',origin:'https://infini.golf'});
 try{
  const response=await app.inject('/admin/feedback');
  expect(response.statusCode).toBe(200);
  expect(response.headers['x-robots-tag']).toBe('noindex, nofollow');
  expect(response.headers['cache-control']).toContain('no-store');
  expect(response.body).toContain('Staff sign-in — infini.golf');
  expect(response.body).not.toContain('PhoenixBoyJoel');
  const publicPage=await app.inject('/feedback');
  expect(publicPage.statusCode).toBe(200);
  expect(publicPage.body).toContain('Player Feedback — infini.golf');
 }finally{await app.close();}
});
