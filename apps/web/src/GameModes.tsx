import {useEffect, useRef, useState} from 'react';
import {ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CalendarDays, Check, CheckCircle2, ChevronRight, Clock3, Compass, Copy, Flag, Gift, Hash, Leaf, Link, LoaderCircle, Map, Plus, RefreshCw, Route, Search, ShieldCheck, Sparkles, Target, Trophy, UserPlus, Users, Waves, Wind, X, Zap} from 'lucide-react';
import type {HoleSnapshot, PerkId, Profile} from '@infini-golf/shared';
import {api, post} from './api';
import {HoleThumb, Modal} from './components';
import './game-modes.css';

type Ref = {holeId: string; version: number};
export type Daily = {id: string; date: string; hole: HoleSnapshot | null; holeId: string | null; version: number | null; title: string; available: boolean; resetAt: string; archived: boolean; best: number | null; archive: {id: string; date: string; holeId: string | null; version: number | null; title: string; available: boolean}[]};
type Score = {stage: number; strokes: number; elapsedMs: number; completed: boolean | number};
type Participant = {id: string; name: string; status: string; scores: Score[]; nextHole: number; strokes: number; elapsedMs: number; finished: boolean; completed: boolean};
type Challenge = {token: string; title: string; creatorId: string; holes: Ref[]; participants: Participant[]; winnerId: string | null; status: string; expiresAt: string; url: string; joined: boolean; rules: string};
type Friends = {code: string; friends: {id: string; name: string; requester_id: string; recipient_id: string; status: string}[]; blocked: {blocked_id: string}[]};
type Expedition = {id: string; seed: number; stage: number; budget: number; status: 'choosing'|'playing'|'perk'|'won'|'lost'|'abandoned'; manifest: Ref[][]; selected?: Ref; perks: PerkId[]; offers: PerkId[]; history: (Ref & {strokes: number; penalties: number; completed: boolean})[]; rewarded: boolean; consumed: PerkId[]};
type Perk = {id: PerkId; name: string; description: string};
type ExpeditionList = {runs: Expedition[]; perks: Perk[]};
type Props = {view: 'daily'|'friends'|'expedition'; profile: Profile; onPlay: (hole: HoleSnapshot, context?: any) => void; onProfile: (p: Profile) => void; toast: (s: string) => void; initialToken?: string};
const getHole = (r: Ref) => api<HoleSnapshot>(`/holes/${encodeURIComponent(r.holeId)}?v=${r.version}`);
const dateLabel = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, {month: 'short', day: 'numeric', timeZone: 'UTC'});
const duration = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const statusLabel = (status: string) => ({choosing:'Choose your route', playing:'Ready to putt', perk:'Choose a perk', won:'Tour complete', lost:'Out of strokes', abandoned:'Retired'}[status] || status);
const safeError = (e: unknown) => e instanceof Error ? e.message : 'The clubhouse is unavailable. Please try again.';
const active = (r: Expedition) => !['won','lost','abandoned'].includes(r.status);

function PerkIcon({id}: {id: PerkId}) {
  const Icon = id === 'reserve' ? Plus : id === 'shield' ? Waves : id === 'power' ? Zap : id === 'ice-brake' ? Leaf : id === 'sand-saver' ? Wind : id === 'phase' ? Clock3 : id === 'mulligan' ? RefreshCw : Route;
  return <Icon size={23} aria-hidden="true"/>;
}

