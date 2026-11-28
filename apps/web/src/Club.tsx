import {useEffect, useRef, useState, type FormEvent, type MutableRefObject, type ReactNode} from 'react';
import {ArrowDown, ArrowLeft, ExternalLink, Flower2, Flag, MessageCircle, RefreshCw, Send, Share2, Trash2, Users, VolumeX, X} from 'lucide-react';
import type {ClubFeed, ClubMessage, ClubReportReason, Profile} from '@infini-golf/shared';
import {api} from './api';
import {parseClubMessage} from './club-links';
import './club.css';

type Props = {profile?: Profile; onAccount: (mode: 'signin' | 'signup') => void; onBack: () => void; onShare: () => void; blocked?: boolean; invitation?: {id: string; message: string}; onDismissInvitation?: () => void};
type Dialog = {kind: 'report' | 'remove'; message: ClubMessage};
const reasons: {value: ClubReportReason; label: string}[] = [{value: 'spam', label: 'Spam'}, {value: 'harassment', label: 'Harassment'}, {value: 'unsafe', label: 'Unsafe content'}, {value: 'other', label: 'Other'}];
function errorText(error: unknown) {const value = error as {status?: number; message?: string}; if (value.status === 429) return 'A little too quickly. Please wait a moment, then try again.'; if (value.status === 401) return 'Your session has changed. Sign in again to continue.'; if (value.status === 403) return value.message || 'This action is not available for your account.'; if (!value.status || value.status >= 500) return 'The Club could not be reached. Check your connection and try again.'; return value.message || 'That action could not be completed.';}
function time(value: string) {const date = new Date(value); return Number.isFinite(date.getTime()) ? date.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}) : '';}
function dateTime(value: string) {const date = new Date(value); return Number.isFinite(date.getTime()) ? date.toLocaleString([], {dateStyle: 'medium', timeStyle: 'short'}) : value;}
function unique(messages: ClubMessage[]) {return [...new Map(messages.map(message => [message.id, message])).values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)).slice(-80);}
function changedAccount(error: unknown) {const value = error as {status?: number; message?: string}; return value.status === 401 || (value.status === 409 && value.message?.includes('Your account changed'));}

function ClubDialog({title, children, onClose, busy}: {title: string; children: ReactNode; onClose: () => void; busy: boolean}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {const dialog = ref.current; dialog?.showModal(); return () => dialog?.close();}, []);
  return <dialog className="club-dialog" ref={ref} aria-labelledby="club-dialog-title" onCancel={event => {event.preventDefault(); if (!busy) onClose();}}><header><h2 id="club-dialog-title">{title}</h2><button aria-label="Close" onClick={onClose} disabled={busy}><X size={19}/></button></header>{children}</dialog>;
}

export default function Club(props: Props) {
  const identity = useRef(props.profile?.id); identity.current = props.profile?.id;
  return <Lounge key={`${props.profile?.id ?? 'unavailable'}:${props.profile?.isGuest ?? true}`} {...props} currentIdentity={identity}/>;
}

