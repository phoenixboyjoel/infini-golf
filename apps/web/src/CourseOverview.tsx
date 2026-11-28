import {useEffect,useState} from 'react';
import {ArrowRight,Check,Flag,Share2} from 'lucide-react';
import type {HoleSnapshot,Profile} from '@infini-golf/shared';
import {api,dbPromise} from './api';
import {HoleThumb} from './components';
import {creatorDisplayName} from './branding';
import type {ShareTarget} from './ShareDialog';
import {SaveCourseButton,type SavedCoursesState} from './saved-courses';
import './saved-courses.css';

export default function CourseOverview({id,version,profile,onPlay,toast,onShare,saved}:{saved:SavedCoursesState;id:string;version?:number;profile:Profile;onPlay:(h:HoleSnapshot,context?:any)=>void;toast:(s:string)=>void;onShare:(target:ShareTarget)=>void}){
 const [course,setCourse]=useState<any>(),[holes,setHoles]=useState<HoleSnapshot[]>([]),[scores,setScores]=useState<any[]>([]),[error,setError]=useState(''),[starting,setStarting]=useState(false),[storageUnavailable,setStorageUnavailable]=useState(false);
 useEffect(()=>{
  let cancelled=false;setError('');setCourse(undefined);setHoles([]);setScores([]);
  void(async()=>{try{
   const c=await api<any>(`/courses/${encodeURIComponent(id)}${version?'?v='+version:''}`);
   const greens=await Promise.all(c.holes.map((r:any)=>api<HoleSnapshot>(`/holes/${r.holeId}?v=${r.version}`)));
   let saved:any[]=[];try{saved=await(await dbPromise).get('cache',`course:${profile.id}:${c.id}:${c.version}`)||[];}catch{if(!cancelled)setStorageUnavailable(true);}
   if(!cancelled){setCourse(c);setHoles(greens);setScores(saved);}
  }catch(e){if(!cancelled)setError((e as Error).message);}})();
  return()=>{cancelled=true;};
 },[id,version,profile.id]);
 const index=holes.findIndex((_,i)=>!scores[i]?.completed),complete=holes.length>0&&index===-1;
 const start=async()=>{
  if(starting||!holes.length)return;setStarting(true);
  try{
   if(complete){
    // A fresh round must never mix new holes with the preceding scorecard.
    await(await dbPromise).put('cache',[],`course:${profile.id}:${course.id}:${course.version}`);
    setScores([]);
   }
   onPlay(holes[complete?0:Math.max(0,index)],{course,courseIndex:complete?0:Math.max(0,index)});
  }catch{toast('Could not start a fresh scorecard. Allow device storage and try again; your previous round is kept.');}
  finally{setStarting(false);}
 };
 return <main className="content-page"><div className="page-title"><div className="eyebrow">A COURSE TO PASS AROUND</div><h1>{course?.title||'Opening the greens…'}</h1><p>{course?.description}</p></div>{error&&<p role="alert">{error}</p>}{course&&<>
  <div className="collection-progress"><div><Flag size={30}/><div><strong>{course.holes.length} holes · Par {course.par}</strong><p>By {creatorDisplayName(course)} · Version {course.version}</p></div></div><div className="course-saved-actions"><SaveCourseButton target={{kind:'course',id:course.id,version:course.version}} title={course.title} saved={saved}/><button onClick={()=>onShare({kind:'course',id:course.id,version:course.version,title:course.title})}><Share2 size={17}/>Share course</button></div></div>
  {(saved.error||saved.accountChanged)&&<div className="saved-notice saved-error course-save-notice" role="alert"><p>{saved.accountChanged?'Your account changed. Reload to see your saved courses.':saved.error}</p><button disabled={saved.loading||saved.busy} onClick={()=>saved.accountChanged?location.reload():saved.reload()}>{saved.accountChanged?'Reload saved courses':'Retry saved courses'}</button></div>}
  {saved.loading&&<p role="status">Loading saved courses…</p>}
  <div className="hole-grid">{holes.map((h,i)=><div className="hole-card" key={h.id}><div className="thumb-wrap"><HoleThumb hole={h}/></div><div className="hole-card-text"><span className="eyebrow">HOLE {i+1} · PAR {h.par}</span><h3>{h.title}</h3><p>{scores[i]?.completed?<><Check size={12}/> {scores[i].strokes} strokes · verified</>:'Your next small challenge'}</p></div></div>)}</div>
  {scores.length>0&&<div className="daily-card"><h2>Your scorecard</h2><p>{scores.filter(s=>s?.completed).length} / {holes.length} completed · {scores.reduce((n,s)=>n+(s?.strokes||0),0)} strokes so far</p><p className="muted">Your course checkpoint is saved on this device. Play the Daily Course or a friend challenge to compete on a leaderboard.</p></div>}
  {storageUnavailable&&<p role="status">Device storage is unavailable. You can play, but this course’s scorecard cannot be remembered here.</p>}
  <div className="button-row"><button className="primary" disabled={!holes.length||starting} onClick={()=>void start()}>{starting?'Opening the green…':complete?'Play again':index>0?'Continue your course':'Play this course'}<ArrowRight size={18}/></button></div>
 </>}</main>;
}