export function DailyView({daily, loading, busy, onPlay, onDate, onShare}: {daily: Daily; loading: boolean; busy: boolean; onPlay: Props['onPlay']; onDate: (date: string) => void; onShare: () => void}) {
  const hole = daily.available && daily.hole ? daily.hole : null;
  return <>
    <section className="gm-daily-hero">
      <div className="gm-daily-art">
        <div className="gm-calendar-tag"><CalendarDays size={18}/><span>{dateLabel(daily.date)}</span><small>{daily.date.slice(0,4)}</small></div>
        {hole ? <HoleThumb hole={hole}/> : <Flag size={76} strokeWidth={1} aria-hidden="true"/>}
        <span className="gm-daily-label">{!hole ? 'COURSE UNAVAILABLE' : daily.archived ? 'FROM THE ARCHIVE' : 'TODAY’S LITTLE GREEN'}</span>
      </div>
      <div className="gm-daily-copy">
        <span className="gm-eyebrow">{daily.archived ? 'ARCHIVE PRACTICE' : 'THE DAILY PUTT'} · {daily.date} UTC</span>
        <h2>{hole?.title || 'This green is unavailable.'}</h2>
        <p>{hole?.description || 'This course is no longer available. Choose another archive green or check back after the next daily reset.'}</p>
        <div className="gm-stat-row">
          {hole && <><div><span>PAR</span><strong>{hole.par}</strong></div><div><span>DIFFICULTY</span><strong className="gm-text-stat">{hole.difficulty}</strong></div></>}
          <div><span>YOUR DAILY BEST</span><strong>{daily.best ?? '—'}{daily.best !== null && <small> strokes</small>}</strong></div>
        </div>
        <button className="gm-primary" disabled={!hole || busy || loading} onClick={() => {if (hole) onPlay(hole, daily.archived ? {} : {dailyId: daily.id});}}><PlayIcon/>{!hole ? 'Course unavailable' : daily.archived ? 'Play archive practice' : daily.best === null ? 'Take today’s putt' : 'Try for a better score'}<ArrowRight size={18}/></button>
        {hole && <><p className="gm-fine-print">{daily.archived ? 'Archive practice uses ordinary hole rewards. It never earns today’s daily bonus.' : 'Your first verified daily clear earns the daily bonus. Replays can improve your best without duplicating it.'}</p><button className="gm-text-button" onClick={onShare}><Copy size={15}/> Share this daily</button></>}
      </div>
    </section>
    <div className="gm-daily-bottom">
      <section className="gm-note-card"><span className="gm-note-icon"><Clock3 size={23}/></span><div><h3>A small ritual. No rush.</h3><p>{daily.archived ? `Archive date: ${dateLabel(daily.date)}. Today’s bonus belongs to today’s hole.` : `Next green: ${new Date(daily.resetAt).toLocaleString(undefined, {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})} in your local time.`}</p><p>The server sets the day and records your score.</p></div></section>
      <section className="gm-archive"><div className="gm-section-heading"><h2>A few greens you missed.</h2>{daily.archived && <button onClick={() => onDate('')}>Back to today <ArrowRight size={14}/></button>}</div><div className="gm-archive-list">{daily.archive.map(a => <button key={a.id} className={daily.date === a.date ? 'is-selected' : ''} onClick={() => onDate(a.date)} disabled={loading || !a.available}><span>{dateLabel(a.date)}</span><strong>{a.available ? a.title : 'Unavailable course'}</strong><ChevronRight size={15}/></button>)}</div></section>
    </div>
  </>;
}

