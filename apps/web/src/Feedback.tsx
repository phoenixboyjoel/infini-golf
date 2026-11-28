import {useEffect, useRef, useState, type FormEvent} from 'react';
import {CheckCircle2, MessageCircle, RefreshCw, Send} from 'lucide-react';
import type {FeedbackCategory, FeedbackItem, FeedbackPage, FeedbackReceipt, Profile} from '@infini-golf/shared';
import {post} from './api';
import {categories, feedbackError, FeedbackPagination, FeedbackRows, FeedbackThread, useFeedbackResource} from './feedback-ui';
import './feedback.css';

type Props = {profile: Profile; onAccount: (mode:'signin'|'signup') => void};
type Fields = {category: FeedbackCategory; subject: string; message: string; courseUrl: string; device: string};
const empty: Fields = {category: 'glitch', subject: '', message: '', courseUrl: '', device: ''};

export default function Feedback(props: Props) {
  return <PlayerFeedback key={props.profile.id} {...props}/>;
}

function PlayerFeedback({profile, onAccount}: Props) {
  const [fields, setFields] = useState<Fields>(empty);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [receipt, setReceipt] = useState<FeedbackReceipt>();
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string>();
  const history = useFeedbackResource<FeedbackPage>(`/feedback?page=${page}`);
  const thread = useFeedbackResource<FeedbackItem>(selectedId ? `/feedback/${encodeURIComponent(selectedId)}` : undefined);
  const intent = useRef<{payload: string; key: string} | undefined>(undefined);
  const pending = useRef(false);
  const mounted = useRef(true);
  const receiptHeading = useRef<HTMLHeadingElement>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { if (receipt) receiptHeading.current?.focus(); }, [receipt]);
  useEffect(() => { if (sendError) errorBox.current?.focus(); }, [sendError]);

  const update = <K extends keyof Fields>(key: K, value: Fields[K]) => setFields(current => ({...current, [key]: value}));
  async function send(event: FormEvent) {
    event.preventDefault();
    if (pending.current) return;
    const payload = {...fields, subject: fields.subject.trim(), message: fields.message.trim(), courseUrl: fields.courseUrl.trim(), device: fields.device.trim()};
    if (payload.subject.length < 3 || !payload.message) { setSendError('Add a subject of at least 3 characters and a message before sending.'); return; }
    const fingerprint = JSON.stringify(payload);
    if (intent.current?.payload !== fingerprint) intent.current = {payload: fingerprint, key: crypto.randomUUID()};
    pending.current = true; setSending(true); setSendError(''); setReceipt(undefined);
    try {
      const result = await post<FeedbackReceipt>('/feedback', {...payload, idempotencyKey: intent.current.key});
      if (!mounted.current) return;
      setReceipt(result); setFields(empty); intent.current = undefined;
      setPage(1); history.reload();
    } catch (error) {
      if (mounted.current) setSendError(`${feedbackError(error).message} Your message is still here.`);
    } finally {
      pending.current = false;
      if (mounted.current) setSending(false);
    }
  }
  const refresh = () => { history.reload(); if (selectedId) thread.reload(); };

  return <main className="feedback-page">
    <header className="feedback-page-heading"><span className="eyebrow">A LITTLE NOTE GOES A LONG WAY</span><h1>Player feedback</h1><p>Found a glitch, had an idea, or learned a useful trick? Send it to the owner.</p></header>
    {profile.isGuest && <aside className="feedback-account-note"><MessageCircle size={23} aria-hidden="true"/><div><strong>Keep the conversation with you.</strong><p>You can send feedback as a guest. Create an account to keep these messages across devices. Signing in to an existing account opens that account’s message history.</p><div className="feedback-account-actions"><button onClick={()=>onAccount('signup')}>Keep my progress</button><button onClick={()=>onAccount('signin')}>Sign in</button></div></div></aside>}
    <div className="feedback-columns">
      <section className="feedback-card" aria-labelledby="feedback-compose-heading">
        <div className="feedback-section-heading"><div><span className="eyebrow">WE’RE LISTENING</span><h2 id="feedback-compose-heading">Send a message</h2></div><MessageCircle size={27} aria-hidden="true"/></div>
        {receipt && <section className="feedback-receipt" role="status"><CheckCircle2 size={24} aria-hidden="true"/><div><h3 ref={receiptHeading} tabIndex={-1}>Feedback received</h3><p>{receipt.receipt}</p><p className="feedback-reference">Reference: {receipt.feedback.id}</p><button onClick={() => setSelectedId(receipt.feedback.id)}>View your message</button></div></section>}
        <form onSubmit={event => void send(event)} aria-busy={sending}>
          <fieldset disabled={sending}>
            <label htmlFor="feedback-category">Category<select id="feedback-category" value={fields.category} onChange={event => update('category', event.target.value as FeedbackCategory)}>{categories.map(category => <option value={category.value} key={category.value}>{category.label}</option>)}</select></label>
            <label htmlFor="feedback-subject">Subject<input id="feedback-subject" required minLength={3} maxLength={120} value={fields.subject} onChange={event => update('subject', event.target.value)} placeholder="A short description"/></label>
            <label htmlFor="feedback-message">Message<textarea id="feedback-message" required maxLength={4000} rows={7} value={fields.message} onChange={event => update('message', event.target.value)} placeholder="Tell us what happened or what you have in mind. For a glitch, include the steps that led to it." aria-describedby="feedback-message-help"/></label>
            <div className="feedback-field-help" id="feedback-message-help"><span>Share the details. Please leave out passwords and private account information.</span><span>{fields.message.length}/4000</span></div>
            <details className="feedback-optional"><summary>Add course or device details (optional)</summary>
              <label htmlFor="feedback-course">Course link or code (optional)<input id="feedback-course" maxLength={300} value={fields.courseUrl} onChange={event => update('courseUrl', event.target.value)} placeholder="A course link or 7-character code"/></label>
              <label htmlFor="feedback-device">Browser or device (optional)<input id="feedback-device" maxLength={300} value={fields.device} onChange={event => update('device', event.target.value)} placeholder="For example, Chrome on an Android phone"/></label>
            </details>
            {sendError && <div className="feedback-error" role="alert" ref={errorBox} tabIndex={-1}>{sendError}</div>}
            <button className="primary feedback-send" type="submit"><Send size={17} aria-hidden="true"/>{sending ? 'Sending feedback…' : sendError ? 'Retry sending' : 'Send feedback'}</button>
            <p className="feedback-help">You’ll get a receipt immediately. Replies from the owner appear in Your messages.</p>
          </fieldset>
        </form>
      </section>
      <section className="feedback-card feedback-history" aria-labelledby="feedback-history-heading" aria-busy={history.loading}>
        <div className="feedback-section-heading"><div><span className="eyebrow">YOUR PRIVATE CONVERSATIONS</span><h2 id="feedback-history-heading">Your messages</h2></div><button className="feedback-refresh" aria-label="Refresh messages" disabled={history.loading || thread.loading} onClick={refresh}><RefreshCw size={17} aria-hidden="true"/><span>Refresh</span></button></div>
        {history.error && <div role="alert" className="feedback-error">{history.error.message}<button onClick={history.reload}>Retry loading messages</button></div>}
        {history.loading && <p role="status" className="feedback-help">Loading your messages…</p>}
        {history.data && <><FeedbackRows items={history.data.items} selectedId={selectedId} onSelect={setSelectedId}/>{!history.data.items.length && <div className="feedback-empty"><MessageCircle size={32} aria-hidden="true"/><h3>No messages yet</h3><p>Your notes and replies from the owner will appear here.</p></div>}<FeedbackPagination data={history.data} loading={history.loading} onPage={setPage}/></>}
        {selectedId && <div className="feedback-detail-area" aria-busy={thread.loading}>
          {thread.loading && <p role="status">Opening your message…</p>}
          {thread.error && <div role="alert" className="feedback-error">{thread.error.message}<button onClick={thread.reload}>Retry opening message</button></div>}
          {thread.data && <FeedbackThread item={thread.data}/>}
        </div>}
      </section>
    </div>
  </main>;
}
