import {ArrowRight,Bookmark,Flag,RefreshCw,Share2} from 'lucide-react';
import {SaveCourseButton,type SavedCoursesState} from './saved-courses';
import type {ShareTarget} from './ShareDialog';
import './saved-courses.css';

type Props={saved:SavedCoursesState;isGuest:boolean;onAccount:()=>void;onShare:(target:ShareTarget)=>void};

export default function SavedCourses({saved,isGuest,onAccount,onShare}:Props){
 const readable=saved.ready&&!saved.accountChanged;
 return <section className="saved-courses" aria-labelledby="saved-courses-title" aria-busy={saved.loading}>
  <header className="saved-heading"><div><h3 id="saved-courses-title"><Bookmark size={21} aria-hidden="true"/>Your saved courses</h3><p>Keep a little adventure for another day.</p></div><button onClick={saved.reload} disabled={saved.loading||saved.busy||saved.accountChanged} aria-label="Refresh saved courses"><RefreshCw size={16}/>Refresh</button></header>
  {saved.accountChanged?<div className="saved-notice saved-error" role="alert"><strong>Your account changed.</strong><p>Reload this page to see the saved courses for your current account.</p><button onClick={()=>location.reload()}>Reload saved courses</button></div>:<>
   <div className="saved-account-note">{isGuest?<><p>These courses belong to your guest profile in this browser. Create an account to keep this list across devices.</p><button onClick={onAccount}>Create account to keep saved courses<ArrowRight size={14}/></button></>:<p>Kept with your account. Each saved course opens the exact version you chose.</p>}<small>{readable?`${saved.items.length} of ${saved.limit} saved`:`Up to ${saved.limit} courses`}</small></div>
   {saved.error&&<div className="saved-notice saved-error" role="alert"><p>{saved.error}</p><button onClick={saved.reload} disabled={saved.loading||saved.busy}>Retry saved courses</button></div>}
   {(saved.loading||!saved.ready&&!saved.error)&&<p className="saved-loading" role="status">{saved.ready?'Refreshing saved courses…':'Loading saved courses…'}</p>}
   {readable&&!saved.loading&&!saved.error&&!saved.items.length&&<div className="saved-empty"><Bookmark size={31} aria-hidden="true"/><h4>A few favorites belong here.</h4><p>Tap the bookmark on a course card or while playing. Come back to Saved whenever you fancy another round.</p></div>}
   {readable&&saved.items.length>0&&<div className="saved-grid">{saved.items.map(entry=>{
    const title=entry.available?entry.title:'Unavailable course';
    return <article className={'saved-card'+(!entry.available?' is-unavailable':'')} key={`${entry.target.kind}:${entry.target.id}:${entry.target.version}`}>
     {entry.available&&entry.thumbnail&&<img className="saved-thumbnail" src={`/api/thumbnails/${encodeURIComponent(entry.thumbnail.id)}.svg?v=${entry.thumbnail.version}`} alt={`${title} course preview`} width={300} height={175} loading="lazy" decoding="async"/>}
     <div className="saved-card-copy"><span className="saved-kind">{entry.available?(entry.target.kind==='course'?'Course collection':'A little green'):'Saved course'}</span><h4>{title}</h4>
      {entry.available?<>{entry.creatorName&&<p>By {entry.creatorName}</p>}<div className="saved-meta">{entry.holeCount!==undefined&&<span><Flag size={12} aria-hidden="true"/>{entry.holeCount} {entry.holeCount===1?'hole':'holes'}</span>}{entry.par!==undefined&&<span>Par {entry.par}</span>}<span>Version {entry.target.version}</span></div></>:<p>This course is no longer available to open. You can remove it from your saved list.</p>}
     </div>
     <footer className="saved-card-actions">{entry.available&&entry.path&&<a className="saved-open-course" href={entry.path} aria-label={`Open ${title}, version ${entry.target.version}`}>Open course<ArrowRight size={14} aria-hidden="true"/></a>}{entry.available&&<button aria-label={`Share ${title}`} onClick={()=>onShare({...entry.target,title})}><Share2 size={15} aria-hidden="true"/>Share</button>}<SaveCourseButton target={entry.target} title={title} saved={saved}/></footer>
    </article>;
   })}</div>}
  </>}
 </section>;
}
