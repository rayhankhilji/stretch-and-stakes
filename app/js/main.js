// Router / state machine: runs the modules in order, autosaves, resumes, shows progress.
import { parseParams, loadSession, saveSession, newSession, clearSession, nextTrialId } from './state.js';
import { makeRng } from './rng.js';
import { mount, toast, info } from './ui.js';
import { esc, nowIso } from './util.js';
import * as welcome from './modules/welcome.js';
import * as goal from './modules/goal.js';
import * as profile from './modules/profile.js';
import * as calibration from './modules/calibration.js';
import * as imagery from './modules/imagery.js';
import * as challenge from './modules/challenge.js';
import * as bps from './modules/bps.js';
import * as final from './modules/final.js';
import * as results from './modules/results.js';

export const MODULES = [
  { id: 'welcome', title: 'Welcome', min: 1, mod: welcome },
  { id: 'goal', title: 'Your goal', min: 1.5, mod: goal },
  { id: 'profile', title: 'Profile', min: 6, mod: profile },
  { id: 'calibration', title: 'Skill games', min: 7.5, mod: calibration },
  { id: 'imagery', title: 'Imagery', min: 3, mod: imagery },
  { id: 'challenge', title: 'Challenge Round', min: 10, mod: challenge },
  { id: 'bps', title: 'Best Possible Self', min: 6, mod: bps },
  { id: 'final', title: 'Final questions', min: 1, mod: final },
  { id: 'results', title: 'Your results', min: 0, mod: results },
];
const idx = (id) => MODULES.findIndex((m) => m.id === id);

const params = parseParams();
let S = null;
let runToken = 0;
let backHandler = null;
let moduleFrac = 0;

/* ---------------- progress bar ---------------- */
function renderTopbar() {
  const bar = document.getElementById('progress');
  if (!bar.dataset.built) {
    bar.innerHTML = MODULES.slice(1, -1).map((m) => `<span class="seg" data-m="${m.id}" title="${esc(m.title)}"><span class="seg-fill"></span></span>`).join('');
    bar.dataset.built = '1';
  }
}
function updateProgress() {
  if (!S) return;
  const cur = S.progress.module;
  const ci = idx(cur);
  document.querySelectorAll('#progress .seg').forEach((seg) => {
    const i = idx(seg.dataset.m);
    const f = i < ci ? 1 : i === ci ? moduleFrac : 0;
    seg.querySelector('.seg-fill').style.transform = `scaleX(${Math.max(0, Math.min(1, f))})`;
    seg.classList.toggle('current', i === ci);
  });
  const m = MODULES[ci];
  let left = 0;
  MODULES.forEach((x, i) => { if (i > ci) left += x.min; });
  left += (m?.min || 0) * (1 - moduleFrac);
  const label = document.getElementById('progress-label');
  if (cur === 'results') label.textContent = 'Your results';
  else if (cur === 'welcome') label.textContent = 'About 30–35 minutes';
  else label.innerHTML = `<span class="pl-mod">${esc(m.title)}</span><span class="pl-sep"> · </span><span class="pl-left">${left < 1 ? 'under a minute left' : `about ${Math.round(left)} min left`}</span>`;
  const pb = document.getElementById('progress');
  const total = MODULES.reduce((s, x) => s + x.min, 0);
  pb.setAttribute('aria-valuenow', String(Math.round(100 * (1 - left / total))));
}

/* ---------------- module context ---------------- */
function makeCtx(token, moduleId) {
  return {
    get session() { return S; },
    params,
    alive: () => token === runToken,
    save: () => { if (token === runToken) saveSession(S); },
    progress: (f) => { if (token === runToken) { moduleFrac = f; updateProgress(); } },
    rng: (key) => makeRng(S.meta.seed, key),
    trialId: () => nextTrialId(S),
    setBack: (fn) => { backHandler = fn; },
    restart: () => restart(),
    moduleId,
  };
}

async function runModule(id) {
  const token = ++runToken;
  backHandler = null;
  moduleFrac = 0;
  S.progress.module = id;
  S.meta.moduleTimes[id] ||= { start: nowIso(), end: null };
  saveSession(S);
  document.body.dataset.module = id;
  updateProgress();
  const m = MODULES[idx(id)];
  try {
    await m.mod.run(makeCtx(token, id));
  } catch (e) {
    if (token !== runToken) return;
    console.error(e);
    mount(`<h1>Something went wrong</h1><p>Sorry, this screen failed to load. Your answers so far are saved in this browser.</p>
      <div class="actions"><button class="btn primary" id="retry">Try again</button></div>`);
    document.getElementById('retry').addEventListener('click', () => runModule(id));
    return;
  }
  if (token !== runToken) return;
  S.meta.moduleTimes[id].end = nowIso();
  const next = MODULES[idx(id) + 1];
  if (next) runModule(next.id);
}

function restart() {
  clearSession();
  const u = new URL(location.href);
  u.searchParams.delete('fresh');
  location.replace(u.toString());
}

/* ---------------- history: browser Back steps back inside questionnaires ---------------- */
function installHistoryGuard() {
  history.replaceState({ ssa: 'base' }, '');
  history.pushState({ ssa: 'guard' }, '');
  window.addEventListener('popstate', () => {
    const handled = backHandler ? backHandler() : false;
    history.pushState({ ssa: 'guard' }, '');
    if (!handled) toast('Your progress is saved. Use the buttons on the page to move on.');
  });
}

/* ---------------- debug jump menu ---------------- */
async function installDebug() {
  const { fillBefore } = await import('./synthetic.js');
  const d = document.createElement('details');
  d.className = 'debug-menu';
  d.innerHTML = `<summary>Debug</summary><div class="debug-list">${MODULES.map((m) => `<button type="button" data-m="${m.id}">${esc(m.title)}</button>`).join('')}
    <button type="button" data-reset="1">Reset session</button></div>`;
  document.body.appendChild(d);
  d.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.reset) { restart(); return; }
    const id = b.dataset.m;
    fillBefore(S, id, MODULES.map((m) => m.id));
    saveSession(S);
    d.open = false;
    runModule(id);
  });
}

/* ---------------- boot ---------------- */
async function boot() {
  renderTopbar();
  if (params.fresh) clearSession();
  const saved = loadSession();
  if (params.fast || params.debug) {
    window.__SSA__ = { get session() { return S; }, params, MODULES };
    window.__SSA_TEST__ = window.__SSA_TEST__ || {};
  }
  installHistoryGuard();
  if (params.debug) installDebug();
  if (saved && saved.progress?.module && saved.progress.module !== 'welcome') {
    S = saved;
    updateProgress();
    if (S.progress.module === 'results') { runModule('results'); return; }
    const m = MODULES[idx(S.progress.module)];
    const r = await info({
      eyebrow: 'Welcome back',
      title: 'Pick up where you left off?',
      html: `<p>Your answers are saved in this browser. You were in <strong>${esc(m?.title || 'the study')}</strong>. If you were in the middle of a game, that round will restart cleanly.</p>`,
      button: 'Resume',
      secondary: 'Start again',
    });
    if (r.choice === 'secondary') { restart(); return; }
    S.meta.resumes.push({ at: nowIso(), module: S.progress.module });
    runModule(S.progress.module);
    return;
  }
  S = newSession(params);
  saveSession(S);
  runModule('welcome');
}

boot();
