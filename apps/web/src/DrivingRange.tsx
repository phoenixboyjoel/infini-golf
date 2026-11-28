import {CameraRotation} from './CameraRotation';
import {useEffect, useMemo, useRef, useState, type CSSProperties} from 'react';
import {ArrowLeft, Compass, Flag, Flower2, Layers, Pause, Play, RotateCcw, RotateCw, Share2, Target, X, ZoomIn, ZoomOut} from 'lucide-react';
import RangeScene from './RangeScene';
import {powerColor} from './aim';
import {RANGE_SHOTS, RANGE_LIMITS, RANGE_TARGETS, resolveShot, sampleFlight} from './range-model';
import {sound, unlockAudio} from './audio';
import {readRangeSave, emptyRangeSave, validRangeCommand, RANGE_SAVE_KEY, type RangeSave} from './range-save';
import './range-layout.css';

type Command = {angle: number; power: number};
type Shot = ReturnType<typeof resolveShot>;
type FlightFrame = ReturnType<typeof sampleFlight>;
type Props = {onBack: () => void; onShare: (score?: number) => void; blocked?: boolean; reducedMotion?: boolean; quality?: string; onUpdateSafe?: (safe: boolean) => void};
const SAVE_KEY = RANGE_SAVE_KEY;
const COLORS = ['#e4bb56', '#df897f', '#9a9bc6', '#e59450', '#c880a1'];
const total = (commands: Command[]) => commands.reduce((sum, command) => sum + resolveShot(command).score.points, 0);
const ringLabel = {miss: 'Open meadow', outer: 'Outer petals', middle: 'Lovely landing', center: 'Right in the heart!'};

const validCommand = validRangeCommand;
function readSave(): ReturnType<typeof readRangeSave> {
  try {return readRangeSave(localStorage);} catch {return {save: emptyRangeSave(), previous: null, notice: 'Saving is unavailable in this browser. You can still play.'};}
}

