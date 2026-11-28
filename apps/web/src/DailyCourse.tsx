import {useEffect,useRef,useState} from 'react';
import {ArrowRight,CalendarDays,Check,Clock3,Flag,RefreshCw,Share2,Sparkles,Trophy} from 'lucide-react';
import type {DailyCourseView,DailyRunResponse,HoleSnapshot,Profile} from '@infini-golf/shared';
import {api,post} from './api';
import {HoleThumb,Modal} from './components';
import {dailyContext,dailyDuration,useServerNow} from './daily-state';
import './daily-course.css';
import type {ShareTarget} from './ShareDialog';

const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const levels=['Easy does it','A little twist','Finding your line','A playful challenge','Feeling adventurous','Weekend wander','Sunday summit'];
type Props={profile:Profile;onPlay:(hole:HoleSnapshot,context?:any)=>void;toast:(message:string)=>void;onShare:(target:ShareTarget)=>void};

export default function DailyCourse({profile,onPlay,toast,onShare}:Props) {
 const [daily,setDaily]=useState<DailyCourseView>(),[date,setDate]=useState(new URLSearchParams(location.search).get('date')||''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[restart,setRestart]=useState(false);
 const serial=useRef(0),rollover=useRef('');
 const now=useServerNow(daily?.serverNow),remaining=daily?Math.max(0,Date.parse(daily.resetAt)-now):0;
 async function load(day=date) {
  const request=++serial.current;setLoading(true);setError('');
  try {const data=await api<DailyCourseView>('/daily'+(day?'?date='+encodeURIComponent(day):''));if(serial.current===request)setDaily(data);}
  catch(e){if(serial.current===request)setError((e as Error).message);}
  finally{if(serial.current===request)setLoading(false);}
 }
 useEffect(()=>{void load();return()=>{serial.current++;};},[date,profile.id]);
 useEffect(()=>{if(!daily||daily.archived||remaining>0||rollover.current===daily.date)return;rollover.current=daily.date;toast('A new Daily Course is here. Yesterday’s scorecard is closed.');history.replaceState({},'','/daily');setDate('');void load('');},[daily?.date,daily?.archived,remaining]);
 useEffect(()=>{const refresh=()=>{if(document.visibilityState==='visible')void load();};document.addEventListener('visibilitychange',refresh);window.addEventListener('online',refresh);return()=>{document.removeEventListener('visibilitychange',refresh);window.removeEventListener('online',refresh);};},[date,profile.id]);
 async function start(fresh=false) {
  if(busy||!daily||daily.archived||remaining<=0)return;
  setBusy(true);setError('');
  try{const data=await post<DailyRunResponse>('/daily/runs',fresh?{restart:true}:{});const hole=data.course.holes[data.run.stage];if(!hole||data.run.status!=='playing')throw Error('This run has finished. Refresh your daily scorecard.');onPlay(hole,dailyContext(data));}
  catch(e){setError((e as Error).message);void load();}
  finally{setBusy(false);setRestart(false);}
 }
 function openDate(day:string){setDate(day);history.replaceState({},'','/daily'+(day?'?date='+day:''));}
 const run=daily?.activeRun,last=daily?.latestRun;
 return <main className="content-page daily-course-page">
  <div className="daily-page-heading"><div><span className="eyebrow">FOUR LITTLE GREENS. ONE DAILY ADVENTURE.</span><h1>The Daily Course</h1><p>A fresh set for everyone, every day. Make your strokes count.</p></div><button aria-label="Refresh daily course" disabled={loading||busy} onClick={()=>void load()}><RefreshCw size={18}/></button></div>
  {error&&<div className="daily-error" role="alert"><p>{error}</p><button onClick={()=>void load()}>Try again</button></div>}
  {!daily&&loading&&<p role="status">Planting today’s four little greens…</p>}
  {daily&&<>
   <section className={'daily-course-hero theme-'+daily.theme}>
    <div className="daily-course-copy"><span className="eyebrow"><CalendarDays size={15}/>{daily.weekday} · {daily.date} UTC</span><h2>{daily.title}</h2><p>{daily.description}</p>
     <div className="daily-facts"><span><Flag size={16}/><strong>4 holes</strong> · Par {daily.holes.reduce((sum,h)=>sum+h.par,0)}</span><span><Sparkles size={16}/>{levels[daily.difficultyLevel-1]||'A little adventure'}</span></div>
     <div className="daily-deadline"><Clock3 size={21}/><div><strong>{daily.archived?'This scorecard is closed':remaining>0?dailyDuration(remaining)+' left to finish':'The next course is arriving…'}</strong><small>{daily.archived?'Scores are final. A fresh competition opens every day.':'Resets at 00:00 UTC · finish all four before the reset'}</small></div></div>
     {!daily.archived?<><button className="primary daily-start" disabled={busy||loading||!daily.available||remaining<=0} onClick={()=>void start()}>{busy?'Opening the first tee…':!daily.available?'Course unavailable':run?`Continue daily course · hole ${run.stage+1}`:daily.myBest?'Play another full round':"Start today’s course"}<ArrowRight size={18}/></button><p className="daily-clock-note">{run?'Your run clock is still running, including time away.':'The clock starts when you press Start. Pauses and time between holes count.'}</p>{run&&<button className="text-button" onClick={()=>setRestart(true)}>Start a new run from hole 1</button>}</>:<button className="primary" onClick={()=>openDate('')}>Play today’s course<ArrowRight size={17}/></button>}
     <button className="text-button daily-share" onClick={()=>onShare({kind:'daily',date:daily.date,title:daily.title,...(daily.myBest?{strokes:daily.myBest.strokes}:{})})}><Share2 size={15}/>Share this Daily Course</button>
    </div>
    <div className="daily-preview-grid" aria-label="Today’s four holes">{daily.holes.map((hole,index)=><article key={hole.id} className={run&&index<run.stage?'is-complete':''}><div><HoleThumb hole={hole}/><span>{run&&index<run.stage?<Check size={14}/>:index+1}</span></div><h3>{hole.title}</h3><small>Hole {index+1} · Par {hole.par}</small></article>)}</div>
   </section>
   <section className="daily-week" aria-label="Weekly difficulty"><div><strong>A little braver each day.</strong><span>Monday eases you in. Sunday brings the biggest challenge.</span></div><ol>{days.map((day,index)=><li key={day} aria-current={index===daily.difficultyLevel-1?'date':undefined}><span>{day}</span><i style={{height:12+index*4}}/><small>{index===0?'Easy':index===6?'Tricky':index+1}</small></li>)}</ol></section>
   {run&&<section className="daily-run-summary" aria-label="Current daily run"><div><span className="eyebrow">YOUR ROUND IN PROGRESS</span><h2>{run.stage} of 4 holes complete</h2><p>{run.strokes} strokes so far · {dailyDuration(now-run.startedAt)} elapsed</p></div><div className="daily-score-boxes">{daily.holes.map((h,i)=><div key={h.id}><small>HOLE {i+1}</small><strong>{run.scores.find(s=>s.stage===i)?.strokes??'—'}</strong></div>)}</div></section>}
   {!run&&last&&<section className="daily-run-summary" aria-label="Latest daily result"><div><span className="eyebrow">YOUR LAST ROUND</span><h2>{last.status==='completed'?'Four greens, beautifully done.':last.status==='dnf'?'Another little adventure awaits.':last.status==='expired'?'The UTC deadline passed.':'A fresh start is ready.'}</h2><p>{last.status==='completed'?`${last.strokes} strokes · ${dailyDuration(last.elapsedMs,true)}`:'Finish all four holes in one run to join the leaderboard.'}</p></div>{last.status==='completed'&&<Trophy size={35}/>}</section>}
   <div className="daily-results-grid"><section className="daily-leaderboard"><div className="section-heading"><div><span className="eyebrow">{daily.archived?'FINAL SCORECARD':'TODAY’S CLUBHOUSE'}</span><h2>Daily leaderboard</h2></div><Trophy size={25}/></div><p>Fewest strokes wins. Equal strokes are ranked by fastest total time.</p>
    {daily.myBest&&<div className="daily-personal-best"><strong>Your best · #{daily.myBest.rank}</strong><span>{daily.myBest.strokes} strokes · {dailyDuration(daily.myBest.elapsedMs,true)}</span></div>}
    {daily.leaderboard.length?<div className="daily-table-scroll"><table><thead><tr><th scope="col">Rank</th><th scope="col">Golfer</th><th scope="col">Strokes</th><th scope="col">Time</th></tr></thead><tbody>{daily.leaderboard.map(row=><tr key={row.userId} className={row.userId===profile.id?'is-you':''}><td>#{row.rank}</td><th scope="row">{row.name}{row.userId===profile.id&&<small>You</small>}</th><td>{row.strokes}</td><td>{dailyDuration(row.elapsedMs,true)}</td></tr>)}</tbody></table></div>:<div className="daily-empty"><Flag size={27}/><h3>{daily.archived?'No completed rounds that day.':'The first score is yours to set.'}</h3><p>Complete all four holes to put your name on the board.</p></div>}
   </section><aside className="daily-rules"><span className="eyebrow">A FAIR LITTLE COMPETITION</span><h2>One complete round.</h2><ul><li>Four new, daily-exclusive holes. Everyone plays the same set.</li><li>As many full attempts as you like. Only your best complete round ranks.</li><li>The server verifies your strokes and records elapsed time, including pauses and reloads.</li><li>Finish before 00:00 UTC. Yesterday’s results remain viewable; its competition is closed.</li><li>Stay connected to submit each hole. Your first verified course clear earns the daily reward once.</li></ul></aside></div>
   <section className="daily-history"><div className="section-heading"><h2>A week of little adventures.</h2>{daily.archived&&<button onClick={()=>openDate('')}>Back to today</button>}</div><div>{daily.archive.map(item=><button key={item.id} disabled={loading||!item.available} aria-pressed={date===item.date} onClick={()=>openDate(item.date)}><span>{item.weekday} · {item.date.slice(5)}</span><strong>{item.title}</strong><small>Final leaderboard<ArrowRight size={13}/></small></button>)}</div></section>
  </>}
  {restart&&<Modal title="Start a fresh daily round?" onClose={()=>setRestart(false)}><p>Your unfinished round will be retired. The new clock starts at hole 1. Your completed best score stays on the leaderboard.</p><div className="button-row"><button onClick={()=>setRestart(false)}>Keep this round</button><button className="primary" disabled={busy} onClick={()=>void start(true)}>Start new round</button></div></Modal>}
 </main>;
}
