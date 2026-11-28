import {useEffect, useRef, useState, type FormEvent} from 'react';
import {Inbox, LogOut, RefreshCw, Search, Send, ShieldCheck} from 'lucide-react';
import type {FeedbackCategory, FeedbackItem, FeedbackPage, FeedbackStatus, Profile} from '@infini-golf/shared';
import {api, post} from './api';
import {accessDenied, categories, feedbackError, FeedbackPagination, FeedbackRows, FeedbackThread, statuses, statusLabel, useFeedbackResource} from './feedback-ui';
import './feedback.css';

type Props = {profile: Profile; onAccount: () => void; onSignOut: () => Promise<void>};
type Filters = {category: FeedbackCategory | ''; status: FeedbackStatus | ''; q: string};
const clearFilters: Filters = {category: '', status: '', q: ''};

function Restricted({onAccount}: Pick<Props, 'onAccount'>) {
  return <main className="feedback-page"><section className="feedback-card feedback-restricted"><ShieldCheck size={34} aria-hidden="true"/><h1>Staff access required</h1><p>Sign in with an authorized staff account to open this page.</p><button className="primary" onClick={onAccount}>Sign in to staff account</button></section></main>;
}

export default function AdminFeedback(props: Props) {
  if (props.profile.isGuest || props.profile.role !== 'staff') return <Restricted onAccount={props.onAccount}/>;
  return <AdminInbox key={props.profile.id} {...props}/>;
}

function AdminInbox({onAccount, onSignOut}: Props) {
  const [filters, setFilters] = useState<Filters>(clearFilters);
  const [applied, setApplied] = useState<Filters>(clearFilters);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const signOutPending = useRef(false);
  const parameters = new URLSearchParams({page: String(page)});
  if (applied.category) parameters.set('category', applied.category);
  if (applied.status) parameters.set('status', applied.status);
  if (applied.q) parameters.set('q', applied.q);
  const query = parameters.toString();
  const inbox = useFeedbackResource<FeedbackPage>(`/admin/feedback?${query}`);
  const thread = useFeedbackResource<FeedbackItem>(selectedId ? `/admin/feedback/${encodeURIComponent(selectedId)}` : undefined);
  const forbidden = denied || accessDenied(inbox.error) || accessDenied(thread.error);
  if (forbidden) return <Restricted onAccount={onAccount}/>;
  // The profile is a UI hint. Only a successful staff endpoint unlocks the inbox.
  if (!inbox.data) return <main className="feedback-page"><section className="feedback-card feedback-restricted"><ShieldCheck size={34} aria-hidden="true"/>{inbox.loading ? <p role="status">Checking staff access…</p> : <div role="alert" className="feedback-error"><p>{inbox.error?.message || 'The inbox could not load.'}</p><button onClick={inbox.reload}>Retry opening inbox</button></div>}</section></main>;
  const apply = (event: FormEvent) => { event.preventDefault(); setPage(1); setApplied({...filters, q: filters.q.trim()}); inbox.reload(); };
  const refresh = () => { inbox.reload(); if (selectedId) thread.reload(); };
  const signOut = async () => {
    if (signOutPending.current || busy) return;
    signOutPending.current = true; setSigningOut(true); setSignOutError('');
    try { await onSignOut(); }
    catch (error) { setSignOutError(feedbackError(error).message); }
    finally { signOutPending.current = false; setSigningOut(false); }
  };

  return <main className="feedback-page feedback-admin">
    <header className="feedback-page-heading feedback-admin-heading"><div><span className="eyebrow">OWNER WORKSPACE</span><h1>Feedback inbox</h1><p>Read player notes, reply to their private history, and keep each message’s status current.</p></div><button disabled={busy || signingOut} onClick={() => void signOut()}><LogOut size={17} aria-hidden="true"/>{signingOut ? 'Signing out…' : 'Sign out'}</button></header>
    {signOutError && <div className="feedback-error" role="alert">{signOutError} Please try signing out again.</div>}
    <form className="feedback-card feedback-filters" onSubmit={apply}>
      <fieldset disabled={busy || signingOut}>
        <label htmlFor="feedback-filter-category">Filter category<select id="feedback-filter-category" value={filters.category} onChange={event => setFilters(value => ({...value, category: event.target.value as Filters['category']}))}><option value="">All categories</option>{categories.map(category => <option value={category.value} key={category.value}>{category.label}</option>)}</select></label>
        <label htmlFor="feedback-filter-status">Filter status<select id="feedback-filter-status" value={filters.status} onChange={event => setFilters(value => ({...value, status: event.target.value as Filters['status']}))}><option value="">All statuses</option>{statuses.map(status => <option value={status.value} key={status.value}>{status.label}</option>)}</select></label>
        <label htmlFor="feedback-search">Search feedback<input id="feedback-search" type="search" maxLength={100} value={filters.q} onChange={event => setFilters(value => ({...value, q: event.target.value}))} placeholder="Subject or message"/></label>
        <div className="feedback-filter-actions"><button className="primary" type="submit" disabled={inbox.loading}><Search size={16} aria-hidden="true"/>Apply filters</button><button type="button" onClick={() => {setFilters(clearFilters); setApplied(clearFilters); setPage(1); inbox.reload();}}>Clear filters</button></div>
      </fieldset>
    </form>
    <div className="feedback-columns feedback-admin-columns">
      <section className="feedback-card feedback-history" aria-label="Inbox messages" aria-busy={inbox.loading}>
        <div className="feedback-section-heading"><h2>Messages</h2><button aria-label="Refresh inbox" className="feedback-refresh" disabled={busy || signingOut || inbox.loading || thread.loading} onClick={refresh}><RefreshCw size={17} aria-hidden="true"/><span>Refresh</span></button></div>
        {inbox.error && <div role="alert" className="feedback-error">{inbox.error.message}<button onClick={inbox.reload}>Retry loading inbox</button></div>}
        {inbox.loading && <p role="status" className="feedback-help">Loading messages…</p>}
        <FeedbackRows items={inbox.data.items} selectedId={selectedId} disabled={busy || signingOut} onSelect={setSelectedId} showAuthor/>
        {!inbox.data.items.length && <div className="feedback-empty"><Inbox size={32} aria-hidden="true"/><h3>No messages match</h3><p>Try another filter or refresh the inbox.</p></div>}
        <FeedbackPagination data={inbox.data} loading={busy || signingOut || inbox.loading} onPage={setPage}/>
      </section>
      <section className="feedback-card feedback-admin-detail" aria-label="Selected feedback" aria-busy={thread.loading}>
        {!selectedId && <div className="feedback-empty"><MessagePlaceholder/><h2>Choose a message</h2><p>Open a player’s note to read its details and reply.</p></div>}
        {thread.loading && <p role="status">Opening message…</p>}
        {thread.error && <div role="alert" className="feedback-error">{thread.error.message}<button onClick={thread.reload}>Retry opening message</button></div>}
        {thread.data && <FeedbackThread item={thread.data} showAuthor><fieldset disabled={signingOut}><ReplyTools key={thread.data.id} item={thread.data} onBusy={setBusy} onDenied={() => setDenied(true)} onUpdate={item => {thread.setData(item); inbox.reload();}}/></fieldset></FeedbackThread>}
      </section>
    </div>
  </main>;
}

