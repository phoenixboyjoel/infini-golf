import {expect,it,vi} from 'vitest';
import {createApp} from '../apps/server/src/app.ts';

it('accepts only the canonical domain and explicit old-host aliases for writes',async()=>{
 vi.stubEnv('ADDITIONAL_ORIGINS','https://infinigolf.vercel.app');
 const app=await createApp({dbPath:':memory:',origin:'https://infini.golf'});
 try{
  const session=await app.inject('/api/session');
  const cookie=session.cookies.map(c=>c.name+'='+c.value).join('; ');
  for(const origin of ['https://infini.golf','https://infinigolf.vercel.app']){
   const response=await app.inject({method:'POST',url:'/api/attempts/start',headers:{cookie,origin},payload:{holeId:'hello-cup',version:2}});
   expect(response.statusCode,response.body).toBe(200);
  }
  for(const origin of ['https://infini.golf.attacker.test','https://another.vercel.app']){
   const response=await app.inject({method:'POST',url:'/api/attempts/start',headers:{cookie,origin},payload:{holeId:'hello-cup',version:2}});
   expect(response.statusCode).toBe(403);
  }
 }finally{await app.close();vi.unstubAllEnvs();}
});
