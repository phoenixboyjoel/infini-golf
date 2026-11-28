import {useEffect,useRef,useState} from 'react';
import {Bookmark} from 'lucide-react';
import type {Profile,SavedCourseEntry,SavedCoursesPage,SavedCourseTarget} from '@infini-golf/shared';
import {api} from './api';
import './saved-courses.css';

export type SavedCoursesState={items:SavedCourseEntry[];limit:number;loading:boolean;ready:boolean;busy:boolean;error:string;accountChanged:boolean;isSaved:(target:SavedCourseTarget)=>boolean;toggle:(target:SavedCourseTarget)=>Promise<void>;reload:()=>void};
type State={viewerId?:string;items:SavedCourseEntry[];limit:number;loading:boolean;ready:boolean;busy:boolean;error:string;accountChanged:boolean};
const empty:State={items:[],limit:100,loading:false,ready:false,busy:false,error:'',accountChanged:false};
export const savedTargetKey=(target:SavedCourseTarget)=>JSON.stringify([target.kind,target.id,target.version]);
function accountChanged(error:unknown){const e=error as {status?:number};return e.status===401||e.status===409;}
function errorMessage(error:unknown){const e=error as {status?:number;message?:string};return e.status&&e.status<500?e.message||'Could not update saved courses.':'Saved courses could not connect. Please try again.';}

export function useSavedCourses(profile:Profile|undefined,notify:(message:string)=>void):SavedCoursesState{
 const viewer=profile?.id,currentViewer=useRef(viewer);currentViewer.current=viewer;
 const [state,setState]=useState<State>(empty),[revision,setRevision]=useState(0);
 const latest=useRef(state);latest.current=state;
 const mounted=useRef(false),busy=useRef(false),frozen=useRef(false),sequence=useRef(0),reading=useRef<AbortController|null>(null),writing=useRef<AbortController|null>(null);
 useEffect(()=>{
  let last=0;
  const refresh=()=>{if(viewer&&currentViewer.current===viewer&&!document.hidden&&!busy.current&&!frozen.current&&Date.now()-last>1000){last=Date.now();setRevision(value=>value+1);}};
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[viewer]);
 function freeze(expected:string){if(!mounted.current||currentViewer.current!==expected)return;frozen.current=true;sequence.current++;reading.current?.abort();setState({...empty,viewerId:expected,error:'Your account changed. Reload to see your saved courses.',accountChanged:true});}
 function accept(page:SavedCoursesPage,expected:string){if(!mounted.current||currentViewer.current!==expected||frozen.current)return;if(page.viewerId!==expected){freeze(expected);return;}setState({viewerId:expected,items:page.items,limit:page.limit,loading:false,ready:true,busy:busy.current,error:'',accountChanged:false});}
 useEffect(()=>{
  mounted.current=true;frozen.current=false;busy.current=false;
  if(!viewer){setState(empty);return()=>{mounted.current=false;};}
  const expected=viewer,controller=new AbortController(),order=++sequence.current;reading.current=controller;
  setState(old=>old.viewerId===expected?{...old,loading:true,error:'',accountChanged:false}:{...empty,viewerId:expected,loading:true});
  void api<SavedCoursesPage>('/saved-courses',{headers:{'x-saved-viewer':expected},signal:controller.signal}).then(page=>{if(!controller.signal.aborted&&order===sequence.current)accept(page,expected);}).catch(error=>{
   if(controller.signal.aborted||order!==sequence.current||currentViewer.current!==expected)return;
   if(accountChanged(error))freeze(expected);else setState(old=>({...old,loading:false,error:errorMessage(error)}));
  });
  return()=>{mounted.current=false;sequence.current++;controller.abort();writing.current?.abort();};
 },[viewer,revision]);
 async function toggle(target:SavedCourseTarget){
  const expected=currentViewer.current,current=latest.current;
  if(!expected||current.viewerId!==expected||!current.ready||current.loading||busy.current||frozen.current)return;
  const remove=current.items.some(item=>savedTargetKey(item.target)===savedTargetKey(target));
  busy.current=true;sequence.current++;reading.current?.abort();setState(old=>({...old,busy:true,error:''}));
  const controller=new AbortController();writing.current=controller;
  try{
   const page=await api<SavedCoursesPage>('/saved-courses',{method:remove?'DELETE':'PUT',body:JSON.stringify(target),headers:{'x-saved-viewer':expected},signal:controller.signal});
   if(controller.signal.aborted||currentViewer.current!==expected||!mounted.current||frozen.current)return;
   if(page.viewerId!==expected){freeze(expected);return;}accept(page,expected);notify(remove?'Removed from saved courses.':'Saved for later.');
  }catch(error){
   if(controller.signal.aborted||currentViewer.current!==expected||!mounted.current)return;
   if(accountChanged(error)){freeze(expected);notify('Your account changed. Reload before saving courses.');}
   else{const message=errorMessage(error);setState(old=>({...old,error:message}));notify(message);}
  }finally{if(currentViewer.current===expected){busy.current=false;if(mounted.current)setState(old=>({...old,busy:false}));}}
 }
 const visible=state.viewerId===viewer?state:{...empty,loading:!!viewer};
 return {...visible,isSaved:target=>visible.items.some(item=>savedTargetKey(item.target)===savedTargetKey(target)),toggle,reload:()=>{if(!busy.current&&!frozen.current)setRevision(value=>value+1);}};
}

export function SaveCourseButton({target,title,saved,compact=false}:{target:SavedCourseTarget;title:string;saved:SavedCoursesState;compact?:boolean}){
 const selected=saved.isSaved(target);
 return <button type="button" className={'save-course-button'+(selected?' is-saved':'')+(compact?' compact':'')} aria-label={(selected?'Unsave ':'Save ')+title} aria-pressed={selected} title={saved.accountChanged?saved.error:(selected?'Remove from saved courses':'Save this version for later')} disabled={!saved.ready||saved.loading||saved.busy||saved.accountChanged} onClick={()=>void saved.toggle(target)}><Bookmark size={16} fill={selected?'currentColor':'none'}/>{!compact&&<span>{selected?'Saved':'Save'}</span>}</button>;
}
