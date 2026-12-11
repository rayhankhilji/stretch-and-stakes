// Shared trial runner for the three games.
import * as N from './numbers.js';
import * as M from './memory.js';
import * as P from './patterns.js';
import { nowIso } from '../util.js';

export const TASKS = { N, M, P };

/**
 * Run one trial inside `host` (cleared first). Returns a trial record (spec: research-grade logging).
 * opts: {domain, level, phase, key, block, ctx, view}
 */
export async function runTrial(host, opts) {
  const { domain, level, phase, key, block = null, ctx, view } = opts;
  const task = TASKS[domain];
  const attempt = ctx.session.meta.resumes.length;
  const item = task.generate(level, ctx.rng(`${key}:r${attempt}`));
  const limitMs = task.limitMs(item);
  host.replaceChildren();
  if (globalThis.__SSA_TEST__) {
    Object.assign(globalThis.__SSA_TEST__, { item: { domain, level: item.level, answer: item.answer, seq: item.seq || null }, memoryReady: false, trialSeq: (globalThis.__SSA_TEST__.trialSeq || 0) + 1 });
  }
  const shownAt = nowIso();
  const r = await task.mount(host, item, { view, limitMs, turbo: ctx.params.turbo });
  const rec = {
    id: ctx.trialId(),
    phase,
    domain,
    block,
    level: item.level,
    item: domain === 'M' ? item.seq.join('-') : item.text.replace(/−/g, '-').replace(/×/g, 'x'),
    answer: domain === 'M' ? item.seq.join('-') : item.answer,
    response: Array.isArray(r.response) ? r.response.join('-') : r.response,
    correct: r.correct,
    rtMs: r.rtMs,
    timedOut: r.timedOut,
    rapid: task.isRapid(item, r) ? 1 : 0,
    limitMs,
    shownAt,
  };
  if (domain === 'M') { rec.span = item.span; rec.firstTapMs = r.firstTapMs; }
  if (domain === 'P') rec.rule = item.rule;
  return { rec, wrap: r.wrap, item };
}
