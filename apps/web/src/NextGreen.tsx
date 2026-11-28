import {useEffect,useRef,useState} from 'react';
import {ArrowRight,Play,RefreshCw} from 'lucide-react';
import type {HoleSnapshot,RecommendationsPage} from '@infini-golf/shared';
import {api} from './api';
import {creatorDisplayName} from './branding';
import './results.css';

type Props={hole:HoleSnapshot;onPlay:(hole:HoleSnapshot)=>void;onBrowse:()=>void;blocked?:boolean};
type State={key:string;loading:boolean;page?:RecommendationsPage;error:string};

export default function NextGreen({hole,onPlay,onBrowse,blocked=false}:Props){
 const key=`${hole.id}:${hole.version}`;
 const [state,setState]=useState<State>({key,loading:true,error:''}),[retry,setRetry]=useState(0);
 const [opening,setOpening]=useState(false),[openError,setOpenError]=useState(''),[unavailable,setUnavailable]=useState(false);
 const selectedRequest=useRef<AbortController|null>(null),activeKey=useRef(key);activeKey.current=key;
 const currentBlocked=useRef(blocked);currentBlocked.current=blocked;
 useEffect(()=>{
  if(!blocked)return;
  selectedRequest.current?.abort();selectedRequest.current=null;setOpening(false);
 },[blocked]);
 useEffect(()=>{
  const controller=new AbortController();let stale=false;
  selectedRequest.current?.abort();selectedRequest.current=null;setOpening(false);setOpenError('');setUnavailable(false);setState({key,loading:true,error:''});
  void api<RecommendationsPage>(`/holes/${encodeURIComponent(hole.id)}/recommendations?v=${hole.version}`,{signal:controller.signal}).then(page=>{
   if(!stale&&!controller.signal.aborted)setState({key,loading:false,page,error:''});
  }).catch(()=>{
   if(!stale&&!controller.signal.aborted)setState({key,loading:false,error:'Suggestions could not load. Try again, or browse the courses.'});
  });
  return()=>{stale=true;controller.abort();selectedRequest.current?.abort();};
 },[hole.id,hole.version,key,retry]);
 // Do not show the preceding hole's suggestion between a prop change and its effect.
 const current=state.key===key?state:{key,loading:true,error:''};
 const suggestion=current.page?.items.find(item=>item.hole.id!==hole.id);
 const relation=suggestion?.relation==='creator'?`Another green by ${creatorDisplayName(suggestion.hole)}`:suggestion?.relation==='collection'?'From the same course collection':'A different green to explore';
 async function playNext(){
  if(!suggestion||selectedRequest.current||unavailable||currentBlocked.current)return;
  const controller=new AbortController();selectedRequest.current=controller;setOpening(true);setOpenError('');
  try{
   const next=await api<HoleSnapshot>(`/holes/${encodeURIComponent(suggestion.hole.id)}?v=${suggestion.hole.version}`,{signal:controller.signal});
   if(!controller.signal.aborted&&activeKey.current===key&&!currentBlocked.current)onPlay(next);
  }catch(error){
   if(controller.signal.aborted||activeKey.current!==key||currentBlocked.current)return;
   const missing=[403,404,410].includes((error as {status?:number}).status??0);
   setUnavailable(missing);setOpenError(missing?'That green is no longer available. Retry the suggestions or browse courses.':'This green could not open. Your completed round is safe. Try again or browse courses.');
  }finally{if(selectedRequest.current===controller){selectedRequest.current=null;if(!controller.signal.aborted&&activeKey.current===key)setOpening(false);}}
 }
 function retrySuggestions(){selectedRequest.current?.abort();selectedRequest.current=null;setOpening(false);setOpenError('');setUnavailable(false);setRetry(value=>value+1);}
 function browse(){selectedRequest.current?.abort();selectedRequest.current=null;onBrowse();}
 return <section className="next-green" aria-labelledby="next-green-title" aria-busy={current.loading}>
  <h3 id="next-green-title">Fancy one more?</h3>
  {current.loading?<p className="next-green-status" role="status">Finding another little green…</p>:current.error?<div className="next-green-error" role="alert"><p>{current.error}</p><button onClick={retrySuggestions}><RefreshCw size={14} aria-hidden="true"/>Retry suggestions</button></div>:suggestion?<>
   <div className="next-green-preview"><img src={`/api/thumbnails/${encodeURIComponent(suggestion.hole.id)}.svg?v=${suggestion.hole.version}`} width={96} height={64} alt={`${suggestion.hole.title} course preview`} decoding="async"/><div><p className="next-green-relation">{relation}</p><h4>{suggestion.hole.title}</h4><p className="next-green-meta">Par {suggestion.hole.par} · {suggestion.hole.difficulty}</p></div></div>
   <button className="primary next-green-play" aria-label={`Play next green: ${suggestion.hole.title}`} disabled={opening||unavailable||blocked} onClick={()=>void playNext()}><Play size={16} aria-hidden="true"/>{opening?'Opening green…':'Play next green'}<ArrowRight size={16} aria-hidden="true"/></button>
   {openError&&<div className="next-green-error" role="alert"><p>{openError}</p><button onClick={retrySuggestions}><RefreshCw size={14} aria-hidden="true"/>Retry suggestions</button></div>}
  </>:<p className="next-green-status">No next green to suggest just now. Browse for a little adventure of your own.</p>}
  <button className="next-green-browse" onClick={browse}>Browse courses<ArrowRight size={14} aria-hidden="true"/></button>
 </section>;
}
