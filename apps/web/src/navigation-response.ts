type ShellCache=Pick<Cache,'match'>;
type FetchNavigation=(request:Request,init?:RequestInit)=>Promise<Response>;

/** Fresh documents see new routes; an existing round is never reloaded here. */
export async function navigationResponse(request:Request,cache:ShellCache,fetchNavigation:FetchNavigation=fetch,timeoutMs=5000):Promise<Response>{
  const shell=await cache.match('/');
  const network=fetchNavigation(request,{cache:'no-cache'}).then(response=>response.status>=500&&shell?shell:response).catch(error=>{if(shell)return shell;throw error;});
  if(!shell)return network;
  let timeout:ReturnType<typeof setTimeout>|undefined;
  try{
    return await Promise.race([network,new Promise<Response>(resolve=>{timeout=setTimeout(()=>resolve(shell),timeoutMs);})]);
  }finally{clearTimeout(timeout);}
}
