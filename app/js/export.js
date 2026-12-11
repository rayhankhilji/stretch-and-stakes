// Exports: full JSON session, CSV of trials (one row per trial), plain-text report.
import { round } from './util.js';

export const CSV_COLUMNS = [
  'session_id', 'seed', 'fast_mode', 'condition', 'condition_assignment', 'goal_category', 'env_type',
  'K_N', 'K_M', 'K_P', 'trial_id', 'phase', 'domain', 'block', 'bonus_block', 'is_spike', 'trial_in_block',
  'chosen_level', 'presented_level', 'level', 'item', 'correct_answer', 'response', 'correct', 'rt_ms', 'timed_out', 'rapid',
  'limit_ms', 'span', 'first_tap_ms', 'rule', 'shown_at', 'prior_mean', 'prior_sd', 'discarded',
  'predicted', 'predicted_revised', 'confidence', 'block_correct', 'block_points', 'running_total',
  'absorption', 'challenge_skill', 'threat', 'state_stakes',
];

export function csvCell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? '1' : '0';
  let s = String(v);
  // Block spreadsheet formula injection in free-text cells (plain negative numbers are left alone).
  if (typeof v === 'string' && /^[=+@\t\r-]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function buildCSV(S) {
  const cd = S.calibration?.domains || {};
  const base = {
    session_id: S.meta.id, seed: S.meta.seed, fast_mode: S.meta.fast ? 1 : 0, condition: S.imagery?.condition, condition_assignment: S.imagery?.assignment,
    goal_category: S.goal?.category, env_type: S.goal?.envType,
    K_N: round(cd.N?.K, 4), K_M: round(cd.M?.K, 4), K_P: round(cd.P?.K, 4),
  };
  const rows = [];
  const tr = (t, extra = {}) => ({
    ...base, trial_id: t.id, phase: t.phase, domain: t.domain, level: t.level, item: t.item, correct_answer: t.answer, response: t.response,
    correct: t.correct, rt_ms: t.rtMs, timed_out: t.timedOut, rapid: t.rapid, limit_ms: t.limitMs, span: t.span, first_tap_ms: t.firstTapMs,
    rule: t.rule, shown_at: t.shownAt, prior_mean: t.priorMean, prior_sd: t.priorSd, ...extra,
  });
  for (const d of ['N', 'M', 'P']) {
    (cd[d]?.practice || []).forEach((t) => rows.push(tr(t)));
    (cd[d]?.trials || []).forEach((t) => rows.push(tr(t)));
  }
  for (const b of S.challenge?.blocks || []) {
    const bx = {
      block: b.n, bonus_block: b.bonus ? 1 : 0, is_spike: b.spike ? 1 : 0, chosen_level: b.chosen, presented_level: b.presented,
      predicted: b.predicted, predicted_revised: b.predictedRevised, confidence: b.confidence, block_correct: b.correct,
      block_points: b.points, running_total: b.runningTotal, absorption: b.ratings?.absorption, challenge_skill: b.ratings?.challengeSkill,
      threat: b.ratings?.threat, state_stakes: b.ratings?.stateStakes,
    };
    (b.trials || []).forEach((t, i) => rows.push(tr(t, { ...bx, trial_in_block: i + 1, discarded: 0 })));
    (b.discarded || []).forEach((t, i) => rows.push(tr(t, { ...bx, trial_in_block: i + 1, discarded: 1 })));
  }
  return [CSV_COLUMNS.join(','), ...rows.map((r) => CSV_COLUMNS.map((c) => csvCell(r[c])).join(','))].join('\r\n') + '\r\n';
}

export function download(filename, text, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 2000);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}
