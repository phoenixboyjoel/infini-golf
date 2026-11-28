import {useEffect, useRef, useState, type FormEvent} from 'react';
import {ChevronLeft, ChevronRight, Flag, LogOut, RefreshCw, ShieldCheck, Trash2} from 'lucide-react';
import type {ClubAdminPage, ClubReport, Profile} from '@infini-golf/shared';
import {api} from './api';
import './club.css';

type Props = {profile?: Profile; onAccount: () => void; onSignOut: () => Promise<void>};
function problem(error: unknown) {const value = error as {status?: number; message?: string}; if (value.status === 429) return 'Please wait a moment before trying again.'; return value.status && value.status < 500 ? value.message || 'This action was not allowed.' : 'The Club workspace could not be reached. Please retry.';}
function when(value: string) {const date = new Date(value); return Number.isFinite(date.getTime()) ? date.toLocaleString([], {dateStyle: 'medium', timeStyle: 'short'}) : value;}
function changedAccount(error: unknown) {const value = error as {status?: number; message?: string}; return value.status === 409 && value.message?.includes('Your account changed');}
function Restricted({onAccount}: Pick<Props, 'onAccount'>) {return <main className="club-page club-admin"><section className="club-card club-restricted"><ShieldCheck size={36}/><h1>Staff access required</h1><p>Sign in with an authorized staff account to open Club moderation.</p><button className="club-primary" onClick={onAccount}>Sign in to staff account</button></section></main>;}

export default function AdminClub(props: Props) {
  if (!props.profile || props.profile.isGuest || props.profile.role !== 'staff') return <Restricted onAccount={props.onAccount}/>;
  return <StaffClub key={props.profile.id} {...props}/>;
}

