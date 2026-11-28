import {useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import {ChevronLeft, ChevronRight, MessageCircle} from 'lucide-react';
import type {FeedbackCategory, FeedbackItem, FeedbackPage, FeedbackStatus} from '@infini-golf/shared';
import {api} from './api';

export const categories: {value: FeedbackCategory; label: string}[] = [
  {value: 'glitch', label: 'Glitch'}, {value: 'idea', label: 'Idea'},
  {value: 'tip', label: 'Tip'}, {value: 'other', label: 'Other'},
];
export const statuses: {value: FeedbackStatus; label: string}[] = [
  {value: 'new', label: 'New'}, {value: 'reviewing', label: 'Reviewing'},
  {value: 'planned', label: 'Planned'}, {value: 'resolved', label: 'Resolved'},
];
export const statusLabel = (value: FeedbackStatus) => statuses.find(status => status.value === value)?.label || value;
export const categoryLabel = (value: FeedbackCategory) => categories.find(category => category.value === value)?.label || value;
export type FeedbackError = {message: string; status?: number};
export function feedbackError(error: unknown): FeedbackError {
  const value = error as {message?: string; status?: number};
  return {
    message: error instanceof TypeError || !value?.message || value.message.includes('Your local draft is safe')
      ? 'We could not reach the clubhouse. Please try again.' : value.message,
    status: value?.status,
  };
}
export const accessDenied = (error?: FeedbackError | null) => error?.status === 401 || error?.status === 403;
const when = (value: string) => new Date(value).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'});

/** Cancel obsolete reads so a slower previous page cannot replace the current one. */
export function useFeedbackResource<T>(path?: string) {
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(!!path);
  const [error, setError] = useState<FeedbackError | null>(null);
  const [revision, setRevision] = useState(0);
  const previousPath = useRef<string | undefined>(undefined);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    if (path !== previousPath.current) setData(undefined);
    previousPath.current = path;
    setError(null);
    if (!path) { setLoading(false); return; }
    setLoading(true);
    void api<T>(path, {signal: controller.signal}).then(value => {
      if (!controller.signal.aborted) setData(value);
    }).catch(reason => {
      if (controller.signal.aborted) return;
      const problem = feedbackError(reason);
      if (accessDenied(problem)) setData(undefined);
      setError(problem);
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [path, revision]);
  return {data, setData, loading, error, reload};
}

export function FeedbackStatusBadge({status}: {status: FeedbackStatus}) {
  return <span className={`feedback-status feedback-status-${status}`}>{statusLabel(status)}</span>;
}

export function FeedbackRows({items, selectedId, disabled, onSelect, showAuthor = false}: {
  items: FeedbackItem[]; selectedId?: string; disabled?: boolean; onSelect: (id: string) => void; showAuthor?: boolean;
}) {
  return <ul className="feedback-list">{items.map(item => <li key={item.id}>
    <button className={selectedId === item.id ? 'feedback-row is-selected' : 'feedback-row'}
      aria-label={`Open feedback: ${item.subject}`} aria-pressed={selectedId === item.id}
      disabled={disabled} onClick={() => onSelect(item.id)}>
      <span className="feedback-row-heading"><strong>{item.subject}</strong><FeedbackStatusBadge status={item.status}/></span>
      <span className="feedback-row-meta"><span>{categoryLabel(item.category)}</span><time dateTime={item.createdAt}>{when(item.createdAt)}</time></span>
      {showAuthor && item.author && <span className="feedback-row-author">{item.author.name}{item.author.isGuest ? ' · Guest' : ''}</span>}
      <span className="feedback-reply-count"><MessageCircle size={14} aria-hidden="true"/>{item.replies.length ? `${item.replies.length} ${item.replies.length === 1 ? 'reply' : 'replies'}` : 'Awaiting a reply'}</span>
    </button>
  </li>)}</ul>;
}

export function FeedbackPagination({data, loading, onPage}: {data: FeedbackPage; loading: boolean; onPage: (page: number) => void}) {
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
  return <nav className="feedback-pagination" aria-label="Feedback pages">
    <button disabled={loading || data.page <= 1} onClick={() => onPage(data.page - 1)}><ChevronLeft size={16} aria-hidden="true"/>Previous page</button>
    <span>Page {data.page} of {totalPages}<small>{data.total} {data.total === 1 ? 'message' : 'messages'}</small></span>
    <button disabled={loading || data.page >= totalPages} onClick={() => onPage(data.page + 1)}>Next page<ChevronRight size={16} aria-hidden="true"/></button>
  </nav>;
}

export function FeedbackThread({item, showAuthor = false, children}: {item: FeedbackItem; showAuthor?: boolean; children?: ReactNode}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [item.id]);
  return <section className="feedback-thread" aria-label="Feedback conversation">
    <div className="feedback-thread-heading"><span className="eyebrow">{categoryLabel(item.category)}</span><FeedbackStatusBadge status={item.status}/></div>
    <h3 ref={heading} tabIndex={-1}>{item.subject}</h3>
    <dl className="feedback-details">
      <div><dt>Reference</dt><dd className="feedback-reference">{item.id}</dd></div>
      <div><dt>Sent</dt><dd><time dateTime={item.createdAt}>{when(item.createdAt)}</time></dd></div>
      {showAuthor && item.author && <div><dt>Player</dt><dd>{item.author.name}{item.author.isGuest ? ' · Guest' : ''}</dd></div>}
      {item.courseUrl && <div><dt>Course link or code</dt><dd>{item.courseUrl}</dd></div>}
      {item.device && <div><dt>Browser or device</dt><dd>{item.device}</dd></div>}
    </dl>
    <p className="feedback-message">{item.message}</p>
    <div className="feedback-replies" aria-label="Replies">
      {item.replies.length === 0 ? <p className="feedback-help">No reply yet. Replies from the owner will appear here.</p> : [...item.replies].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(reply =>
        <article className="feedback-reply" key={reply.id}><h4>Reply from the owner</h4><time dateTime={reply.createdAt}>{when(reply.createdAt)}</time><p className="feedback-message">{reply.message}</p></article>)}
    </div>
    {children}
  </section>;
}
