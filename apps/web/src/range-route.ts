export const isRangePath=(pathname:string)=>/^\/range\/?$/i.test(pathname);

/** Use only the range asset URL already emitted by Vite, never a URL from user input. */
export function rangeRetryUrl(preloads:readonly string[],origin:string,token:string):string|undefined{
 for(const href of preloads){
  try{
   const url=new URL(href,origin);
   if(url.origin!==origin||!/^https?:$/.test(url.protocol)||url.username||url.password||url.search||url.hash||!/^\/assets\/DrivingRange-[A-Za-z0-9_-]+\.js$/.test(url.pathname))continue;
   url.searchParams.set('range-retry',token);return url.href;
  }catch{}
 }
}
