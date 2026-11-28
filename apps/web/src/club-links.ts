export type ClubMessagePart = {text:string;href?:string;code?:string;label?:string};

// Only allowlisted public game links become interactive. Arbitrary chat remains
// plain text, and the destination always stays on the current game origin.
export function parseClubMessage(message:string,currentOrigin=typeof location==='undefined'?'https://infini.golf':location.origin):ClubMessagePart[]{
 const origins=new Set(['https://infini.golf','https://www.infini.golf','https://infinigolf.vercel.app',currentOrigin]);
 const parts:ClubMessagePart[]=[];
 function plain(text:string){if(!text)return;const previous=parts.at(-1);if(previous&&!previous.href)previous.text+=text;else parts.push({text});}
 let end=0;
 for(const token of message.matchAll(/\S+/g)){
  const start=token.index!,raw=token[0];plain(message.slice(end,start));end=start+raw.length;
  const leading=raw.match(/^[([{"'“‘<]+/)?.[0]||'',trailing=raw.slice(leading.length).match(/[)\]}"'”’>.,!?;:]+$/)?.[0]||'';
  const text=raw.slice(leading.length,raw.length-trailing.length);
  if(!/^(?:https?:\/\/|(?:www\.)?infini\.golf\/|infinigolf\.vercel\.app\/)/i.test(text)){plain(raw);continue;}
  try{
   const url=new URL(/^https?:\/\//i.test(text)?text:'https://'+text);
   if(!origins.has(url.origin)||!['http:','https:'].includes(url.protocol)||url.username||url.password||url.hash){plain(raw);continue;}
   const code=url.pathname.match(/^\/([ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{7})\/?$/i)?.[1];
   let destination:Omit<ClubMessagePart,'text'>|undefined;
   if(code&&!url.search)destination={href:'/'+code.toUpperCase(),code:code.toUpperCase()};
   if(/^\/range\/?$/.test(url.pathname)&&!url.search)destination={href:'/range',label:'Meadow Range'};
   const date=url.search.match(/^\?date=(\d{4}-\d{2}-\d{2})$/)?.[1];
   if(/^\/daily\/?$/.test(url.pathname)&&date){const day=new Date(date+'T00:00:00.000Z');if(Number.isFinite(day.getTime())&&day.toISOString().slice(0,10)===date)destination={href:'/daily?date='+date,label:'Daily Course for '+date};}
   if(!destination){plain(raw);continue;}
   plain(leading);parts.push({text,...destination});plain(trailing);
  }catch{plain(raw);}
 }
 plain(message.slice(end));
 return parts;
}
