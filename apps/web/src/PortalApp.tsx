import './cup-result.css';
import {Component, Suspense, lazy, useEffect, useRef, useState, type ReactNode} from 'react';
import {ArrowLeft, ArrowRight, Check, Flag, HelpCircle, List, Pause, Play, RotateCcw, RotateCw, Target, Volume2, VolumeX, X} from 'lucide-react';
import {ARCHIVED_HOLES as HOLES} from '@infini-golf/content';
import {quantizeShot, type HoleSnapshot, type Profile, type SimState, type Simulation} from '@infini-golf/shared';
import {setMaster, setMusic, unlockAudio} from './audio';

const CourseScene = lazy(() => import('./CourseScene'));
// Keep this practice edition's saved scores attached to its original layouts.
// This explicit allowlist cannot admit published player or campaign courses.
const COURSE_IDS = ['hello-cup', 'bank-on-it', 'sand-wishes', 'rough-edges', 'waterline', 'cold-feet', 'second-opinion', 'express-lane', 'belt-and-suspenders', 'cross-breeze', 'spin-class', 'opening-time', 'shortcut-department', 'switch-sides', 'two-ways-home', 'timing-is-everything', 'the-long-way-round', 'box-of-tricks', 'uphill-garden', 'skybridge', 'windmill-way', 'loop-the-loop', 'catnap-meadows'];
const COURSES = COURSE_IDS.map(id => HOLES.find(h => h.id === id && h.creatorId === 'studio' && !h.campaignId && !h.objects.some(p => p.styleId?.startsWith('asset-')))).filter((h): h is HoleSnapshot => !!h);
const PLAYER: Profile = {id: 'portal-local', name: 'Local golfer', isGuest: true, role: 'player', xp: 0, coins: 0, level: 1, entitlements: [], cosmetics: ['ball-porcelain'], equipped: {ball: 'ball-porcelain'}, editions: [], firstClears: []};
const SAVE_KEY = 'infini-golf-portal-practice-v1';
type Score = {version: number; best: number};
type Progress = {version: 1; selected: string; scores: Record<string, Score>};
type Round = Pick<SimState, 'strokes' | 'penalties' | 'status'>;
const EMPTY_ROUND: Round = {strokes: 0, penalties: 0, status: 'ready'};
const freshProgress = (): Progress => ({version: 1, selected: COURSES[0]?.id ?? '', scores: {}});
function readProgress(): {progress: Progress; warning: string} {
  try {
    const text = localStorage.getItem(SAVE_KEY);
    if (!text) return {progress: freshProgress(), warning: ''};
    if (text.length > 20000) throw Error('Invalid save');
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1) throw Error('Invalid save');
    const source = value as Partial<Progress>, scores: Record<string, Score> = {};
    for (const hole of COURSES) {
      const score = source.scores?.[hole.id];
      if (score && score.version === hole.version && Number.isInteger(score.best) && score.best >= 1 && score.best <= 12) scores[hole.id] = {version: hole.version, best: score.best};
    }
    const firstUnfinished = COURSES.findIndex(h => !scores[h.id]);
    const unlocked = firstUnfinished < 0 ? COURSES.length - 1 : firstUnfinished;
    const selected = COURSES.findIndex(h => h.id === source.selected);
    return {progress: {version: 1, scores, selected: COURSES[selected >= 0 && selected <= unlocked ? selected : unlocked]?.id ?? ''}, warning: ''};
  } catch {
    return {progress: freshProgress(), warning: 'Previous progress could not be read. You can still play.'};
  }
}
function hint(hole: HoleSnapshot) {
  if (hole.id === 'bank-on-it') return 'Bank around the long planter rail, or take two gentle putts along the left.';
  if (hole.id === 'uphill-garden') return 'A broad ramp leads to a raised cup. Keep enough speed to reach the upper garden.';
  return hole.description;
}
function PortalDialog({title, children, onClose}: {title: string; children: ReactNode; onClose: () => void}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {const dialog = ref.current; dialog?.showModal(); return () => dialog?.close();}, []);
  return <dialog ref={ref} className="portal-dialog" aria-labelledby="portal-dialog-title" onCancel={event => {event.preventDefault(); onClose();}}>
    <div className="portal-dialog-heading"><h2 id="portal-dialog-title">{title}</h2><button onClick={onClose} aria-label="Close"><X size={20}/></button></div>{children}
  </dialog>;
}
class SceneBoundary extends Component<{children: ReactNode}, {failed: boolean}> {
  state = {failed: false};
  static getDerivedStateFromError() {return {failed: true};}
  render() {return this.state.failed ? <div className="portal-load" role="alert"><p>The green could not load. Reload the game to try again.</p><button onClick={() => location.reload()}>Reload game</button></div> : this.props.children;}
}

