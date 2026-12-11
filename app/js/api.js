// Fetch wrappers for the Worker API (/api/*). Every call fails gracefully: callers get {ok:false} or an Error
// with .userMessage, never an unhandled rejection.

const BASE = '/api';
const MAX_BODY = 60000;
const ERROR_MARK = '[[SSA_ERROR]]';

export class ApiError extends Error {
  constructor(message, status = 0, userMessage) {
    super(message);
    this.status = status;
    this.userMessage = userMessage || message;
  }
}

function withTimeout(ms, outer) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(new DOMException('timeout', 'TimeoutError')), ms);
  if (outer) {
    if (outer.aborted) ctl.abort(outer.reason);
    else outer.addEventListener('abort', () => ctl.abort(outer.reason), { once: true });
  }
  return { signal: ctl.signal, clear: () => clearTimeout(t), ctl };
}

async function errorFrom(res) {
  let msg = '';
  try { msg = (await res.json()).error || ''; } catch { /* not JSON */ }
  const user = res.status === 429
    ? (msg || 'Too many requests right now. Please wait a minute and try again.')
    : res.status === 413 ? 'Your summary was too large to send.'
      : msg || 'The AI service is unavailable right now.';
  return new ApiError(`HTTP ${res.status}${msg ? ': ' + msg : ''}`, res.status, user);
}

function bodyOf(obj) {
  const s = JSON.stringify(obj);
  if (new TextEncoder().encode(s).length > MAX_BODY) throw new ApiError('Request too large', 413, 'Your data was too large to send for analysis.');
  return s;
}

let healthCache = null;
/** GET /api/health → {ok, ai}. Never throws. Cached for the page lifetime. */
export async function health({ timeout = 5000, fresh = false } = {}) {
  if (healthCache && !fresh) return healthCache;
  const t = withTimeout(timeout);
  try {
    const res = await fetch(`${BASE}/health`, { signal: t.signal, headers: { accept: 'application/json' }, cache: 'no-store' });
    if (!res.ok) return (healthCache = { ok: false, ai: false });
    const j = await res.json();
    return (healthCache = { ok: !!j.ok, ai: !!j.ai });
  } catch {
    return (healthCache = { ok: false, ai: false });
  } finally {
    t.clear();
  }
}

/** POST /api/probe → [q1, q2]. Throws ApiError on any failure. */
export async function probe(payload, { timeout = 25000 } = {}) {
  const t = withTimeout(timeout);
  try {
    const res = await fetch(`${BASE}/probe`, { method: 'POST', signal: t.signal, headers: { 'content-type': 'application/json' }, body: bodyOf(payload) });
    if (!res.ok) throw await errorFrom(res);
    const j = await res.json();
    const q = (j.questions || []).filter((x) => typeof x === 'string' && x.trim()).slice(0, 2);
    if (q.length < 2) throw new ApiError('Bad probe response', 502);
    return q.map((x) => x.trim().slice(0, 400));
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(String(e?.message || e), 0, e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'The request timed out.' : 'Could not reach the server.');
  } finally {
    t.clear();
  }
}

/**
 * POST a JSON body and read a streamed text/plain response.
 * onText(fullTextSoFar, delta) is called for every chunk. Resolves with the full text.
 * Timeouts: firstByte (waiting for the first chunk) and idle (between chunks).
 */
export async function streamText(path, payload, { onText, signal, firstByte = 60000, idle = 45000 } = {}) {
  const ctl = new AbortController();
  if (signal) signal.addEventListener('abort', () => ctl.abort(signal.reason), { once: true });
  let timer = setTimeout(() => ctl.abort(new DOMException('timeout', 'TimeoutError')), firstByte);
  const reset = () => { clearTimeout(timer); timer = setTimeout(() => ctl.abort(new DOMException('timeout', 'TimeoutError')), idle); };
  let text = '';
  try {
    const res = await fetch(`${BASE}${path}`, { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', accept: 'text/plain' }, body: bodyOf(payload) });
    if (!res.ok) throw await errorFrom(res);
    if (!res.body) {
      text = await res.text();
      onText?.(text, text);
    } else {
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        reset();
        const delta = dec.decode(value, { stream: true });
        if (!delta) continue;
        text += delta;
        onText?.(cleanText(text), delta);
      }
      const tail = dec.decode();
      if (tail) { text += tail; onText?.(cleanText(text), tail); }
    }
    const k = text.indexOf(ERROR_MARK);
    if (k >= 0) {
      const msg = text.slice(k + ERROR_MARK.length).trim() || 'The analysis stopped early.';
      throw Object.assign(new ApiError('stream error: ' + msg, 502, msg), { partial: text.slice(0, k).trim() });
    }
    return text;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    const aborted = e?.name === 'AbortError' || e?.name === 'TimeoutError';
    const user = signal?.aborted ? 'Stopped.' : aborted ? 'The connection timed out.' : 'The connection to the server was lost.';
    throw Object.assign(new ApiError(String(e?.message || e), 0, user), { partial: cleanText(text) });
  } finally {
    clearTimeout(timer);
  }
}

/** Hide an in-stream error marker from the progressive render. */
export function cleanText(t) {
  const k = t.indexOf(ERROR_MARK);
  return k >= 0 ? t.slice(0, k).trimEnd() : t;
}

export const teardown = (summary, opts) => streamText('/teardown', { summary }, opts);

export function chat(summary, teardownText, messages, opts) {
  // Keep the request under the Worker's 60 KB limit: trim the teardown first, then the oldest turns.
  let td = teardownText || '';
  let msgs = messages.slice();
  const size = () => new TextEncoder().encode(JSON.stringify({ summary, teardown: td, messages: msgs })).length;
  while (size() > MAX_BODY - 500 && td.length > 2000) td = td.slice(0, Math.floor(td.length * 0.8));
  while (size() > MAX_BODY - 500 && msgs.length > 1) msgs = msgs.slice(msgs[0].role === 'user' && msgs.length > 2 ? 2 : 1);
  return streamText('/chat', { summary, teardown: td, messages: msgs }, opts);
}
