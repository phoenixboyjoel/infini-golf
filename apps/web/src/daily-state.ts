import {useEffect,useState} from 'react';
import type {DailyRunResponse} from '@infini-golf/shared';

/** Advance a server timestamp with a monotonic browser clock, never a client calendar. */
export function useServerNow(serverNow?:string) {
 const [clock,setClock]=useState({source:serverNow,value:serverNow?Date.parse(serverNow):0});
 useEffect(()=>{if(!serverNow)return;const base=Date.parse(serverNow),start=performance.now();setClock({source:serverNow,value:base});const id=window.setInterval(()=>setClock({source:serverNow,value:base+performance.now()-start}),1000);return()=>clearInterval(id);},[serverNow]);
 return clock.source===serverNow?clock.value:serverNow?Date.parse(serverNow):0;
}
export function dailyDuration(ms:number,precise=false) {
 const seconds=Math.max(0,Math.floor(ms/1000)),hours=Math.floor(seconds/3600),minutes=Math.floor(seconds/60)%60;
 const value=hours?`${hours}:${String(minutes).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`:`${minutes}:${String(seconds%60).padStart(2,'0')}`;
 return value+(precise?'.'+String(Math.max(0,Math.floor(ms))%1000).padStart(3,'0'):'');
}
export function dailyContext(value:DailyRunResponse) {
 return {dailyRunId:value.run.id,dailyRun:value.run,dailyCourse:value.course,dailyServerNow:value.serverNow};
}