export default function GameModes({view, profile, onPlay, onProfile, toast, initialToken}: Props) {
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [daily, setDaily] = useState<Daily>(), [dailyDate, setDailyDate] = useState(new URLSearchParams(location.search).get('date') || '');
  const [challenges, setChallenges] = useState<Challenge[]>([]), [selected, setSelected] = useState<Challenge>();
  const [friends, setFriends] = useState<Friends>(), [friendCode, setFriendCode] = useState(''), [joinCode, setJoinCode] = useState('');
  const [friendPanel, setFriendPanel] = useState(false), [createOpen, setCreateOpen] = useState(false), [blockPlayer, setBlockPlayer] = useState<{id: string; name: string}>();
  const [catalog, setCatalog] = useState<HoleSnapshot[]>([]), [courseRefs, setCourseRefs] = useState<Ref[]>([]), [courseTitle, setCourseTitle] = useState('A friendly three'), [courseSearch, setCourseSearch] = useState('');
  const [challengeHoles, setChallengeHoles] = useState<HoleSnapshot[]>([]);
  const [expeditions, setExpeditions] = useState<ExpeditionList>({runs: [], perks: []}), [run, setRun] = useState<Expedition>(), [branchHoles, setBranchHoles] = useState<HoleSnapshot[]>([]);
  const [seed, setSeed] = useState(''), [retireOpen, setRetireOpen] = useState(false);
  const [copied, setCopied] = useState('');
  const loadNumber = useRef(0);

  async function load() {
    const number = ++loadNumber.current; setLoading(true); setError('');
    try {
      if (view === 'daily') {
        const value = await api<Daily>(`/daily${dailyDate ? `?date=${encodeURIComponent(dailyDate)}` : ''}`);
        if (number === loadNumber.current) setDaily(value);
      } else if (view === 'friends') {
        const results = await Promise.allSettled([api<Challenge[]>('/challenges'), api<Friends>('/friends'), api<HoleSnapshot[]>('/discover')]);
        if (number !== loadNumber.current) return;
        if (results[0].status === 'fulfilled') setChallenges(results[0].value); else throw results[0].reason;
        if (results[1].status === 'fulfilled') setFriends(results[1].value); else toast('Friend requests are unavailable. Challenge links still work.');
        if (results[2].status === 'fulfilled') {const holes = results[2].value; setCatalog(holes); setCourseRefs(prev => prev.length ? prev : holes.slice(0, 3).map(h => ({holeId: h.id, version: h.version})));} else toast('Course selection could not load. Refresh before creating a challenge.');
        if (selected) setSelected(await api<Challenge>(`/challenges/${encodeURIComponent(selected.token)}`));
        else if (initialToken) setSelected(await api<Challenge>(`/challenges/${encodeURIComponent(initialToken)}`));
      } else {
        const value = await api<ExpeditionList>('/expeditions');
        if (number !== loadNumber.current) return;
        setExpeditions(value); setRun(prev => value.runs.find(r => r.id === prev?.id) || value.runs.find(active) || value.runs[0]);
      }
    } catch (e) {if (number === loadNumber.current) setError(safeError(e));}
    finally {if (number === loadNumber.current) setLoading(false);}
  }
  useEffect(() => {void load(); return () => {loadNumber.current++;};}, [view, profile.id, dailyDate, initialToken]);
  useEffect(() => {
    let cancelled = false; setChallengeHoles([]);
    if (selected) Promise.all(selected.holes.map(getHole)).then(v => {if (!cancelled) setChallengeHoles(v);}).catch(e => {if (!cancelled) setError(safeError(e));});
    return () => {cancelled = true;};
  }, [selected?.token]);
  useEffect(() => {
    let cancelled = false; setBranchHoles([]);
    if (run && ['choosing','playing'].includes(run.status)) {
      const refs = run.status === 'playing' && run.selected ? [run.selected] : run.manifest[run.stage] || [];
      Promise.all(refs.map(getHole)).then(v => {if (!cancelled) setBranchHoles(v);}).catch(e => {if (!cancelled) setError(safeError(e));});
    }
    return () => {cancelled = true;};
  }, [run?.id, run?.stage, run?.status]);

  async function perform(fn: () => Promise<void>) {if (busy) return; setBusy(true); setError(''); try {await fn();} catch (e) {setError(safeError(e));} finally {setBusy(false);}}
  function copy(text: string, notice = 'Link copied') {
    if (!navigator.clipboard) {setCopied(`Copy this: ${text}`); return;}
    void navigator.clipboard.writeText(text).then(() => {setCopied(notice); toast(notice);}).catch(() => setCopied(`Copy this: ${text}`));
  }
  function updateChallenge(c: Challenge) {setSelected(c); setChallenges(v => [c, ...v.filter(x => x.token !== c.token)]);}
  async function joinInvitation() {
    let token = joinCode.trim();
    if (token.includes('/')) {try {const url = new URL(token, location.origin); token = url.pathname.split('/challenge/')[1]?.split('/')[0] || '';} catch {throw Error('Paste an infini.golf challenge link or its invitation code.');}}
    if (!/^[a-zA-Z0-9_-]{8,100}$/.test(token)) throw Error('Paste a complete challenge link or invitation code.');
    setSelected(await api<Challenge>(`/challenges/${encodeURIComponent(token)}`)); setJoinCode('');
  }
  async function createChallenge() {
    if (!courseRefs.length) throw Error('Choose at least one hole for your challenge.');
    const c = await post<Challenge>('/challenges', {title: courseTitle.trim() || 'A friendly round', holes: courseRefs});
    updateChallenge(c); setCreateOpen(false); setCopied(''); toast('Challenge created. Copy its private invitation link.');
  }
  async function playChallenge() {
    if (!selected) return;
    const fresh = await api<Challenge>(`/challenges/${selected.token}`); updateChallenge(fresh);
    const player = fresh.participants.find(p => p.id === profile.id);
    if (!fresh.joined || !player) throw Error('Accept this invitation before playing.');
    if (fresh.status !== 'open') throw Error('This challenge has expired. Create a rematch to play again.');
    if (player.finished) throw Error('Your scorecard is complete. Invite a friend or start a rematch.');
    const next = fresh.holes[player.nextHole];
    if (!next) throw Error('There are no more holes on this scorecard.');
    onPlay(await getHole(next), {challengeToken: fresh.token});
  }
  function reorder(index: number, delta: number) {const other = index + delta; if (other < 0 || other >= courseRefs.length) return; setCourseRefs(v => {const result = [...v]; [result[index],result[other]] = [result[other],result[index]]; return result;});}
  async function refreshFriends() {setFriends(await api<Friends>('/friends'));}
  function updateRun(value: Expedition) {setRun(value); setExpeditions(v => ({...v, runs: [value, ...v.runs.filter(r => r.id !== value.id)]}));}
  async function startRun() {
    const number = seed ? Number(seed) : undefined;
    if (number !== undefined && (!Number.isInteger(number) || number < 1 || number > 2147483647)) throw Error('Use a seed between 1 and 2,147,483,647, or leave it blank.');
    updateRun(await post<Expedition>('/expeditions', number ? {seed: number} : {}));
  }
  async function playRun(value: Expedition) {
    const fresh = await api<Expedition>(`/expeditions/${value.id}`); updateRun(fresh);
    if (fresh.status !== 'playing' || !fresh.selected) throw Error('Choose your next hole or perk first.');
    onPlay(await getHole(fresh.selected), {expeditionId: fresh.id, strokeBudget: fresh.budget, simOptions: {seed: fresh.seed, perks: fresh.perks.filter(p => !fresh.consumed.includes(p))}});
  }
  async function chooseBranch(index: number) {
    if (!run) return;
    const value = await post<Expedition>(`/expeditions/${run.id}/choose`, {choice: index}); updateRun(value); await playRun(value);
  }
  const self = selected?.participants.find(p => p.id === profile.id);
  const winner = selected?.participants.find(p => p.id === selected.winnerId);
  const perkById = (id: PerkId) => expeditions.perks.find(p => p.id === id);

  return <main className={`game-modes gm-${view}`}>
    <div className="gm-heading"><div><span className="gm-eyebrow">{view === 'daily' ? 'ONE GREEN. ONE LITTLE DAILY RITUAL.' : view === 'friends' ? 'FRIEND.GOLF · YOUR TURN, THEIR TURN.' : 'FIVE HOLES. TWENTY STROKES. YOUR PATH.'}</span><h1>{view === 'daily' ? 'A fresh little challenge.' : view === 'friends' ? 'Better with a little company.' : 'Take the scenic route.'}</h1><p>{view === 'daily' ? 'The same hole for everyone. A new one at midnight UTC.' : view === 'friends' ? 'Share a course, take your turn, and let the scorecard do the talking.' : 'Pick a green, pocket a perk, and make every stroke count.'}</p></div><button className="gm-icon" onClick={() => void load()} disabled={loading || busy} aria-label="Refresh game mode"><RefreshCw size={19}/></button></div>
    {error && <div className="gm-alert" role="alert"><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss error"><X size={17}/></button></div>}
    {loading && <div className="gm-loading" role="status"><LoaderCircle className="gm-spin" size={22}/>Opening the clubhouse…</div>}

    {view === 'daily' && daily && <DailyView daily={daily} loading={loading} busy={busy} onPlay={onPlay} onDate={setDailyDate} onShare={() => copy(new URL(`/daily?date=${daily.date}`, location.origin).href, 'Daily link copied')}/>}
    {view === 'friends' && <>
      <div className="gm-friend-actions"><button className="gm-primary" onClick={() => setCreateOpen(true)} disabled={!catalog.length || busy}><Plus size={18}/>New challenge</button><form className="gm-invitation-form" onSubmit={e => {e.preventDefault(); void perform(joinInvitation);}}><Link size={17}/><input aria-label="Challenge invitation link or code" placeholder="Paste a challenge link…" value={joinCode} onChange={e => setJoinCode(e.target.value)}/><button type="submit" disabled={!joinCode.trim() || busy}>Open<ArrowRight size={16}/></button></form><button onClick={() => setFriendPanel(true)}><UserPlus size={17}/>My friends{friends && friends.friends.filter(f => f.status === 'pending' && f.recipient_id === profile.id).length > 0 && <span className="gm-count">{friends.friends.filter(f => f.status === 'pending' && f.recipient_id === profile.id).length}</span>}</button></div>
      {selected ? <section className="gm-scorecard"><div className="gm-scorecard-heading"><div><button className="gm-text-button" onClick={() => setSelected(undefined)}><ArrowLeft size={14}/>All challenges</button><span className="gm-eyebrow">{selected.status === 'expired' ? 'INVITATION EXPIRED' : 'A PRIVATE LITTLE COMPETITION'} · {selected.holes.length} HOLES</span><h2>{selected.title}</h2><p>{selected.rules}</p></div><span className="gm-scorecard-emblem"><Users size={35}/></span></div>
        <div className="gm-course-strip">{selected.holes.map((ref,i) => <div key={`${i}-${ref.holeId}`}><span>{String(i+1).padStart(2,'0')}</span>{challengeHoles[i] && <HoleThumb hole={challengeHoles[i]}/>}<strong>{challengeHoles[i]?.title || ref.holeId.replaceAll('-',' ')}</strong><small>v{ref.version}{challengeHoles[i] ? ` · Par ${challengeHoles[i].par}` : ''}</small></div>)}</div>
        {winner && <div className="gm-winner"><Trophy size={23}/><span><strong>{winner.id === profile.id ? 'You take this round.' : `${winner.name} takes the round.`}</strong> {winner.strokes} strokes · {duration(winner.elapsedMs)} connected time</span></div>}
        <div className="gm-table-scroll"><table><caption>Live scorecard for {selected.title}</caption><thead><tr><th scope="col">GOLFER</th>{selected.holes.map((_,i) => <th scope="col" key={i}>HOLE {i+1}</th>)}<th scope="col">TOTAL</th><th scope="col">TIME</th></tr></thead><tbody>{selected.participants.map(p => <tr key={p.id} className={p.id === profile.id ? 'is-you' : ''}><th scope="row"><span className="gm-player-dot">{p.name.slice(0,1).toUpperCase()}</span><span>{p.name}{p.id === profile.id && <small>YOU</small>}<small className="gm-member-state">{p.status === 'declined' ? 'Declined' : p.finished ? p.completed ? 'Finished' : 'Finished · DNF' : `${p.nextHole}/${selected.holes.length} played`}</small></span></th>{selected.holes.map((_,i) => {const score = p.scores.find(s => s.stage === i); return <td key={i}>{score ? score.completed ? <strong>{score.strokes}</strong> : <span className="gm-dnf">DNF</span> : <span className="gm-pending-score">—</span>}</td>;})}<td><strong>{p.scores.length ? p.completed ? p.strokes : 'DNF' : '—'}</strong>{!p.finished && p.scores.length > 0 && <small>so far</small>}</td><td>{p.scores.length ? duration(p.elapsedMs) : '—'}<small>connected</small></td></tr>)}</tbody></table></div>
        <div className="gm-scorecard-bottom"><div><p><ShieldCheck size={14}/> Same frozen holes. Server-verified strokes.</p><small>Invitation expires {new Date(selected.expiresAt).toLocaleDateString()}.</small></div><div className="gm-buttons">{!selected.joined && selected.status === 'open' ? <><button className="gm-primary" disabled={busy || self?.status === 'declined'} onClick={() => void perform(async () => updateChallenge(await post<Challenge>(`/challenges/${selected.token}/accept`)))}><Check size={18}/>{self?.status === 'declined' ? 'Invitation declined' : 'Accept & join'}</button>{self?.status !== 'declined' && <button disabled={busy} onClick={() => void perform(async () => {await post(`/challenges/${selected.token}/decline`); setSelected(undefined); await load(); toast('Invitation declined.');})}>Decline</button>}</> : selected.joined && !self?.finished && selected.status === 'open' ? <button className="gm-primary" disabled={busy} onClick={() => void perform(playChallenge)}><Flag size={18}/>Play hole {(self?.nextHole || 0)+1}</button> : selected.joined ? <button className="gm-primary" disabled={busy} onClick={() => void perform(async () => {updateChallenge(await post<Challenge>(`/challenges/${selected.token}/rematch`)); toast('Rematch created. Share the new invitation.');})}><RefreshCw size={17}/>Create rematch</button> : null}<button onClick={() => copy(new URL(`/challenge/${selected.token}`, location.origin).href, 'Private invitation copied')}><Copy size={16}/>Copy invitation</button></div></div>
        {selected.participants.filter(p => p.status === 'accepted').length < 2 && <div className="gm-awaiting"><Users size={17}/>Your scorecard is waiting for company. Copy the invitation and send it yourself.</div>}
      </section> : <div className="gm-challenge-list">{challenges.length ? challenges.map(c => {const player = c.participants.find(p => p.id === profile.id); return <button className="gm-challenge-card" key={c.token} onClick={() => {setSelected(c); setCopied('');}}><span className="gm-card-symbol"><Flag size={25}/></span><div><span className="gm-eyebrow">{c.holes.length} HOLES · {c.participants.filter(p => p.status === 'accepted').length} GOLFERS</span><h2>{c.title}</h2><p>{c.status === 'expired' ? 'Expired · start a rematch' : player?.finished ? 'Your round is complete' : player?.nextHole ? `${player.nextHole}/${c.holes.length} holes played · continue your round` : 'A fresh scorecard, ready to play'}</p></div><ArrowRight size={21}/></button>;}) : !loading && <section className="gm-empty"><Users size={42}/><h2>A friendly rivalry starts here.</h2><p>Choose a few holes and copy a private invitation. Your friends can take their turn whenever they're ready.</p><button className="gm-primary" disabled={!catalog.length} onClick={() => setCreateOpen(true)}><Plus size={17}/>Make your first challenge</button></section>}</div>}
      <p className="gm-fine-print gm-friend-note">Invitations are private links, for up to 8 golfers and 1–9 ordered holes. No external messages are sent by infini.golf. Local links work while this server is reachable.</p>
    </>}

    {view === 'expedition' && <>
      {!run ? !loading && <section className="gm-expedition-intro"><div className="gm-expedition-illustration"><Map size={100} strokeWidth={1}/><span><Flag size={38}/></span><i><Leaf size={25}/></i></div><div><span className="gm-eyebrow">THE POCKET TOUR</span><h2>Five greens.<br/>One lovely detour.</h2><p>Start with 20 strokes. Choose one of two holes at every fork. Between holes, pick a perk that changes your next putt.</p><div className="gm-tour-rules"><span><Route size={19}/>5 branching stages</span><span><Target size={19}/>A shared stroke budget</span><span><Sparkles size={19}/>Perks last for this run</span></div><button className="gm-primary" disabled={busy} onClick={() => void perform(startRun)}><Compass size={18}/>Start an expedition<ArrowRight size={18}/></button><label className="gm-seed">Optional seed<input aria-label="Expedition seed" type="number" min="1" max="2147483647" placeholder="Let the course surprise me" value={seed} onChange={e => setSeed(e.target.value)}/></label></div></section> : <>
        <section className="gm-tour-header"><div className="gm-tour-brand"><span><Compass size={29}/></span><div><span className="gm-eyebrow">THE POCKET TOUR · SEED {run.seed}</span><h2>{statusLabel(run.status)}</h2></div></div><div className="gm-tour-stats"><div><small>STAGE</small><strong>{Math.min(run.stage+1,run.manifest.length)}<span> / {run.manifest.length}</span></strong></div><div className={run.budget < 5 ? 'gm-low-budget' : ''}><small>STROKES LEFT</small><strong>{Math.max(0,run.budget)}</strong></div></div></section>
        <div className="gm-tour-progress" aria-label={`Completed ${run.history.length} of ${run.manifest.length} stages`}>{run.manifest.map((_,i) => <div key={i} className={i < run.history.length ? 'is-done' : i === run.stage ? 'is-current' : ''}><span>{i < run.history.length ? <Check size={15}/> : i+1}</span><small>{i < run.history.length ? `${run.history[i].strokes} strokes` : i === run.stage ? 'You are here' : 'A little further'}</small></div>)}</div>
        {run.status === 'choosing' && <section className="gm-branch-section"><div className="gm-section-heading"><div><h2>Which way feels good?</h2><p>Pick your next green. This choice commits the route for this stage.</p></div><Route size={28}/></div><div className="gm-branch-grid">{branchHoles.map((h,i) => <article className="gm-branch" key={`${i}-${h.id}`}><div className={`gm-branch-art ${h.theme}`}><span>PATH {i === 0 ? 'A' : 'B'}</span><HoleThumb hole={h}/></div><div className="gm-branch-copy"><span className="gm-eyebrow">PAR {h.par} · {h.difficulty.toUpperCase()}</span><h3>{h.title}</h3><p>{h.description}</p><button className="gm-primary" disabled={busy} onClick={() => void perform(() => chooseBranch(i))}>Take this path<ArrowRight size={17}/></button></div></article>)}</div>{!branchHoles.length && !error && <p className="gm-loading">Unfolding your next map…</p>}</section>}
        {run.status === 'playing' && <section className="gm-resume-card">{branchHoles[0] && <HoleThumb hole={branchHoles[0]}/>}<div><span className="gm-eyebrow">YOUR CHOSEN GREEN</span><h2>{branchHoles[0]?.title || run.selected?.holeId.replaceAll('-',' ')}</h2><p>This route is saved. Finish the hole to spend its strokes from your expedition budget.</p><button className="gm-primary" disabled={busy} onClick={() => void perform(() => playRun(run))}><Flag size={18}/>Play this stage</button></div></section>}
        {run.status === 'perk' && <section className="gm-perk-section"><span className="gm-reward-symbol"><Gift size={30}/></span><span className="gm-eyebrow">A LITTLE SOMETHING FOR THE ROAD</span><h2>Pick your next advantage.</h2><p>Choose one. It only changes this expedition.</p><div className="gm-perk-grid">{run.offers.map(id => <button key={id} className="gm-perk-option" disabled={busy} onClick={() => void perform(async () => updateRun(await post<Expedition>(`/expeditions/${run.id}/perk`, {perk: id})))}><span><PerkIcon id={id}/></span><h3>{perkById(id)?.name || id}</h3><p>{perkById(id)?.description}</p><strong>Take this perk<ArrowRight size={15}/></strong></button>)}</div></section>}
        {!active(run) && <section className={`gm-tour-finish ${run.status}`}><span>{run.status === 'won' ? <Trophy size={40}/> : <Compass size={40}/>}</span><span className="gm-eyebrow">{run.status === 'won' ? 'A WHOLE LITTLE ADVENTURE' : 'EVERY DETOUR TEACHES YOU SOMETHING'}</span><h2>{run.status === 'won' ? 'Five greens. All yours.' : run.status === 'lost' ? 'The pocket is empty.' : 'A tour for another day.'}</h2><p>{run.status === 'won' ? `${run.history.length} holes completed with ${Math.max(0,run.budget)} strokes to spare.` : run.status === 'lost' ? 'Your stroke budget ran out. A new route and a fresh putter are waiting.' : 'This expedition was retired. Your collection and other runs are safe.'}</p>{run.rewarded && <p className="gm-reward-recorded"><CheckCircle2 size={16}/>Run rewards recorded in your collection.</p>}<button className="gm-primary" disabled={busy} onClick={() => void perform(async () => {setSeed(''); updateRun(await post<Expedition>('/expeditions')); onProfile(await api<Profile>('/collection'));})}><RefreshCw size={18}/>A new little adventure</button></section>}
        {run.perks.length > 0 && <section className="gm-pocket"><h3><Sparkles size={18}/>In your pocket</h3><div>{run.perks.map((id,i) => <span key={`${id}-${i}`} className={run.consumed.includes(id) ? 'is-consumed' : ''} title={perkById(id)?.description}><PerkIcon id={id}/>{perkById(id)?.name || id}{run.consumed.includes(id) && <small>Used</small>}</span>)}</div><p>Perks never carry into ordinary play or creator verification.</p></section>}
        {run.history.length > 0 && <details className="gm-run-history"><summary>Your journey so far · {run.history.length} greens</summary><ol>{run.history.map((h,i) => <li key={`${i}-${h.holeId}`}><span>{catalog.find(c => c.id === h.holeId)?.title || h.holeId.split('-').map(w => w[0].toUpperCase()+w.slice(1)).join(' ')}</span><strong>{h.completed ? `${h.strokes} strokes` : 'DNF'}</strong>{h.penalties > 0 && <small>{h.penalties} penalties</small>}</li>)}</ol></details>}
        <div className="gm-run-footer"><span><Hash size={14}/>Seed {run.seed} · saved to your profile</span>{active(run) && <button className="gm-text-button" onClick={() => setRetireOpen(true)}>Retire this run</button>}</div>
      </>}
      {expeditions.runs.length > 1 && <section className="gm-past-runs"><h2>Your other little tours</h2><div>{expeditions.runs.filter(r => r.id !== run?.id).map(r => <button key={r.id} disabled={busy} onClick={() => void perform(async () => setRun(await api<Expedition>(`/expeditions/${r.id}`)))}><Compass size={21}/><span><strong>Seed {r.seed}</strong><small>{statusLabel(r.status)} · {r.history.length}/5 holes · {Math.max(0,r.budget)} strokes left</small></span><ArrowRight size={17}/></button>)}</div></section>}
    </>}
    {copied && <p className="gm-copy-notice" role="status">{copied}</p>}

    {createOpen && <Modal title="Make a little friendly challenge." onClose={() => setCreateOpen(false)} wide><div className="gm-challenge-creator"><p>Choose 1–9 holes in order. The invitation freezes these exact versions.</p><label>Challenge name<input maxLength={60} value={courseTitle} onChange={e => setCourseTitle(e.target.value)}/></label><div className="gm-creator-columns"><section><h3>Your course · {courseRefs.length}/9</h3><ol className="gm-chosen-holes">{courseRefs.map((r,i) => <li key={`${i}-${r.holeId}`}><span>{i+1}</span><strong>{catalog.find(h => h.id === r.holeId)?.title || r.holeId}</strong><button disabled={i === 0} aria-label={`Move hole ${i+1} earlier`} onClick={() => reorder(i,-1)}><ArrowUp size={14}/></button><button disabled={i === courseRefs.length-1} aria-label={`Move hole ${i+1} later`} onClick={() => reorder(i,1)}><ArrowDown size={14}/></button><button aria-label={`Remove hole ${i+1}`} onClick={() => setCourseRefs(v => v.filter((_,j) => i !== j))}><X size={14}/></button></li>)}</ol>{!courseRefs.length && <p className="gm-empty-course">Pick a green from the list to get started.</p>}</section><section><label className="gm-course-search"><Search size={16}/><input type="search" aria-label="Search challenge holes" placeholder="Find a green…" value={courseSearch} onChange={e => setCourseSearch(e.target.value)}/></label><div className="gm-available-holes">{catalog.filter(h => h.title.toLowerCase().includes(courseSearch.toLowerCase())).map(h => <button key={`${h.id}-${h.version}`} disabled={courseRefs.length >= 9} onClick={() => setCourseRefs(v => [...v,{holeId:h.id,version:h.version}])}><HoleThumb hole={h}/><span><strong>{h.title}</strong><small>Par {h.par} · {h.difficulty}</small></span><Plus size={17}/></button>)}</div></section></div><button className="gm-primary" disabled={busy || !courseRefs.length} onClick={() => void perform(createChallenge)}><Users size={18}/>{busy ? 'Creating…' : 'Create private invitation'}</button>{error && <p className="gm-dialog-error" role="alert">{error}</p>}</div></Modal>}
    {friendPanel && <Modal title="A few friendly faces." onClose={() => setFriendPanel(false)}><div className="gm-friends-panel"><p>Share your code or add someone who already plays on this server.</p><label>Your friend code<div className="gm-your-code"><input readOnly value={friends?.code || profile.id} onFocus={e => e.target.select()}/><button aria-label="Copy friend code" onClick={() => copy(friends?.code || profile.id,'Friend code copied')}><Copy size={17}/></button></div></label><form onSubmit={e => {e.preventDefault(); void perform(async () => {await post('/friends',{friendCode:friendCode.trim()});setFriendCode('');await refreshFriends();toast('Friend request saved. They can accept from My friends.');});}}><label>Their friend code<input value={friendCode} onChange={e => setFriendCode(e.target.value)} placeholder="Paste their code" maxLength={100}/></label><button className="gm-primary" type="submit" disabled={!friendCode.trim() || busy}><UserPlus size={17}/>Add friend</button></form><div className="gm-friend-list">{friends?.friends.length ? friends.friends.map(f => <div key={`${f.requester_id}-${f.recipient_id}`}><span className="gm-player-dot">{f.name.slice(0,1)}</span><span><strong>{f.name}</strong><small>{f.status === 'accepted' ? 'Friends' : f.recipient_id === profile.id ? 'Wants to be friends' : 'Request waiting for them'}</small></span>{f.status === 'pending' && f.recipient_id === profile.id && <button disabled={busy} onClick={() => void perform(async () => {await post(`/friends/${encodeURIComponent(f.id)}/accept`);await refreshFriends();})}><Check size={16}/>Accept</button>}<button className="gm-text-button" onClick={() => {setFriendPanel(false);setBlockPlayer({id:f.id,name:f.name});}}>Block</button></div>) : <p>No friends added yet. Challenge links work without adding a friend.</p>}</div>{friends && friends.blocked.length > 0 && <p className="gm-fine-print">{friends.blocked.length} blocked {friends.blocked.length === 1 ? 'player' : 'players'}.</p>}{error && <p className="gm-dialog-error" role="alert">{error}</p>}{copied && <p className="gm-copy-notice" role="status">{copied}</p>}</div></Modal>}
    {blockPlayer && <Modal title={`Block ${blockPlayer.name}?`} onClose={() => setBlockPlayer(undefined)}><div className="gm-confirm"><p>The friend connection will be removed, and invitations between you will be unavailable.</p><div className="gm-buttons"><button className="gm-primary" disabled={busy} onClick={() => void perform(async () => {await post('/blocks',{userId:blockPlayer.id});setBlockPlayer(undefined);await refreshFriends();await load();toast('Player blocked.');})}>Block player</button><button onClick={() => setBlockPlayer(undefined)}>Keep connection</button></div>{error && <p role="alert">{error}</p>}</div></Modal>}
    {retireOpen && run && <Modal title="Leave this little tour here?" onClose={() => setRetireOpen(false)}><div className="gm-confirm"><p>This ends the expedition. Your earned collection stays with you. You can start a fresh route next.</p><div className="gm-buttons"><button className="gm-primary" disabled={busy} onClick={() => void perform(async () => {updateRun(await post<Expedition>(`/expeditions/${run.id}/abandon`));setRetireOpen(false);})}>Retire expedition</button><button onClick={() => setRetireOpen(false)}>Keep exploring</button></div></div></Modal>}
  </main>;
}
function PlayIcon() {return <Flag size={18} aria-hidden="true"/>;}