function Lounge({profile, onAccount, onBack, onShare, blocked = false, invitation, onDismissInvitation, currentIdentity}: Props & {currentIdentity: MutableRefObject<string | undefined>}) {
  const [feed, setFeed] = useState<ClubFeed>(), [loading, setLoading] = useState(true), [feedError, setFeedError] = useState('');
  const [visible, setVisible] = useState(!document.hidden), [online, setOnline] = useState(navigator.onLine);
  const [message, setMessage] = useState(''), [sending, setSending] = useState(false), [working, setWorking] = useState(false), [actionError, setActionError] = useState(''), [success, setSuccess] = useState('');
  const [uncertain, setUncertain] = useState(false), [dialog, setDialog] = useState<Dialog | null>(null), [reason, setReason] = useState<ClubReportReason>('spam'), [newMessages, setNewMessages] = useState(0);
  const [accountChanged, setAccountChanged] = useState(false), [announcement, setAnnouncement] = useState(''), [artOpen, setArtOpen] = useState(false);
  const [dismissedInvitation, setDismissedInvitation] = useState<string>();
  const consumedInvitation = useRef<string | undefined>(undefined);
  const identityChanged = useRef(false);
  const mounted = useRef(true), busy = useRef(false), sequence = useRef(0), feedRequest = useRef<AbortController | null>(null), actionRequest = useRef<AbortController | null>(null);
  const currentFeed = useRef<ClubFeed | undefined>(undefined), refresh = useRef<() => void>(() => {}), presenceAt = useRef(0), present = useRef(false), presenceRequest = useRef<AbortController | null>(null);
  const viewport = useRef<HTMLDivElement>(null), nearBottom = useRef(true), followNew = useRef(false), composer = useRef<HTMLTextAreaElement>(null), problem = useRef<HTMLDivElement>(null);
  const intent = useRef<{key: string; message: string} | undefined>(undefined);
  const registered = !!profile && !profile.isGuest;
  const canPost = registered && !accountChanged && !!feed?.canPost && !feed?.restrictedUntil;
  const unavailable = blocked || working || sending || accountChanged;
  const activeInvitation = invitation && invitation.id !== dismissedInvitation ? invitation : undefined;

  function dismissInvitation() {
    if (!activeInvitation || blocked) return;
    consumedInvitation.current = activeInvitation.id; setDismissedInvitation(activeInvitation.id); onDismissInvitation?.();
  }
  function addInvitation() {
    if (!activeInvitation || consumedInvitation.current === activeInvitation.id || busy.current || unavailable || !canPost || !online || uncertain || identityChanged.current) return;
    const next = message ? `${message}\n\n${activeInvitation.message}` : activeInvitation.message;
    if (next.length > 500) {setSuccess(''); setActionError(`The draft and invitation together are ${next.length} characters. Shorten your draft by ${next.length - 500} characters, or copy just the course link, to stay within 500. Your draft has not changed.`); return;}
    setMessage(next); setActionError(''); setSuccess('Invitation added. Review it, then send when ready.'); dismissInvitation(); composer.current?.focus();
  }

  function clubRequest<T>(path: string, options: RequestInit = {}) {
    // api() declares JSON for every request, including bodyless DELETEs.
    return api<T>(path, {...options, ...(options.method === 'DELETE' && options.body == null ? {body: '{}'} : {}), headers: {...options.headers, 'x-club-viewer': profile!.id}});
  }
  function freezeAccount() {
    if (identityChanged.current || !mounted.current) return;
    identityChanged.current = true; stopRead(); presenceRequest.current?.abort(); present.current = false;
    currentFeed.current = undefined; refresh.current = () => {}; setFeed(undefined); setDialog(null); setAccountChanged(true); setLoading(false); setFeedError(''); setActionError(''); setSuccess(''); setNewMessages(0); setAnnouncement('Your account changed. Reload the Club before continuing.');
  }

  function replaceFeed(next: ClubFeed) {
    const messages = unique(next.messages), previous = currentFeed.current;
    const known = new Set(previous?.messages.map(item => item.id) ?? []);
    const incoming = previous ? messages.filter(item => !known.has(item.id)).length : 0;
    if (incoming) setAnnouncement(`${incoming} new ${incoming === 1 ? 'message' : 'messages'} in the lounge.`);
    if (!previous || nearBottom.current) followNew.current = true;
    else if (incoming) setNewMessages(count => count + incoming);
    const value = {...next, messages}; currentFeed.current = value; setFeed(value);
  }
  function stopRead() {sequence.current++; feedRequest.current?.abort();}
  function leavePresence() {
    presenceRequest.current?.abort();
    if (!present.current || !registered || identityChanged.current || currentIdentity.current !== profile?.id) return;
    present.current = false;
    void clubRequest('/club/presence', {method: 'DELETE', keepalive: true}).catch(error => {if (changedAccount(error)) freezeAccount();});
  }
  useEffect(() => {
    mounted.current = true;
    const visibility = () => {setVisible(!document.hidden); if (document.hidden) leavePresence();};
    const connected = () => setOnline(navigator.onLine);
    document.addEventListener('visibilitychange', visibility); window.addEventListener('online', connected); window.addEventListener('offline', connected);
    return () => {mounted.current = false; sequence.current++; feedRequest.current?.abort(); actionRequest.current?.abort(); leavePresence(); document.removeEventListener('visibilitychange', visibility); window.removeEventListener('online', connected); window.removeEventListener('offline', connected);};
  }, []);
  useEffect(() => {
    if (!profile?.id || accountChanged || !visible || blocked || !online) {feedRequest.current?.abort(); presenceRequest.current?.abort(); if (!profile?.id) setLoading(false); return;}
    let cancelled = false, timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {if (!cancelled) timer = setTimeout(() => void load(), 5000);};
    async function load() {
      clearTimeout(timer);
      if (cancelled || identityChanged.current) return;
      if (busy.current) {schedule(); return;}
      feedRequest.current?.abort(); const controller = new AbortController(); feedRequest.current = controller; const order = ++sequence.current;
      try {
        const next = await clubRequest<ClubFeed>('/club', {signal: controller.signal});
        if (cancelled || controller.signal.aborted || order !== sequence.current) return;
        if (next.viewerId !== profile?.id) {freezeAccount(); return;}
        replaceFeed(next); setFeedError(''); setLoading(false);
        if (registered && next.canPost && !next.restrictedUntil && Date.now() - presenceAt.current >= 30000) {
          presenceAt.current = Date.now(); const heartbeat = new AbortController(); presenceRequest.current = heartbeat; present.current = true;
          try {await clubRequest('/club/presence', {method: 'POST', body: '{}', signal: heartbeat.signal});} catch (error) {if (!heartbeat.signal.aborted && changedAccount(error)) freezeAccount();}
        }
      } catch (error) {if (!cancelled && !controller.signal.aborted && order === sequence.current) {if (changedAccount(error)) freezeAccount(); else {setFeedError(errorText(error)); setLoading(false);}}}
      finally {if (order === sequence.current) schedule();}
    }
    refresh.current = () => {stopRead(); void load();};
    void load();
    return () => {cancelled = true; clearTimeout(timer); sequence.current++; feedRequest.current?.abort(); presenceRequest.current?.abort(); refresh.current = () => {};};
  }, [visible, blocked, online, registered, profile?.id, accountChanged]);
  useEffect(() => {if (followNew.current && visible && !blocked && viewport.current) {viewport.current.scrollTop = viewport.current.scrollHeight; nearBottom.current = true; followNew.current = false; setNewMessages(0);}}, [feed, visible, blocked]);
  useEffect(() => {if (actionError) problem.current?.focus();}, [actionError]);

  async function send(event: FormEvent) {
    event.preventDefault(); if (busy.current || blocked || identityChanged.current || !canPost) return;
    const text = message.trim();
    if (!text || text.length > 500) {setActionError('Write a message between 1 and 500 characters.'); return;}
    if (!online) {setActionError('You are offline. Your draft stays here; send it when you reconnect.'); return;}
    if (!intent.current || intent.current.message !== text) intent.current = {key: crypto.randomUUID(), message: text};
    const request = intent.current;
    busy.current = true; stopRead(); setSending(true); setActionError(''); setSuccess('');
    const controller = new AbortController(); actionRequest.current = controller;
    try {
      const sent = await clubRequest<ClubMessage>('/club/messages', {method: 'POST', body: JSON.stringify({idempotencyKey: request.key, message: request.message}), signal: controller.signal});
      if (!mounted.current || identityChanged.current) return;
      const previous = currentFeed.current;
      if (previous) {followNew.current = true; replaceFeed({...previous, messages: unique([...previous.messages, sent])});}
      setMessage(''); intent.current = undefined; setUncertain(false); setSuccess('Message sent.'); composer.current?.focus();
    } catch (error) {
      if (!mounted.current) return;
      if (changedAccount(error)) {freezeAccount(); return;}
      const status = (error as {status?: number}).status;
      const unknown = !status || status >= 500;
      setUncertain(unknown); setActionError(errorText(error) + (unknown ? ' The result is uncertain. Retry this same message safely; its text is kept.' : ' Your draft is still here.'));
      if (status === 410) {setUncertain(false); setActionError('This message was already sent and then removed. Edit your draft if you need to say something different.');}
    } finally {busy.current = false; if (mounted.current) {setSending(false); refresh.current();}}
  }
  async function action(path: string, method: string, body: unknown, done: () => void, confirmation: string) {
    if (busy.current || blocked || !registered || identityChanged.current) return;
    if (!online) {setActionError('You are offline. Reconnect to manage messages.'); return;}
    busy.current = true; stopRead(); setWorking(true); setActionError(''); setSuccess('');
    const controller = new AbortController(); actionRequest.current = controller;
    try {await clubRequest(path, {method, ...(body === undefined ? {} : {body: JSON.stringify(body)}), signal: controller.signal}); if (mounted.current && !identityChanged.current) {done(); setSuccess(confirmation);}}
    catch (error) {if (mounted.current) {if (changedAccount(error)) freezeAccount(); else setActionError(errorText(error));}}
    finally {busy.current = false; if (mounted.current) {setWorking(false); refresh.current();}}
  }
  function mute(userId: string, name: string, muted: boolean) {
    void action('/club/mutes', 'POST', {userId, muted}, () => {
      const previous = currentFeed.current; if (!previous) return;
      replaceFeed({...previous, messages: muted ? previous.messages.filter(item => item.author.id !== userId) : previous.messages, people: muted ? previous.people.filter(item => item.id !== userId) : previous.people, muted: muted ? [...previous.muted.filter(item => item.id !== userId), {id: userId, name}] : previous.muted.filter(item => item.id !== userId)});
    }, muted ? `${name} is muted for you.` : `${name} is no longer muted.`);
  }
  function dialogSubmit(event: FormEvent) {
    event.preventDefault(); if (!dialog) return;
    if (dialog.kind === 'report') void action('/club/reports', 'POST', {messageId: dialog.message.id, reason}, () => setDialog(null), 'Report received. The owner can review it.');
    else void action('/club/messages/' + encodeURIComponent(dialog.message.id), 'DELETE', undefined, () => {const previous = currentFeed.current; if (previous) replaceFeed({...previous, messages: previous.messages.filter(item => item.id !== dialog.message.id)}); setDialog(null);}, 'Your message was removed.');
  }
  function latestMessages() {if (viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight; nearBottom.current = true; setNewMessages(0);}

  return <main className="club-page">
    <header className="club-page-heading"><div><button className="club-back" onClick={onBack}><ArrowLeft size={16}/>Back to play</button><p className="club-eyebrow">Between one good putt and the next</p><h1>Infinigolf Club<Flower2 size={29} aria-hidden="true"/></h1><p>A shared lounge for the people behind the putts.</p></div><button onClick={onShare} disabled={unavailable}><Share2 size={17}/>Share Club</button></header>
    <p className="club-sr-status" role="status" aria-live="polite" aria-atomic="true">{announcement}</p>
    {accountChanged && <div className="club-error" role="alert"><strong>Your account changed.</strong><p>Your draft is still here, unsent under the old account. Copy it before reloading if you want to keep it. Reload the Club before continuing.</p><button onClick={() => location.reload()}>Reload Club</button></div>}
    <div className="club-layout">
      <aside className="club-sidebar"><div className="club-desktop-art"><picture><source media="(min-width:1000px)" srcSet="/art/infini-golf-portrait.png"/><img src="/art/infini-golf-square.png" alt="" loading="lazy" width={1254} height={1254}/></picture></div><section className="club-card club-room-rules"><span className="club-room-icon"><Flower2 size={23}/></span><h2>A friendly little room.</h2><p>Talk golf, swap a course code, or say hello.</p><ul><li>Be kind. No harassment or spam.</li><li>Keep private information out of the room.</li><li>Mute or report anything that crosses a line.</li></ul><small>One shared text lounge. Messages are public.</small></section><section className="club-card club-people"><h2><Users size={16}/>Here recently</h2><p className="club-help">Players who checked in during the last 90 seconds.</p>{feed ? feed.people.length ? <ul>{feed.people.map(person => <li key={person.id}><span aria-hidden="true">{person.name.slice(0, 1).toUpperCase()}</span>{person.name}{person.id === profile?.id && <small>You</small>}</li>)}</ul> : <p className="club-help">No recent check-ins to show.</p> : <p className="club-help">Check-ins will appear when the Club connects.</p>}</section></aside>
      <section className="club-card club-conversation" aria-label="Club conversation">
        <header className="club-conversation-heading"><div><MessageCircle size={21}/><div><h2>The lounge</h2><p>{accountChanged ? 'Account changed · updates paused' : !profile ? 'Account unavailable' : !online ? 'Offline · showing the last refresh' : feedError ? 'Connection interrupted' : !visible || blocked ? 'Updates paused' : loading ? 'Opening the Club…' : 'Latest 80 messages'}</p></div></div><button aria-label="Refresh Club" disabled={unavailable || !profile || !visible || !online} onClick={() => refresh.current()}><RefreshCw size={16}/><span>Refresh</span></button></header>
        {feedError && <div className="club-error" role="alert">{feedError}<button onClick={() => refresh.current()} disabled={unavailable || !online || !visible}>Retry loading Club</button></div>}
        <div className="club-messages" ref={viewport} role="log" aria-label="Lounge messages" aria-live="off" tabIndex={0} onScroll={() => {const element = viewport.current; if (!element) return; nearBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 50; if (nearBottom.current) setNewMessages(0);}}>
          {!feed && <div className="club-empty"><MessageCircle size={30}/><h3>{accountChanged ? 'The room is paused.' : !profile ? 'Your account is taking a moment.' : loading && online ? 'Pulling up a chair…' : 'The room is taking a moment.'}</h3><p>{accountChanged ? 'Reload to read the lounge with your current account.' : online ? 'Messages will appear once the Club connects.' : 'Reconnect to read the lounge. Nothing will be sent automatically.'}</p></div>}
          {feed && !feed.messages.length && <div className="club-empty"><Flower2 size={33}/><h3>A quiet moment.</h3><p>No visible messages yet. A simple hello is a lovely start.</p></div>}
          {feed?.messages.map(item => <article className={'club-message ' + (item.author.id === profile?.id ? 'is-own' : '')} key={item.id} data-message-id={item.id}><div className="club-avatar" aria-hidden="true">{item.author.name.slice(0, 1).toUpperCase()}</div><div className="club-message-content"><header><strong>{item.author.name}{item.author.id === profile?.id && <small>You</small>}</strong><time dateTime={item.createdAt} title={dateTime(item.createdAt)}>{time(item.createdAt)}</time></header><p>{parseClubMessage(item.message).map((token, index) => token.href ? <a className="club-course-link" key={index} href={token.href} target="_blank" rel="noopener noreferrer" aria-label={`Open ${token.label ?? ('course ' + (token.code ?? 'link'))} in a new tab`}>{token.text}<ExternalLink size={11} aria-hidden="true"/></a> : <span key={index}>{token.text}</span>)}</p><div className="club-message-actions">{item.author.id === profile?.id ? <button disabled={unavailable} onClick={() => {setActionError(''); setDialog({kind: 'remove', message: item});}}><Trash2 size={12}/>Remove</button> : <><button disabled={unavailable || !registered} title={!registered ? 'Sign in to mute players' : undefined} onClick={() => mute(item.author.id, item.author.name, true)}><VolumeX size={12}/>Mute</button><button disabled={unavailable || !registered} title={!registered ? 'Sign in to report a message' : undefined} onClick={() => {setActionError(''); setReason('spam'); setDialog({kind: 'report', message: item});}}><Flag size={12}/>Report</button></>}</div></div></article>)}
        </div>
        {newMessages > 0 && <button className="club-new-messages" onClick={latestMessages} disabled={blocked}><ArrowDown size={15}/>{newMessages} new {newMessages === 1 ? 'message' : 'messages'} · Jump to latest</button>}
        {feed && <p className="club-refresh-time">Last refreshed {time(feed.serverNow)}</p>}
        <div className="club-compose">
          {activeInvitation && <section className="club-invitation" aria-labelledby="club-invitation-title"><h3 id="club-invitation-title"><Share2 size={16} aria-hidden="true"/>Ready to share a course?</h3><p className="club-invitation-text">{activeInvitation.message}</p><p className="club-help">{!registered ? 'Sign in or create an account below to add this invitation. Nothing is posted until you send.' : uncertain ? 'Finish retrying your pending message before adding this invitation.' : !online ? 'Reconnect to add this invitation. Your draft stays here.' : accountChanged ? 'Reload the Club before adding an invitation under your current account.' : 'Add it to your draft, then review it before sending.'}</p><div><button type="button" className="club-primary" disabled={unavailable || !canPost || !online || uncertain} onClick={addInvitation}>Add to message</button><button type="button" disabled={blocked} onClick={dismissInvitation}>Dismiss invitation</button></div></section>}
          <p className="club-link-hint"><ExternalLink size={11} aria-hidden="true"/>Course links open in a separate tab, keeping your draft here.</p>
          {!registered ? <div className="club-account-note"><h3>Read along. Join in when you’re ready.</h3><p>{profile ? 'Sign in or create an account to post under your public player name.' : 'Your account is unavailable right now. Sign in or create an account to reconnect to the lounge.'}</p><div><button className="club-primary" onClick={() => onAccount('signin')} disabled={blocked}>Sign in</button><button onClick={() => onAccount('signup')} disabled={blocked}>Create account</button></div></div> : <form onSubmit={event => void send(event)} aria-busy={sending}><label htmlFor="club-message">Club message<textarea id="club-message" ref={composer} rows={3} maxLength={500} value={message} onChange={event => {setMessage(event.target.value); setActionError('');}} readOnly={uncertain || accountChanged} disabled={!accountChanged && (unavailable || !canPost)} placeholder="A good putt, a course you loved, a friendly hello…" aria-describedby="club-message-help"/></label><div className="club-compose-help" id="club-message-help"><span>Posting publicly as <strong>{profile!.name}</strong>. No private information, please.</span><span>{message.length}/500</span></div>{feed?.restrictedUntil && <p className="club-restriction" role="status">Posting is paused for this account until {dateTime(feed.restrictedUntil)}. You can still read, mute and report.</p>}{!feed && !accountChanged && <p className="club-help">Connect to the Club before posting.</p>}{feed && !feed.canPost && !feed.restrictedUntil && <p className="club-help">Posting is not currently available for this account. Refresh or sign in again.</p>}<div className="club-send-row"><button type="submit" className="club-primary" disabled={unavailable || !canPost || !online || !message.trim()}><Send size={16}/>{sending ? 'Sending…' : uncertain ? 'Retry send' : 'Send message'}</button>{uncertain && <span className="club-help">Retry keeps the same message reference.</span>}</div></form>}
          {actionError && <div className="club-error" role="alert" tabIndex={-1} ref={problem}>{actionError}</div>}{success && <p className="club-success" role="status">{success}</p>}
        </div>
        {!!feed?.muted.length && <details className="club-muted"><summary>Muted players ({feed.muted.length})</summary><ul>{feed.muted.map(person => <li key={person.id}><span>{person.name}</span><button aria-label={`Unmute ${person.name}`} disabled={unavailable} onClick={() => mute(person.id, person.name, false)}>Unmute</button></li>)}</ul></details>}
      </section>
    </div>
    <details className="club-mobile-art" onToggle={event => setArtOpen(event.currentTarget.open)}><summary>A little Club artwork</summary>{artOpen && <img src="/art/infini-golf-square.png" alt="" loading="lazy" width={1254} height={1254}/>}</details>
    {dialog && <ClubDialog key={`${dialog.kind}:${dialog.message.id}`} title={dialog.kind === 'report' ? 'Report message' : 'Remove your message?'} onClose={() => {if (!working) setDialog(null);}} busy={working || blocked}><blockquote><strong>{dialog.message.author.name}</strong><p>{dialog.message.message}</p></blockquote><form onSubmit={dialogSubmit}>{dialog.kind === 'report' ? <><label htmlFor="club-report-reason">Report reason<select id="club-report-reason" value={reason} disabled={working || blocked} onChange={event => setReason(event.target.value as ClubReportReason)}>{reasons.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label><p className="club-help">Reports go to the owner for review. To hide this player’s messages for yourself, use Mute.</p></> : <p>This message will leave the public lounge.</p>}{actionError && <div className="club-error" role="alert">{actionError}</div>}<footer><button type="button" disabled={working || blocked} onClick={() => setDialog(null)}>Cancel</button><button className="club-primary" type="submit" disabled={working || blocked}>{working ? 'Working…' : dialog.kind === 'report' ? 'Send report' : 'Remove message'}</button></footer></form></ClubDialog>}
  </main>;
}