function StaffClub({profile, onAccount, onSignOut}: Props) {
  const [status, setStatus] = useState<'open' | 'resolved'>('open'), [page, setPage] = useState(1), [revision, setRevision] = useState(0);
  const [data, setData] = useState<ClubAdminPage>(), [loading, setLoading] = useState(true), [loadError, setLoadError] = useState(''), [denied, setDenied] = useState(false);
  const [selected, setSelected] = useState<string>(), [working, setWorking] = useState(''), [success, setSuccess] = useState(''), [actionError, setActionError] = useState('');
  const [hours, setHours] = useState<'24' | '168' | '0'>('24'), [reason, setReason] = useState(''), [restrictionUser, setRestrictionUser] = useState<{id: string; name: string} | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [accountChanged, setAccountChanged] = useState(false);
  const identityChanged = useRef(false), focusRestriction = useRef(false);
  const mounted = useRef(true), locked = useRef(false), read = useRef<AbortController | null>(null), action = useRef<AbortController | null>(null), order = useRef(0), dialog = useRef<HTMLDialogElement>(null), detailHeading = useRef<HTMLHeadingElement>(null);
  const report = data?.reports.find(item => item.id === selected);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  function clubRequest<T>(path: string, options: RequestInit = {}) {
    // api() declares JSON for every request, including bodyless DELETEs.
    return api<T>(path, {...options, ...(options.method === 'DELETE' && options.body == null ? {body: '{}'} : {}), headers: {...options.headers, 'x-club-viewer': profile!.id}});
  }
  function freezeAccount() {identityChanged.current = true; order.current++; read.current?.abort(); setAccountChanged(true); setData(undefined); setSelected(undefined); setRestrictionUser(null); setConfirmRemove(false); setSuccess(''); setActionError(''); setLoading(false);}
  useEffect(() => {mounted.current = true; return () => {mounted.current = false; order.current++; read.current?.abort(); action.current?.abort();};}, []);
  useEffect(() => {
    if (accountChanged) return;
    const controller = new AbortController(), stamp = ++order.current; read.current = controller; setLoading(true); setLoadError('');
    void clubRequest<ClubAdminPage>(`/admin/club?status=${status}&page=${page}`, {signal: controller.signal}).then(value => {
      if (!controller.signal.aborted && stamp === order.current) {setData(value); if (value.page > 1 && !value.reports.length) setPage(Math.max(1, Math.ceil(value.total / value.pageSize)));}
    }).catch(error => {if (!controller.signal.aborted && stamp === order.current) {if (changedAccount(error)) freezeAccount(); else if ([401, 403].includes((error as {status?: number}).status ?? 0)) {setDenied(true); setData(undefined);} else setLoadError(problem(error));}}).finally(() => {if (!controller.signal.aborted && stamp === order.current) setLoading(false);});
    return () => controller.abort();
  }, [status, page, revision, accountChanged]);
  useEffect(() => {if (restrictionUser && focusRestriction.current) {focusRestriction.current = false; document.getElementById('club-restriction-reason')?.focus();}}, [restrictionUser]);
  useEffect(() => {if (selected && report) detailHeading.current?.focus();}, [selected]);
  useEffect(() => {if (confirmRemove) dialog.current?.showModal(); else dialog.current?.close();}, [confirmRemove]);
  async function run(label: string, path: string, method: string, body: unknown, message: string, after?: () => void) {
    if (locked.current || identityChanged.current) return;
    locked.current = true; order.current++; read.current?.abort(); setWorking(label); setActionError(''); setSuccess(''); const controller = new AbortController(); action.current = controller;
    try {await clubRequest(path, {method, ...(body === undefined ? {} : {body: JSON.stringify(body)}), signal: controller.signal}); if (mounted.current) {after?.(); setSuccess(message); setRevision(value => value + 1);}}
    catch (error) {if (mounted.current) {if (changedAccount(error)) freezeAccount(); else if ([401, 403].includes((error as {status?: number}).status ?? 0)) {setDenied(true); setData(undefined);} else setActionError(problem(error));}}
    finally {locked.current = false; if (mounted.current) {setWorking(''); setLoading(false);}}
  }
  function select(item: ClubReport) {setSelected(item.id); setRestrictionUser(item.message.author); setReason(''); setHours('24'); setActionError(''); setSuccess('');}
  function changeStatus() {if (!report) return; const next = report.status === 'open' ? 'resolved' : 'open'; void run('status', `/admin/club/reports/${encodeURIComponent(report.id)}`, 'PATCH', {status: next}, next === 'resolved' ? 'Report marked resolved.' : 'Report reopened.');}
  function restrict(event: FormEvent) {
    event.preventDefault(); if (!restrictionUser) return;
    if (!reason.trim()) {setActionError('Add a reason for the posting restriction or its removal.'); return;}
    void run('restriction', '/admin/club/restrictions', 'POST', {userId: restrictionUser.id, hours: Number(hours), reason: reason.trim()}, hours === '0' ? 'Posting restriction lifted.' : `Posting paused for ${restrictionUser.name}.`, () => setReason(''));
  }
  async function signOut() {if (locked.current || identityChanged.current) return; locked.current = true; setWorking('signout'); setActionError(''); try {await onSignOut();} catch (error) {if (mounted.current) setActionError(problem(error));} finally {locked.current = false; if (mounted.current) setWorking('');}}

  if (accountChanged) return <main className="club-page club-admin"><section className="club-card club-restricted"><ShieldCheck size={36}/><h1>Your account changed</h1><p role="alert">Reload the Club before continuing. No further actions will use this old session.</p><button className="club-primary" onClick={() => location.reload()}>Reload Club</button></section></main>;
  if (denied) return <Restricted onAccount={onAccount}/>;
  // The profile only decides whether to ask. A successful server response is
  // required before any report or moderation controls are shown.
  if (!data) return <main className="club-page club-admin"><section className="club-card club-restricted"><ShieldCheck size={34}/>{loading ? <p role="status">Checking staff access…</p> : <div className="club-error" role="alert"><p>{loadError || 'The Club workspace could not open.'}</p><button onClick={() => setRevision(value => value + 1)}>Retry opening Club moderation</button></div>}</section></main>;
  return <main className="club-page club-admin"><header className="club-page-heading"><div><p className="club-eyebrow">Owner workspace</p><h1>Club moderation</h1><p>Review reports, remove messages and manage temporary posting restrictions.</p></div><button onClick={() => void signOut()} disabled={!!working}><LogOut size={17}/>{working === 'signout' ? 'Signing out…' : 'Sign out'}</button></header>
    {actionError && <div role="alert" className="club-error">{actionError}</div>}{success && <p role="status" className="club-success">{success}</p>}
    <div className="club-admin-tools club-card"><label htmlFor="club-report-status">Report status<select id="club-report-status" value={status} disabled={!!working} onChange={event => {setStatus(event.target.value as 'open' | 'resolved'); setPage(1); setSelected(undefined);}}><option value="open">Open reports</option><option value="resolved">Resolved reports</option></select></label><button onClick={() => setRevision(value => value + 1)} disabled={!!working || loading}><RefreshCw size={17}/>Refresh reports</button></div>
    <div className="club-admin-layout"><section className="club-card club-report-list" aria-label="Club reports" aria-busy={loading}><h2>Reports <span>({data.total})</span></h2>{loadError && <div className="club-error" role="alert">{loadError}<button onClick={() => setRevision(value => value + 1)}>Retry reports</button></div>}{loading && <p className="club-help" role="status">Loading reports…</p>}{!data.reports.length && !loading && <div className="club-empty"><Flag size={29}/><h3>No {status} reports.</h3><p>New reports appear here when players send them.</p></div>}<ul>{data.reports.map(item => <li key={item.id}><button aria-label={`Open report by ${item.reporter.name}: ${item.reason}`} aria-pressed={selected === item.id} disabled={!!working || loading} onClick={() => select(item)}><span><strong>{item.message.author.name}</strong><small>{item.status}</small></span><p>{item.message.message}</p><span className="club-report-meta">{item.reason} · Reported by {item.reporter.name}</span><time dateTime={item.createdAt}>{when(item.createdAt)}</time>{item.removed && <em>Message removed</em>}</button></li>)}</ul><nav className="club-pagination" aria-label="Club report pages"><button disabled={!!working || loading || page <= 1} onClick={() => {setPage(value => value - 1); setSelected(undefined);}}><ChevronLeft size={16}/>Previous page</button><span>Page {data.page} of {pages}</span><button disabled={!!working || loading || page >= pages} onClick={() => {setPage(value => value + 1); setSelected(undefined);}}>Next page<ChevronRight size={16}/></button></nav></section>
      <section className="club-card club-report-detail" aria-label="Selected Club report">{report ? <><p className="club-eyebrow">{report.status} report</p><h2 ref={detailHeading} tabIndex={-1}>Message from {report.message.author.name}</h2><dl><div><dt>Reported by</dt><dd>{report.reporter.name}</dd></div><div><dt>Reason</dt><dd>{report.reason}</dd></div><div><dt>Reported</dt><dd>{when(report.createdAt)}</dd></div><div><dt>Reference</dt><dd>{report.id}</dd></div></dl><blockquote><p>{report.message.message}</p><small>Sent {when(report.message.createdAt)}</small></blockquote>{report.removed && <p className="club-success">This message is removed from the lounge. The report retains its original text for review.</p>}<div className="club-moderation-actions"><button disabled={!!working || report.removed} onClick={() => setConfirmRemove(true)}><Trash2 size={16}/>Remove reported message</button><button className="club-primary" disabled={!!working} onClick={changeStatus}>{working === 'status' ? 'Saving status…' : report.status === 'open' ? 'Mark resolved' : 'Reopen report'}</button></div></> : <div className="club-empty"><ShieldCheck size={32}/><h2>Choose a report</h2><p>Open a report to read the message and take action.</p></div>}
        {restrictionUser && <form className="club-restriction-form" onSubmit={restrict}><h3>Posting access: {restrictionUser.name}</h3><p className="club-help">A restriction pauses new messages and check-ins. Reading and safety actions remain available.</p><fieldset disabled={!!working}><label htmlFor="club-restriction-hours">Posting restriction<select id="club-restriction-hours" value={hours} onChange={event => setHours(event.target.value as '24' | '168' | '0')}><option value="24">Pause for 24 hours</option><option value="168">Pause for 7 days</option><option value="0">Lift restriction</option></select></label><label htmlFor="club-restriction-reason">Restriction reason<textarea id="club-restriction-reason" rows={3} maxLength={300} required value={reason} onChange={event => setReason(event.target.value)} placeholder="Explain the reason for this change."/></label><p className="club-help">{reason.length}/300 characters · recorded for staff review</p><button className="club-primary" type="submit">{working === 'restriction' ? 'Saving restriction…' : hours === '0' ? 'Lift posting restriction' : 'Apply posting restriction'}</button></fieldset></form>}
      </section></div>
    <section className="club-card club-active-restrictions" aria-label="Active posting restrictions"><h2>Active posting restrictions</h2>{data.restrictions.length ? <ul>{data.restrictions.map(item => <li key={item.user.id}><div><strong>{item.user.name}</strong><p>{item.reason}</p><small>Until {when(item.until)}</small></div><button disabled={!!working} onClick={() => {focusRestriction.current = true; setRestrictionUser({...item.user}); setHours('0'); setReason('');}}>Manage restriction for {item.user.name}</button></li>)}</ul> : <p className="club-help">No active restrictions to show.</p>}</section>
    <dialog className="club-dialog" ref={dialog} aria-labelledby="club-remove-title" onCancel={event => {event.preventDefault(); if (!working) setConfirmRemove(false);}}><header><h2 id="club-remove-title">Remove reported message?</h2></header><p>The message will leave the public lounge. Its report remains available for review.</p>{actionError && <p role="alert" className="club-error">{actionError}</p>}<footer><button disabled={!!working} onClick={() => setConfirmRemove(false)}>Cancel</button><button className="club-primary" disabled={!!working || !report} onClick={() => {if (report) void run('remove', `/club/messages/${encodeURIComponent(report.message.id)}`, 'DELETE', undefined, 'Reported message removed.', () => setConfirmRemove(false));}}>{working === 'remove' ? 'Removing…' : 'Remove message'}</button></footer></dialog>
  </main>;
}