function MessagePlaceholder() { return <Inbox size={34} aria-hidden="true"/>; }

function ReplyTools({item, onUpdate, onBusy, onDenied}: {item: FeedbackItem; onUpdate: (item: FeedbackItem) => void; onBusy: (busy: boolean) => void; onDenied: () => void}) {
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState(item.status);
  const [working, setWorking] = useState<'reply' | 'status'>();
  const [error, setError] = useState('');
  const [replyFailed, setReplyFailed] = useState(false);
  const [success, setSuccess] = useState('');
  const pending = useRef(false);
  const mounted = useRef(true);
  const intent = useRef<{message: string; key: string} | undefined>(undefined);
  const notice = useRef<HTMLDivElement>(null);
  const problem = useRef<HTMLDivElement>(null);
  useEffect(() => { setStatus(item.status); }, [item.status]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { if (error) problem.current?.focus(); }, [error]);
  useEffect(() => { if (success) notice.current?.focus(); }, [success]);
  async function perform(kind: 'reply' | 'status', event: FormEvent) {
    event.preventDefault();
    if (pending.current) return;
    const text = message.trim();
    if (kind === 'reply' && !text) { setError('Write a reply before sending.'); return; }
    if (kind === 'reply' && intent.current?.message !== text) intent.current = {message: text, key: crypto.randomUUID()};
    pending.current = true; setWorking(kind); onBusy(true); setError(''); setSuccess('');
    try {
      const updated = kind === 'reply'
        ? await post<FeedbackItem>(`/admin/feedback/${encodeURIComponent(item.id)}/replies`, {message: text, idempotencyKey: intent.current!.key})
        : await api<FeedbackItem>(`/admin/feedback/${encodeURIComponent(item.id)}`, {method: 'PATCH', body: JSON.stringify({status})});
      if (!mounted.current) return;
      onUpdate(updated);
      if (kind === 'reply') { setMessage(''); intent.current = undefined; setReplyFailed(false); setSuccess('Reply sent. It is now in the player’s message history.'); }
      else setSuccess(`Status updated to ${statusLabel(updated.status)}.`);
    } catch (reason) {
      if (!mounted.current) return;
      const failure = feedbackError(reason);
      if (accessDenied(failure)) onDenied();
      else { setError(failure.message + (kind === 'reply' ? ' Your reply is still here.' : ' Please try saving the status again.')); if (kind === 'reply') setReplyFailed(true); }
    } finally {
      pending.current = false;
      if (mounted.current) { setWorking(undefined); onBusy(false); }
    }
  }
  return <div className="feedback-reply-tools">
    <form className="feedback-status-form" onSubmit={event => void perform('status', event)}><label htmlFor="feedback-status-select">Feedback status<select id="feedback-status-select" value={status} disabled={!!working} onChange={event => setStatus(event.target.value as FeedbackStatus)}>{statuses.map(value => <option value={value.value} key={value.value}>{value.label}</option>)}</select></label><button disabled={!!working || status === item.status} type="submit">{working === 'status' ? 'Saving status…' : 'Save status'}</button></form>
    <form onSubmit={event => void perform('reply', event)} aria-busy={working === 'reply'}><label htmlFor="feedback-reply-message">Reply to player<textarea id="feedback-reply-message" rows={6} maxLength={4000} required disabled={!!working} value={message} onChange={event => setMessage(event.target.value)} placeholder="Write a reply the player can read in their message history."/></label><div className="feedback-field-help"><span>Saved to this conversation when you send.</span><span>{message.length}/4000</span></div><button className="primary feedback-send" type="submit" disabled={!!working}><Send size={17} aria-hidden="true"/>{working === 'reply' ? 'Sending reply…' : replyFailed ? 'Retry reply' : 'Send reply'}</button></form>
    {error && <div className="feedback-error" role="alert" tabIndex={-1} ref={problem}>{error}</div>}
    {success && <div className="feedback-success" role="status" tabIndex={-1} ref={notice}>{success}</div>}
  </div>;
}