export default function DrivingRange({onBack, onShare, blocked = false, reducedMotion, quality, onUpdateSafe}: Props) {
  const [initial] = useState(readSave), [save, setSave] = useState(initial.save), [notice, setNotice] = useState(initial.notice), [storageWarning, setStorageWarning] = useState('');
  const [direction, setDirection] = useState(() => String(initial.save.round.pending?.angle ?? 0)), [power, setPower] = useState(() => String(initial.save.round.pending?.power ?? 55)), [aiming, setAiming] = useState(false), [selectedTarget, setSelectedTarget] = useState<string | undefined>();
  const [flight, setFlight] = useState<Shot | null>(() => initial.save.round.pending ? resolveShot(initial.save.round.pending) : null);
  const [frame, setFrame] = useState<FlightFrame | null>(() => initial.save.round.pending ? sampleFlight(resolveShot(initial.save.round.pending), 0) : null);
  const [paused, setPaused] = useState(!!initial.save.round.pending), [hidden, setHidden] = useState(document.hidden), [restart, setRestart] = useState(false);
  const [gentleMotion, setGentleMotion] = useState(() => reducedMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches);
  const savedSnapshot = useRef<RangeSave | null>(null);
  const elapsed = useRef(0), landed = useRef<Shot | null>(null), restartDialog = useRef<HTMLDialogElement>(null), resultButton = useRef<HTMLButtonElement>(null), workarea = useRef<HTMLDivElement>(null);
  const [alignWorkarea, setAlignWorkarea] = useState(0), [showControls, setShowControls] = useState(false);
  const [cameraRotation, setCameraRotation] = useState(0), [topDown, setTopDown] = useState(false), [zoom, setZoom] = useState(1), [centerToken, setCenterToken] = useState(0), [cancelToken, setCancelToken] = useState(0);
  const commands = save.round.commands, scores = useMemo(() => commands.map(resolveShot), [commands]);
  const score = scores.reduce((sum, shot) => sum + shot.score.points, 0), best = useMemo(() => total(save.best), [save.best]);
  const complete = commands.length >= RANGE_SHOTS && !flight, remaining = Math.max(0, RANGE_SHOTS - commands.length - (flight ? 1 : 0));
  const angle = Number(direction), strength = Number(power), valid = direction.trim() !== '' && power.trim() !== '' && Number.isFinite(angle) && Number.isFinite(strength) && angle >= RANGE_LIMITS.minAngle && angle <= RANGE_LIMITS.maxAngle && strength >= 0 && strength <= RANGE_LIMITS.maxPower;
  const preview = resolveShot(valid ? {angle, power: strength} : {angle: 0, power: 0});
  const busy = blocked || paused || hidden || restart || !!flight || complete;
  const lastShot = scores.at(-1), hit = lastShot && RANGE_TARGETS.find(target => target.id === lastShot.score.targetId);
  const shotNumber = Math.min(RANGE_SHOTS, commands.length + 1);
  const motionLabel = frame?.phase === 'roll' ? 'Rolling to a rest' : frame?.phase === 'bounce' ? 'A little bounce' : 'A little airtime';
  const updateSafe = !flight && !aiming && !blocked && !paused && !hidden && !restart && !storageWarning;

  useEffect(() => {try {localStorage.setItem(SAVE_KEY, JSON.stringify(save)); savedSnapshot.current = save;} catch {savedSnapshot.current = null; setStorageWarning('Saving is unavailable. You can play, but this round and best score will be lost when you leave or reload.');}}, [save]);
  useEffect(() => {onUpdateSafe?.(updateSafe && savedSnapshot.current === save); return () => onUpdateSafe?.(false);}, [onUpdateSafe, updateSafe, save]);
  useEffect(() => {if (reducedMotion !== undefined) setGentleMotion(reducedMotion);}, [reducedMotion]);
  useEffect(() => {const change = () => setHidden(document.hidden); document.addEventListener('visibilitychange', change); return () => document.removeEventListener('visibilitychange', change);}, []);
  useEffect(() => {if (restart) restartDialog.current?.showModal(); else restartDialog.current?.close();}, [restart]);
  useEffect(() => {if (complete) resultButton.current?.focus();}, [complete]);
  useEffect(() => {if (alignWorkarea && matchMedia('(max-width: 760px)').matches) workarea.current?.scrollIntoView({block: 'start', behavior: 'instant'});}, [alignWorkarea]);
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {if (event.key === 'Escape' && !blocked && !flight && !restart && !complete) {setCancelToken(value => value + 1); setAiming(false); setSelectedTarget(undefined); setNotice('Shot cancelled. Pull back from the ball when you are ready.');}};
    window.addEventListener('keydown', cancel); return () => window.removeEventListener('keydown', cancel);
  }, [blocked, flight, restart, complete]);
  useEffect(() => {
    if (!flight || paused || hidden || blocked || restart) return;
    let handle = 0, previous: number | undefined, cancelled = false;
    const finish = () => {
      if (cancelled || landed.current === flight) return;
      landed.current = flight;
      sound(flight.score.ring === 'center' ? 'cup' : 'land');
      setSave(current => {
        const next = [...current.round.commands, flight.command].slice(0, RANGE_SHOTS), finished = next.length === RANGE_SHOTS;
        return {...current, round: {commands: next}, ...(finished ? {last: next, best: current.best.length === 0 || total(next) > total(current.best) ? next : current.best} : {})};
      });
      setFlight(null); setFrame(null); setAiming(showControls); setNotice('');
    };
    const tick = (now: number) => {
      if (cancelled) return;
      const dt = previous === undefined ? 0 : Math.min((now - previous) / 1000, .05); previous = now;
      const elapsedBefore = elapsed.current;
      elapsed.current = gentleMotion ? flight.duration : Math.min(flight.duration, elapsed.current + dt * 1.8);
      const next = sampleFlight(flight, elapsed.current); if (!gentleMotion && flight.bounces.some(bounce => bounce.startTime > elapsedBefore && bounce.startTime <= elapsed.current)) sound('land'); setFrame(next);
      if (next.landed || next.progress >= 1) finish(); else handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => {cancelled = true; cancelAnimationFrame(handle);};
  }, [flight, paused, hidden, blocked, restart, gentleMotion, showControls]);

  function chooseDirection(value: string) {if (busy) return; setDirection(value); setAiming(true); setSelectedTarget(undefined); setNotice('');}
  function choosePower(value: string) {if (busy) return; setPower(value); setAiming(true); setNotice('');}
  function revealWorkarea() {if (matchMedia('(max-width: 760px)').matches) setAlignWorkarea(value => value + 1);}
  function aimAt(x: number, y: number, targetId?: string) {
    if (busy) return;
    const bearing = Math.atan2(x, Math.max(1, y)) * 180 / Math.PI;
    setDirection(String(Math.round(Math.max(RANGE_LIMITS.minAngle, Math.min(RANGE_LIMITS.maxAngle, bearing)) * 10) / 10)); setSelectedTarget(targetId); setAiming(true); setNotice('Direction set. Pull back from the ball, or open Aim controls to choose your power.'); revealWorkarea();
  }
  function shoot(command: Command) {
    if (busy || !validCommand(command)) return;
    const shot = resolveShot(command); if (!shot.valid) return;
    unlockAudio(); sound('shot'); revealWorkarea();
    elapsed.current = 0; setNotice(''); setDirection(String(command.angle)); setPower(String(command.power)); setSave(current => ({...current, round: {...current.round, pending: shot.command}})); setFlight(shot); setFrame(sampleFlight(shot, 0)); setAiming(false);
  }
  function swing() {
    if (busy || !valid || strength <= 0) return;
    if (!aiming) {setAiming(true); setNotice(''); return;}
    shoot({angle, power: strength});
  }
  function dragAim(command: Command) {if (busy) return; setDirection(String(command.angle)); setPower(String(command.power)); setAiming(true); setSelectedTarget(undefined); setNotice('');}
  function newRound() {if (blocked) return; setFlight(null); setFrame(null); elapsed.current = 0; setSave(current => ({...current, round: {commands: []}})); setPaused(false); setRestart(false); setAiming(showControls); setDirection('0'); setPower('55'); setCancelToken(value => value + 1); setSelectedTarget(undefined); setNotice('A fresh basket. Ten chances to find your favorite flower.');}
  function clearAim() {setAiming(false); setSelectedTarget(undefined); if (!flight) setNotice('Shot cancelled. Pull back from the ball when you are ready.');}
  function cancelAim() {setCancelToken(value => value + 1); clearAim();}

  return <main className={'play-page driving-range' + (gentleMotion ? ' is-reduced-motion' : '')} aria-label="Meadow Range">
    <header className="play-heading range-heading"><div><button className="text-button range-back" onClick={onBack}><ArrowLeft size={16}/>Back to play</button><h1>Meadow Range <span className="difficulty">Driver practice</span></h1><p>Room to let it fly. Ten balls, five targets, up to 335 meters.</p></div><div className="score-strip range-scoreboard" aria-label="Range score"><div><small>POINTS</small><strong data-testid="range-score">{score.toLocaleString()}</strong></div><div><small>BALLS LEFT</small><strong data-testid="range-balls">{remaining}<span> / {RANGE_SHOTS}</span></strong></div><div><small>BEST · THIS DEVICE</small><strong data-testid="range-best">{save.best.length ? best.toLocaleString() : '—'}</strong></div></div></header>
    <section className="range-target-picker" aria-label="Flower targets"><div className="range-target-heading"><h2>Pick your patch.</h2><p>Tap to aim · outer ×1 · middle ×2 · center ×3</p></div><div className="range-target-buttons">{RANGE_TARGETS.map((target,i)=><button key={target.id} onClick={()=>aimAt(target.x,target.y,target.id)} disabled={busy} aria-pressed={selectedTarget===target.id} style={{'--flower-color':COLORS[i]} as CSSProperties}><span className="range-flower-dot"><Flower2 size={21}/></span><span><strong>{target.name}</strong><small>{Math.round(Math.hypot(target.x,target.y))} m · up to {target.basePoints*3} pts</small></span></button>)}</div></section>
    <div className="range-game-layout" ref={workarea}>
      <div className="camera-view-bar"><div className="camera-hint">Pull back and release to drive. Points count where the ball stops. <span className="mouse-camera-hint">Right-click and drag to rotate, or </span>use Rotate view to look around.</div><CameraRotation value={cameraRotation} onChange={setCameraRotation} disabled={blocked}/></div>
      <section className="play-stage range-stage" aria-label="Meadow and targets" onKeyDown={event => {if (busy || (event.target as HTMLElement).closest('button,input')) return; if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter',' '].includes(event.key)) event.preventDefault(); const step=event.shiftKey?5:1; if(event.key==='ArrowLeft'||event.key==='ArrowRight') chooseDirection(String(Math.max(RANGE_LIMITS.minAngle,Math.min(RANGE_LIMITS.maxAngle,(Number(direction)||0)+(event.key==='ArrowRight'?step:-step))))); if(event.key==='ArrowUp'||event.key==='ArrowDown') choosePower(String(Math.max(0,Math.min(100,(Number(power)||0)+(event.key==='ArrowUp'?step:-step))))); if((event.key==='Enter'||event.key===' ')&&!event.repeat) swing();}}>
        <RangeScene command={{angle:valid?angle:0,power:valid?strength:0}} aiming={aiming && valid} flight={flight} frame={frame} scores={scores} blocked={blocked||paused||hidden||restart} complete={complete} cameraRotation={cameraRotation} onCameraRotation={setCameraRotation} topDown={topDown} zoom={zoom} centerToken={centerToken} cancelToken={cancelToken} reducedMotion={gentleMotion} quality={quality} onAim={dragAim} onShoot={shoot} onCancel={clearAim} onTarget={id=>{const target=RANGE_TARGETS.find(item=>item.id===id);if(target)aimAt(target.x,target.y,id);}}/>
        <div className="stage-caption"><span className="status-dot"/>{flight?motionLabel.toUpperCase():complete?'BASKET COMPLETE':paused?'PAUSED':'TAKE YOUR PLACE AT THE TEE'}</div>
        <div className="camera-tools" aria-label="Camera controls"><button className="icon-button range-view-toggle" aria-label={topDown?'Behind ball':'Overview'} title={topDown?'Behind ball':'Overview'} disabled={blocked} onClick={()=>setTopDown(value=>!value)}><Layers size={19}/><span>{topDown?'Behind ball':'Overview'}</span></button><button className="icon-button" aria-label="Zoom in" title="Zoom in" disabled={blocked||zoom>=1.8} onClick={()=>setZoom(value=>Math.min(1.8,value+.15))}><ZoomIn size={19}/></button><button className="icon-button" aria-label="Zoom out" title="Zoom out" disabled={blocked||zoom<=.7} onClick={()=>setZoom(value=>Math.max(.7,value-.15))}><ZoomOut size={19}/></button><button className="icon-button" aria-label="Find ball" title="Find ball" disabled={blocked} onClick={()=>setCenterToken(value=>value+1)}><Target size={18}/></button></div>
        <div className="course-credit"><Flower2 size={14}/>The wildflower meadow · driver</div><div className="stage-actions"><button onClick={()=>{unlockAudio();setPaused(value=>!value);}} disabled={blocked||complete||restart} aria-pressed={paused}>{paused?<Play size={16}/>:<Pause size={16}/>}<span>{paused?'Resume':'Pause'}</span></button><button className="range-share" onClick={()=>onShare(complete?score:undefined)}><Share2 size={16}/><span>Share range</span></button></div>
        {(paused || hidden) && !blocked && !restart && <div className="stage-overlay range-paused"><Pause size={23}/><h2>A little breather.</h2><p>{flight?'Your ball will carry on from here.':'The meadow can wait.'}</p><button onClick={()=>{unlockAudio();setPaused(false);}} disabled={hidden}><Play size={16}/>Resume range</button></div>}
      </section>
      {!complete && <div className="play-bottom range-play-bottom"><div className="lesson"><span className="lesson-icon"><Flag size={23}/></span><div><strong>{flight?motionLabel+'.':'A familiar pull. A little more flight.'}</strong><p>{flight? 'Ball '+shotNumber+' of '+RANGE_SHOTS : 'Pull back to set power. Release to swing. Esc cancels.'}</p></div></div><div className="range-power-summary" role="meter" aria-label="Driver power" aria-valuemin={0} aria-valuemax={100} aria-valuenow={aiming&&valid?strength:0}><span><small>POWER</small><strong>{aiming&&valid?Math.round(strength):0}%</strong></span><div><i style={{width:(aiming&&valid?strength:0)+'%',background:powerColor(strength/100)}}/></div></div><button className="range-cancel" data-range-cancel="true" onClick={cancelAim} disabled={busy||!aiming}><X size={15}/>Cancel aim</button><button className="aim-toggle" aria-expanded={showControls} aria-controls="range-aim-controls" onClick={()=>{setShowControls(value=>!value);if(!showControls&&!busy)setAiming(true);revealWorkarea();}}><Compass size={17}/>Aim controls</button></div>}
      {!complete && <div id="range-aim-controls" className="range-controls" aria-label="Driver controls" hidden={!showControls}><div className="range-control"><label htmlFor="range-direction">Direction <span><input id="range-direction" aria-label="Direction (degrees)" type="number" min={RANGE_LIMITS.minAngle} max={RANGE_LIMITS.maxAngle} step="0.1" value={direction} onChange={event=>chooseDirection(event.target.value)} disabled={busy}/>°</span></label><input aria-label="Direction slider" type="range" min={RANGE_LIMITS.minAngle} max={RANGE_LIMITS.maxAngle} step="0.1" value={Math.max(RANGE_LIMITS.minAngle,Math.min(RANGE_LIMITS.maxAngle,Number(direction)||0))} onChange={event=>chooseDirection(event.target.value)} disabled={busy}/></div><div className="range-control"><label htmlFor="range-power">Power <span><input id="range-power" aria-label="Power (%)" type="number" min={0} max={100} step="0.1" value={power} onChange={event=>choosePower(event.target.value)} disabled={busy}/>%</span></label><input aria-label="Power slider" type="range" min={0} max={100} step="0.1" value={Math.max(0,Math.min(100,Number(power)||0))} onChange={event=>choosePower(event.target.value)} disabled={busy}/></div><div className="range-carry"><small>{flight?motionLabel:'Estimated total'}</small><strong data-testid="range-carry">{Math.round(flight?(frame?.distance??0):preview.totalDistance)}<span> m</span></strong></div><button className="primary range-swing" onClick={swing} disabled={busy||!valid||strength<=0}>{flight?'In flight…':aiming?<><Flag size={17}/>Swing driver</>:<><Target size={17}/>Set aim</>}</button>{!valid&&<p className="range-input-error" role="alert">Use a direction from −50° to 50° and power from 0 to 100%.</p>}</div>}
    </div>
    {(storageWarning||notice)&&<p className={'range-notice '+(storageWarning?'range-warning':'')} role="status">{storageWarning||notice}</p>}
    {complete?<section className="range-finish" aria-labelledby="range-finish-heading"><span className="lesson-icon"><Flower2 size={27}/></span><div><p className="eyebrow">BASKET COMPLETE</p><h2 id="range-finish-heading">A lovely little round.</h2><p>{score>=best?'Your best on this device.':'Personal best: '+best.toLocaleString()+' on this device.'}</p></div><strong className="range-final-score">{score.toLocaleString()}<small>points</small></strong><div className="button-row"><button ref={resultButton} className="primary" onClick={newRound}><RotateCcw size={17}/>Another basket</button><button onClick={()=>onShare(score)}><Share2 size={17}/>Share score</button></div></section>:<div className="range-feedback" aria-live="polite" aria-atomic="true">{lastShot&&!flight?<div key={commands.length}><span className="range-points">+{lastShot.score.points}</span><span><strong>{ringLabel[lastShot.score.ring]}</strong><small>{hit?.name??'Open meadow'} · {Math.round(lastShot.totalDistance)} m total · {Math.round(lastShot.carry)} m carry{lastShot.score.ring==='miss'?' · Try a little closer to a target.':' · '+lastShot.score.distancePoints+' distance + '+lastShot.score.accuracyBonus+' accuracy'}</small></span></div>:<p>{flight?motionLabel+'…':'Let it roll into the rings. Points count when the ball stops.'}</p>}</div>}
    <div className="range-round-strip" aria-label="Shot scorecard">{Array.from({length:RANGE_SHOTS},(_,i)=><div key={i} className={i<commands.length?'is-scored':i===commands.length&&flight?'is-flying':''}><small>Ball {i+1}</small><strong>{scores[i]?.score.points??(i===commands.length&&flight?'…':'—')}</strong></div>)}</div>
    <div className="range-options"><label><input type="checkbox" checked={gentleMotion} onChange={event=>setGentleMotion(event.target.checked)} disabled={blocked}/>Reduced motion</label><button onClick={()=>setRestart(true)} disabled={blocked||complete||(!commands.length&&!flight)}><RotateCcw size={14}/>New basket</button></div>
    <p className="range-local-note">Just a little practice. Best scores and unfinished rounds stay on this device; they do not earn coins or enter a leaderboard.{save.last.length>0&&!complete?' Last basket: '+total(save.last).toLocaleString()+' points.':''}</p>
    {initial.previous && <details className="range-previous"><summary>Previous meadow record</summary><p>{initial.previous.best !== null ? 'Best completed basket: '+initial.previous.best.toLocaleString()+' points. ' : ''}{initial.previous.ballsUsed ? initial.previous.points.toLocaleString()+' points from '+initial.previous.ballsUsed+(initial.previous.ballsUsed === 1 ? ' settled ball' : ' settled balls')+' in your last basket. ' : ''}{initial.previous.pending ? 'One earlier shot was still moving and has not been scored. ' : ''}Kept with the original targets and scoring. This wider meadow has its own best.</p></details>}
    <dialog ref={restartDialog} className="range-restart-dialog" aria-labelledby="range-restart-title" onCancel={event=>{event.preventDefault();setRestart(false);}}><h2 id="range-restart-title">A fresh basket?</h2><p>Your current round will be replaced. Your completed best stays on this device.</p><div><button onClick={()=>setRestart(false)}>Keep playing</button><button className="primary" onClick={newRound}>Start new basket</button></div></dialog>
  </main>;
}
