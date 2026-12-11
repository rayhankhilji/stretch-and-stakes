// Session object + localStorage autosave/resume (key ssa.session.v1, schema versioned).
import { nowIso } from './util.js';
import { randomSeed } from './rng.js';

export const STORAGE_KEY = 'ssa.session.v1';
export const SCHEMA = 1;
export const APP_VERSION = '1.0.0';
export const CONDITIONS = ['outcome', 'process', 'control'];

export function parseParams(search = (typeof location !== 'undefined' ? location.search : '')) {
  const p = new URLSearchParams(search);
  // The debug jump menu (synthetic data, skip ahead) only works on a local copy, never on the public site.
  const local = typeof location === 'undefined' || ['localhost', '127.0.0.1'].includes(location.hostname);
  const fastV = p.get('fast');
  const seed = p.get('seed');
  const cond = p.get('condition');
  return {
    fast: fastV === '1' || fastV === '2',
    turbo: fastV === '2', // test-only: also speeds up memory flashes and pauses
    seed: seed !== null && seed !== '' && Number.isFinite(Number(seed)) ? Number(seed) : null,
    condition: CONDITIONS.includes(cond) ? cond : null,
    debug: local && p.get('debug') === '1',
    fresh: p.get('fresh') === '1',
  };
}

function makeId() {
  const a = new Uint8Array(6);
  (globalThis.crypto || { getRandomValues: (x) => x.map(() => Math.floor(Math.random() * 256)) }).getRandomValues(a);
  return 'S' + Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function newSession(params) {
  return {
    schema: SCHEMA,
    app: 'stretch-stakes-assessment',
    version: APP_VERSION,
    meta: {
      id: makeId(),
      seed: params.seed ?? randomSeed(),
      fast: params.fast,
      debug: params.debug,
      conditionForced: params.condition,
      startedAt: nowIso(),
      updatedAt: nowIso(),
      completedAt: null,
      resumes: [],
      moduleTimes: {},
      trialCounter: 0,
      viewport: typeof innerWidth !== 'undefined' ? `${innerWidth}x${innerHeight}` : null,
    },
    progress: { module: 'welcome' },
    consent: null,
    goal: null,
    profile: { idx: 0, responses: { ipip: {}, ssi: {}, rses: {}, im: {} }, order: null, scores: null },
    calibration: { domains: {} },
    imagery: null,
    challenge: { blocks: [], totalPoints: 0, bonusDecisions: [], finished: false },
    bps: null,
    final: null,
    results: { teardown: null, chat: [] },
    flags: {},
  };
}

/** Migrate older stored schemas forward (only v1 exists today). */
function migrate(s) {
  if (!s || typeof s !== 'object') return null;
  if (s.schema === SCHEMA) return s;
  return null; // unknown schema: start afresh rather than mis-read data
}

export function loadSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return migrate(JSON.parse(raw));
  } catch {
    return null;
  }
}

let saveFailed = false;
export function saveSession(s) {
  s.meta.updatedAt = nowIso();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch (e) {
    if (!saveFailed) { saveFailed = true; console.warn('Autosave unavailable:', e?.name || e); }
  }
}

export function clearSession() {
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
}

export function nextTrialId(s) {
  s.meta.trialCounter = (s.meta.trialCounter || 0) + 1;
  return s.meta.trialCounter;
}