export default function PortalApp() {
  const [initial] = useState(readProgress);
  const [progress, setProgress] = useState(initial.progress), [saveWarning, setSaveWarning] = useState(initial.warning);
  const [playing, setPlaying] = useState(false), [attempt, setAttempt] = useState(0), [ready, setReady] = useState(false);
  const [round, setRound] = useState<Round>(EMPTY_ROUND), [result, setResult] = useState<Round | null>(null);
  const [dialog, setDialog] = useState<'courses' | 'help' | 'restart' | null>(null), [paused, setPaused] = useState(false);
  const [topDown, setTopDown] = useState(false), [cameraRotation, setCameraRotation] = useState(0), [centerToken, setCenterToken] = useState(0);
  const [numericAim, setNumericAim] = useState(false), [angle, setAngle] = useState('-90'), [power, setPower] = useState('35'), [shotError, setShotError] = useState('');
  const [muted, setMuted] = useState(false), [reducedMotion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const sim = useRef<Simulation | null>(null), finishButton = useRef<HTMLButtonElement>(null);
  const index = Math.max(0, COURSES.findIndex(h => h.id === progress.selected)), hole = COURSES[index];
  const firstUnfinished = COURSES.findIndex(h => !progress.scores[h.id]);
  const unlocked = firstUnfinished < 0 ? COURSES.length - 1 : firstUnfinished;
  const completed = COURSES.filter(h => !!progress.scores[h.id]).length;
  const blocked = paused || !!dialog || !!result;
  const canShoot = ready && round.status === 'ready' && !blocked;
  const aimValid = angle.trim() !== '' && power.trim() !== '' && Number.isFinite(Number(angle)) && Number.isFinite(Number(power)) && Number(angle) >= -180 && Number(angle) <= 180 && Number(power) >= 2 && Number(power) <= 100;
  const shot = aimValid ? quantizeShot(Math.cos(Number(angle) * Math.PI / 180) * Number(power) * 10, Math.sin(Number(angle) * Math.PI / 180) * Number(power) * 10) : undefined;
  useEffect(() => {try {localStorage.setItem(SAVE_KEY, JSON.stringify(progress));} catch {setSaveWarning('Saving is unavailable in this browser. Progress lasts until you close or reload the game.');}}, [progress]);
  useEffect(() => {setMaster(!muted); setMusic(false);}, [muted]);
  useEffect(() => {if (result) finishButton.current?.focus();}, [result]);
  useEffect(() => {
    const pauseWhenHidden = () => {if (document.hidden && playing) {setPaused(true); setNumericAim(false);}};
    document.addEventListener('visibilitychange', pauseWhenHidden);
    return () => document.removeEventListener('visibilitychange', pauseWhenHidden);
  }, [playing]);
  function updateRound(state: SimState) {
    setRound(previous => previous.strokes === state.strokes && previous.penalties === state.penalties && previous.status === state.status ? previous : {strokes: state.strokes, penalties: state.penalties, status: state.status});
  }
  function begin(next = index) {
    const target = COURSES[next];
    if (!target || next > unlocked) return;
    unlockAudio(); sim.current = null; setReady(false); setRound(EMPTY_ROUND); setResult(null); setPaused(false); setDialog(null); setNumericAim(false); setShotError('');
    setProgress(previous => ({...previous, selected: target.id})); setAttempt(previous => previous + 1); setPlaying(true);
  }
  function finish(current: Simulation) {
    const state = current.state();
    setResult({strokes: state.strokes, penalties: state.penalties, status: state.status}); setNumericAim(false); updateRound(state);
    if (state.status === 'holed') setProgress(previous => ({...previous, scores: {...previous.scores, [hole.id]: {version: hole.version, best: Math.min(previous.scores[hole.id]?.best ?? Infinity, state.strokes)}}}));
  }
  function shoot() {
    if (!shot || !canShoot || !sim.current) {setShotError('Choose an angle from −180 to 180° and power from 2 to 100%.'); return;}
    unlockAudio();
    if (sim.current.shoot(shot.x, shot.y)) {setNumericAim(false); setShotError(''); updateRound(sim.current.state());}
    else setShotError('Wait for the ball to stop, then try again.');
  }
  function openDialog(next: typeof dialog) {setNumericAim(false); setDialog(next);}
  if (!hole) return <main className="portal-app portal-load" role="alert">No practice greens are available. Please reload the game.</main>;
  return <main className={'portal-app ' + (playing ? 'is-playing' : 'is-welcome')}>
    <header className="portal-header"><div className="portal-wordmark">infini<span>.</span>golf<small>practice edition</small></div><div className="portal-header-actions">
      {playing && <button onClick={() => openDialog('courses')}><List size={18}/><span>Greens</span></button>}
      <button aria-label={muted ? 'Turn sound on' : 'Mute sound'} aria-pressed={muted} onClick={() => {unlockAudio(); setMuted(value => !value);}}>{muted ? <VolumeX size={18}/> : <Volume2 size={18}/>}</button>
      <button onClick={() => openDialog('help')} aria-label="How to play"><HelpCircle size={19}/></button>
    </div></header>
    {!playing ? <section className="portal-welcome">
      <div className="portal-hero-art" aria-hidden="true"><svg viewBox="0 0 340 220"><ellipse cx="168" cy="185" rx="134" ry="23" fill="#18342f" opacity=".1"/><path d="M47 132 146 45Q159 34 178 39L295 84Q314 92 296 110L190 195Q178 205 159 197L49 155Q32 148 47 132" fill="#d9c59b"/><path d="M48 123 146 37Q159 26 178 31L295 76Q314 84 296 102L190 187Q178 197 159 189L49 147Q32 140 48 123" fill="#73b76a"/><path d="m89 128 54-48 101 37-50 44z" fill="#8cc77c"/><ellipse cx="236" cy="100" rx="13" ry="7" fill="#18342f"/><path d="M236 100V24" stroke="#fffdf5" strokeWidth="4"/><path d="m238 24 37 11-37 17" fill="#ee765f"/><path d="m119 143 83-36" stroke="#fffdf5" strokeWidth="3" strokeDasharray="4 8" opacity=".8"/><circle cx="107" cy="149" r="10" fill="#fffdf5"/></svg></div>
      <div className="portal-welcome-copy"><p className="portal-eyebrow">A little green. One more putt.</p><h1>Find your line.</h1><p>Play {COURSES.length} miniature greens filled with playful obstacles. Pull back, let go, and find your touch.</p>
        <button className="portal-primary portal-play-now" onClick={() => begin()}><Play size={20}/>{completed ? 'Continue playing' : 'Play now'}</button>
        <p className="portal-local-note">{completed > 0 && `${completed} / ${COURSES.length} greens complete. `}Best scores stay in this browser. No account needed.</p>
      </div>
    </section> : <>
      <section className="portal-hole-heading" aria-label="Current hole"><div><p className="portal-eyebrow">Green {index + 1} / {COURSES.length}</p><h1>{hole.title}</h1></div><div className="portal-score"><span>Strokes<strong>{round.strokes}</strong></span><span>Par<strong>{hole.par}</strong></span><span>Best<strong>{progress.scores[hole.id]?.best ?? '—'}</strong></span></div></section>
      <div className="portal-stage">
        <SceneBoundary key={attempt}><Suspense fallback={<div className="portal-load" role="status">Setting up the green…</div>}><CourseScene key={attempt} hole={hole} mode="play" profile={PLAYER} topDown={topDown} cameraRotation={cameraRotation} onCameraRotation={setCameraRotation} centerToken={centerToken} reducedMotion={reducedMotion} paused={paused||!!dialog} inputBlocked={!!result} aim={numericAim && canShoot ? shot : undefined} onCancelAim={() => setNumericAim(false)} onReady={current => {sim.current = current; setReady(true); updateRound(current.state());}} onState={updateRound} onComplete={finish}/></Suspense></SceneBoundary>
        {paused && !result && !dialog && <div className="portal-stage-overlay"><div><h2>Take your time.</h2><button className="portal-primary" onClick={() => {unlockAudio(); setPaused(false);}}><Play size={18}/>Resume</button></div></div>}
        {result && <div className={"portal-stage-overlay"+(result.status==='holed'?' cup-result-reveal':'')} data-reduced-motion={reducedMotion} onAnimationEnd={event=>{if(event.target===event.currentTarget)finishButton.current?.focus({preventScroll:true});}}><section className="portal-result" aria-labelledby="portal-result-title"><p className="portal-eyebrow">{result.status === 'holed' ? 'In the cup' : 'A fresh start'}</p><h2 id="portal-result-title">{result.status === 'holed' ? result.strokes === 1 ? 'Hole in one!' : 'Nicely done.' : 'Try that line again.'}</h2><p>{result.status === 'holed' ? `${result.strokes} ${result.strokes === 1 ? 'stroke' : 'strokes'} · ${completed} / ${COURSES.length} greens complete` : 'This round reached the stroke limit. Your best scores are kept.'}</p>{result.penalties > 0 && <small>{result.penalties} {result.penalties === 1 ? 'penalty' : 'penalties'} included</small>}
          {result.status === 'holed' && index < COURSES.length - 1 ? <button ref={finishButton} className="portal-primary" onClick={() => begin(index + 1)}>Next green<ArrowRight size={18}/></button> : <button ref={finishButton} className="portal-primary" onClick={() => begin()}><RotateCcw size={18}/>{result.status === 'holed' ? 'Play again' : 'Try again'}</button>}
          {result.status === 'holed' && index === COURSES.length - 1 && <p>Every green explored. Pick a favorite and beat your best.</p>}
          <button className="portal-text-button" onClick={() => openDialog('courses')}>Choose a green</button>
        </section></div>}
        {numericAim && !blocked && <form className="portal-aim" onSubmit={event => {event.preventDefault(); shoot();}} aria-label="Aim controls"><div className="portal-aim-heading"><strong>Aim with numbers</strong><button type="button" onClick={() => setNumericAim(false)} aria-label="Close aim controls"><X size={18}/></button></div><div className="portal-aim-fields"><label>Angle (degrees)<input type="number" min={-180} max={180} step="any" value={angle} onChange={event => {setAngle(event.target.value); setShotError('');}}/></label><label>Power (%)<input type="number" min={2} max={100} step="any" value={power} onChange={event => {setPower(event.target.value); setShotError('');}}/></label></div><small>−90° points up the green; 0° points right. Camera rotation does not change these directions.</small>{shotError && <p role="alert">{shotError}</p>}<button className="portal-primary" disabled={!canShoot || !aimValid} type="submit">Shoot</button><button type="button" onClick={() => setNumericAim(false)}>Cancel shot</button></form>}
      </div>
      <div className="portal-play-tools" aria-label="Putting and camera controls"><button onClick={() => {setNumericAim(value => !value); setShotError('');}} disabled={!canShoot} aria-expanded={numericAim}><Target size={17}/>Aim controls</button><button onClick={() => {setNumericAim(false); setPaused(value => !value);}} disabled={!!result || !!dialog} aria-pressed={paused}>{paused ? <Play size={17}/> : <Pause size={17}/>}<span>{paused ? 'Resume' : 'Pause'}</span></button><button onClick={() => round.strokes ? openDialog('restart') : begin()}><RotateCcw size={17}/>Restart</button><span className="portal-tools-divider"/><button onClick={() => setCameraRotation(value => (value + 315) % 360)}><RotateCcw size={16}/><span>Rotate view left</span></button><button onClick={() => setCameraRotation(value => (value + 45) % 360)}><RotateCw size={16}/><span>Rotate view right</span></button><button onClick={() => setTopDown(value => !value)} aria-pressed={topDown}>Top-down</button><button onClick={() => setCenterToken(value => value + 1)}><Flag size={16}/>Find ball</button></div>
      <p className="portal-hint" role="status">{!ready ? 'Getting ready…' : round.status === 'rolling' ? 'Let it roll…' : result ? 'Your best completed scores are saved in this browser.' : index === 0 ? 'Drag back from the ball, then release to putt. More pull means more power.' : hint(hole)}</p>
    </>}
    {saveWarning && <p className="portal-save-warning" role="status">{saveWarning}</p>}
    {dialog === 'courses' && <PortalDialog title="Choose a green" onClose={() => setDialog(null)}><p>{completed} / {COURSES.length} complete. Clear a green to open the next.</p><div className="portal-course-list">{COURSES.map((course, i) => <button key={course.id} disabled={i > unlocked} onClick={() => begin(i)} aria-current={i === index ? 'true' : undefined}><span className="portal-course-number">{progress.scores[course.id] ? <Check size={17}/> : i + 1}</span><span><strong>{course.title}</strong><small>{i > unlocked ? 'Clear the previous green' : progress.scores[course.id] ? `Best ${progress.scores[course.id].best} · Par ${course.par}` : `Ready to play · Par ${course.par}`}</small></span><ArrowRight size={16}/></button>)}</div><p className="portal-local-note">Scores belong to this browser and this practice edition. Clearing browser data removes them. Unfinished rounds restart at the tee.</p></PortalDialog>}
    {dialog === 'restart' && <PortalDialog title="Restart this green?" onClose={() => setDialog(null)}><p>This round will start again at the tee. Completed best scores stay saved.</p><div className="portal-dialog-actions"><button onClick={() => setDialog(null)}>Keep playing</button><button className="portal-primary" onClick={() => begin()}>Restart green</button></div></PortalDialog>}
    {dialog === 'help' && <PortalDialog title="Find your touch" onClose={() => setDialog(null)}><ol className="portal-instructions"><li><strong>Pull back from the ball.</strong> Drag away from your target. A longer pull adds power.</li><li><strong>Release to putt.</strong> Try a gentle touch first. Bring your pointer to Cancel shot, or press Escape, to cancel.</li><li><strong>Find another angle.</strong> Rotate the view, try Top-down, or scroll/pinch to zoom. Use Find ball if you lose your place.</li><li><strong>Prefer buttons?</strong> Open Aim controls to enter an angle and power, then choose Shoot.</li></ol><p>Water and falls add a penalty. Each green allows 12 strokes. Finish the green to open the next; replay it anytime to improve your best.</p><p className="portal-local-note">Best scores are saved only in this browser. No account, online rankings, or cross-device saves. Unfinished rounds restart at the tee.</p><button className="portal-primary" onClick={() => setDialog(null)}><ArrowLeft size={17}/>{playing ? 'Back to the green' : 'Got it'}</button></PortalDialog>}
  </main>;
}
