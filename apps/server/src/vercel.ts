import type {IncomingMessage,ServerResponse} from 'node:http';
import {createApp} from './app.ts';

// One shared Fastify instance and database pool per warm Vercel function.
let ready:ReturnType<typeof createApp>|undefined;
export default async function handler(request:IncomingMessage,response:ServerResponse){
 ready??=createApp({logger:true}).catch(error=>{ready=undefined;throw error;});
 const app=await ready;
 app.server.emit('request',request,response);
}
