// Module 8: results. Local dashboard first (instant), then the streamed AI teardown, follow-up chat and exports.
import { mount } from '../ui.js';
import { esc, isNum, nowIso, deepClone } from '../util.js';
import { analyse, TYPE_KEYS } from '../analysis.js';
import { renderDashboard, plainTextReport, CITATION_TEXT } from '../report.js';
import { buildSummary, summaryBytes } from '../summary.js';
import { buildCSV, download, copyText } from '../export.js';
import * as api from '../api.js';
import { marked } from '../../vendor/marked.min.js';
import DOMPurify from '../../vendor/purify.min.js';

const MAX_CHAT_TURNS = 10;
marked.setOptions({ gfm: true, breaks: false });
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') { node.setAttribute('target', '_blank'); node.setAttribute('rel', 'noopener noreferrer'); }
});
export const renderMarkdown = (md) => DOMPurify.sanitize(marked.parse(md || ''), { USE_PROFILES: { html: true }, FORBID_TAGS: ['style', 'img', 'iframe', 'form', 'input'], FORBID_ATTR: ['style'] });

/** Load the model team's inference module. Any failure → null (the SBI panel is hidden). */
async function loadModel(S, A) {
  let m;
  try {
    m = await import('../sbi.js');
    await m.loadSBI(new URL('../../data/sbi_weights.json', import.meta.url).href);
  } catch {
    return null;
  }
  const out = { mod: m };
  try {
    const r = await m.infer(A.features);
    if (r && r.types && TYPE_KEYS.every((k) => isNum(r.types[k]))) {
      out.result = r;
      out.topType = TYPE_KEYS.slice().sort((a, b) => r.types[b] - r.types[a])[0];
    }
  } catch { /* no inference */ }
  const envType = S.goal?.envType || 'steady';
  const s = S.goal?.s ?? 1.0;
  out.Sest = isNum(out.result?.S?.mean) ? out.result.S.mean : A.levers.stakes / 100;
  out.userDelta = isNum(out.result?.delta?.mean) ? out.result.delta.mean : A.features.f_stretch_mean;
  try {
    if (m.loadDeltaStar) await m.loadDeltaStar(new URL('../../data/delta_star.json', import.meta.url).href);
    const ds = await m.deltaStar(envType, out.Sest, s);
    out.deltaStar = isNum(ds) ? ds : isNum(ds?.value) ? ds.value : null;
    const curve = [];
    for (let i = 0; i <= 80; i++) {
      const d = -1.5 + i * 0.05;
      const y = await m.relAchievement(envType, out.Sest, s, d);
      if (isNum(y)) curve.push({ d: +d.toFixed(2), y });
    }
    out.curve = curve.length > 10 ? curve : null;
  } catch { out.curve = null; out.deltaStar = out.deltaStar ?? null; }
  if (!out.result && !out.curve) return null;
  return out;
}

export async function run(ctx) {
  const S = ctx.session;
  S.meta.completedAt ||= nowIso();
  ctx.progress(1);
  const A = analyse(S);
  const v = mount('<div class="report" id="report"><p class="muted">Preparing your report…</p></div>', { cls: 'report-shell' });
  const main = document.getElementById('main');
  main.classList.add('wide');
  // The report is a page of cards, not one card: unwrap the shell.
  v.el.classList.remove('card', 'enter');
  const root = v.el.querySelector('#report');
  root.replaceChildren();
  let model = null;
  try { model = await loadModel(S, A); } catch { model = null; }
  if (!ctx.alive()) return;
  renderDashboard(root, S, A, model);
  if (globalThis.__SSA__) globalThis.__SSA__.analysis = { A, model };

  const summary = buildSummary(S, A, model);
  S.results ||= { teardown: null, chat: [] };
  S.results.summaryBytes = summaryBytes(summary);
  ctx.save();

  aiSection(root, ctx, S, A, model, summary, v);
  exportSection(root, S, A, model, v);
  const foot = document.createElement('p');
  foot.className = 'report-foot';
  foot.innerHTML = 'Stretch–Stakes Assessment · Rayhan Khilji &amp; Yusuf Muhamed · Your data stay in this browser. <button type="button" class="btn ghost small" id="restart">Start a new session</button>';
  root.appendChild(foot);
  v.on(foot.querySelector('#restart'), 'click', () => { if (confirm('Start again? This clears your saved answers from this browser (download them first if you want to keep them).')) ctx.restart(); });
  await new Promise(() => { /* results is the last screen */ });
}

/* ------------------------------------------------------------------ */
function aiSection(root, ctx, S, A, model, summary, view) {
  const card = document.createElement('section');
  card.className = 'card ai-card';
  card.id = 'ai';
  card.innerHTML = `<div class="ai-head"><h2 style="margin:0">Your teardown</h2><span class="ai-badge">Written by Claude</span></div>
    <p class="muted small" style="margin-top:6px">An AI reading of your results through the lens of Stretch–Stakes Theory. It can be wrong; weigh it against your own judgement.</p>
    <div class="ai-body"></div>`;
  root.appendChild(card);
  const body = card.querySelector('.ai-body');
  const chatCard = document.createElement('section');
  chatCard.className = 'card chat-card';
  chatCard.id = 'chat';
  chatCard.hidden = true;
  root.appendChild(chatCard);

  const R = S.results;
  const showOptIn = () => {
    body.innerHTML = `<p>You chose not to use the AI analysis, so nothing has been sent anywhere. Everything above was computed on your device.</p>
      <p class="small muted">If you change your mind: an anonymised summary of your results (scores, game data and your written answers; no name or email) is sent through our server to Anthropic’s Claude API.</p>
      <div class="actions"><button class="btn" id="optin">Send my anonymised summary for an AI teardown</button></div>`;
    view.on(body.querySelector('#optin'), 'click', () => { S.consent.ai = true; S.consent.aiLaterAt = nowIso(); ctx.save(); start(); });
  };
  const unavailable = (msg) => {
    body.innerHTML = `<p class="ai-error">${esc(msg || 'AI analysis isn’t available right now.')} Your full report above was computed on your device and is unaffected.</p>
      <div class="actions"><button class="btn small" id="retry">Try again</button></div>`;
    view.on(body.querySelector('#retry'), 'click', () => start(true));
  };
  const renderTeardown = (text, streaming) => {
    let md = body.querySelector('.md');
    if (!md) { body.innerHTML = '<div class="md"></div>'; md = body.querySelector('.md'); }
    md.innerHTML = renderMarkdown(text);
    md.classList.toggle('streaming', !!streaming);
  };

  let running = false;
  async function start(fresh = false) {
    if (running) return;
    running = true;
    body.innerHTML = '<div class="ai-status"><div class="thinking"><span></span><span></span><span></span></div><span>Checking the AI service…</span></div>';
    const h = await api.health({ fresh });
    if (!view.alive) return;
    if (!h.ai) { running = false; R.teardown = { status: 'unavailable', at: nowIso() }; ctx.save(); unavailable(); return; }
    body.querySelector('.ai-status span:last-child').textContent = 'Claude is reading your results and thinking…';
    let pending = null, scheduled = false;
    try {
      const text = await api.teardown(summary, {
        onText: (t) => {
          pending = t;
          if (!scheduled) { scheduled = true; requestAnimationFrame(() => { scheduled = false; if (view.alive && pending) renderTeardown(pending, true); }); }
        },
      });
      if (!view.alive) return;
      R.teardown = { status: 'done', text, at: nowIso() };
      ctx.save();
      renderTeardown(text, false);
      showChat();
    } catch (e) {
      if (!view.alive) return;
      const partial = e.partial || '';
      R.teardown = { status: 'error', text: partial, error: e.userMessage, at: nowIso() };
      ctx.save();
      if (partial) {
        renderTeardown(partial, false);
        const p = document.createElement('p');
        p.className = 'ai-error';
        p.textContent = `The teardown stopped early: ${e.userMessage}`;
        body.appendChild(p);
        const b = document.createElement('button');
        b.className = 'btn small'; b.textContent = 'Try again';
        body.appendChild(b);
        view.on(b, 'click', () => start(true));
        showChat();
      } else unavailable(e.userMessage);
    } finally {
      running = false;
    }
  }

  function showChat() {
    chatCard.hidden = false;
    if (chatCard.dataset.ready) return;
    chatCard.dataset.ready = '1';
    chatCard.innerHTML = `<h2 style="margin-top:0">Ask a follow-up</h2>
      <p class="muted small">Up to ${MAX_CHAT_TURNS} questions. Each one sends your anonymised summary, the teardown and this conversation.</p>
      <div class="chat-log" aria-live="polite"></div>
      <div class="suggest"></div>
      <form class="chat-form"><label class="sr-only" for="chat-in">Your question</label>
        <textarea id="chat-in" rows="2" maxlength="1500" placeholder="e.g. What is the one thing I should change first?"></textarea>
        <button class="btn primary" type="submit">Send</button></form>
      <p class="chat-meta"></p>`;
    const log = chatCard.querySelector('.chat-log'), formEl = chatCard.querySelector('form'), input = chatCard.querySelector('textarea'), meta = chatCard.querySelector('.chat-meta'), sug = chatCard.querySelector('.suggest');
    const addMsg = (role, content) => {
      const d = document.createElement('div');
      d.className = 'msg ' + role;
      if (role === 'user') d.textContent = content;
      else d.innerHTML = `<div class="md">${renderMarkdown(content)}</div>`;
      log.appendChild(d);
      return d;
    };
    const turns = () => R.chat.filter((m) => m.role === 'user').length;
    let busy = false;
    const updMeta = () => {
      const left = MAX_CHAT_TURNS - turns();
      meta.textContent = left > 0 ? `${left} question${left === 1 ? '' : 's'} left.` : 'You have used all your follow-up questions.';
      formEl.querySelector('button').disabled = left <= 0 || busy;
      input.disabled = left <= 0;
      sug.hidden = turns() > 0;
    };
    R.chat.forEach((m) => addMsg(m.role, m.content));
    ['What should I change first?', 'Why is my Stakes score where it is?', 'How does this apply to my goal?'].forEach((q) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = q;
      view.on(b, 'click', () => { input.value = q; formEl.requestSubmit(); });
      sug.appendChild(b);
    });
    updMeta();
    view.on(input, 'keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); formEl.requestSubmit(); } });
    view.on(formEl, 'submit', async (e) => {
      e.preventDefault();
      const q = input.value.trim();
      if (!q || busy || turns() >= MAX_CHAT_TURNS) return;
      busy = true;
      formEl.querySelector('button').disabled = true;
      input.value = '';
      R.chat.push({ role: 'user', content: q.slice(0, 1500), at: nowIso() });
      ctx.save();
      addMsg('user', q);
      updMeta();
      const a = addMsg('assistant', '');
      const md = a.querySelector('.md');
      md.innerHTML = '<div class="thinking"><span></span><span></span><span></span></div>';
      try {
        const messages = R.chat.map((m) => ({ role: m.role, content: m.content }));
        const text = await api.chat(summary, R.teardown?.text || '', messages, {
          onText: (t) => { md.innerHTML = renderMarkdown(t); md.classList.add('streaming'); },
        });
        md.classList.remove('streaming');
        md.innerHTML = renderMarkdown(text);
        R.chat.push({ role: 'assistant', content: text, at: nowIso() });
      } catch (err) {
        md.classList.remove('streaming');
        const partial = err.partial || '';
        md.innerHTML = renderMarkdown(partial);
        const p = document.createElement('p');
        p.className = 'ai-error';
        p.textContent = `Sorry, that didn’t work: ${String(err.userMessage || 'unknown error').replace(/\.+$/, '')}.${partial ? '' : ' Your question was not counted.'}`;
        md.appendChild(p);
        if (partial) R.chat.push({ role: 'assistant', content: partial, at: nowIso() });
        else R.chat.pop(); // drop the unanswered question so it can be asked again
      }
      ctx.save();
      busy = false;
      updMeta();
    });
  }

  // Initial state
  if (R.teardown?.status === 'done' && R.teardown.text) { renderTeardown(R.teardown.text, false); showChat(); }
  else if (!S.consent?.ai) showOptIn();
  else start();
}

/* ------------------------------------------------------------------ */
function exportSection(root, S, A, model, view) {
  const card = document.createElement('section');
  card.className = 'card export-card';
  card.id = 'export';
  card.innerHTML = `<h2 style="margin-top:0">Keep your data</h2>
    <p class="small muted">Everything is stored only in this browser. Download a copy if you want to keep it or share it with the researchers.</p>
    <div class="export-row">
      <button class="btn" id="x-json">Download full session (JSON)</button>
      <button class="btn" id="x-csv">Download trials (CSV)</button>
      <button class="btn" id="x-copy">Copy report text</button>
    </div>
    <p class="status-line" role="status"></p>
    <h3>How to cite</h3>
    <p class="cite">Khilji, R., &amp; Muhamed, Y. (2026). <em>Stretch and stakes: A computational catastrophe theory of self-belief, flow, and achievement across domains</em> [Manuscript in preparation].</p>
    <p class="caveat">Not diagnostic: this is a research instrument, not a clinical or occupational assessment. Simulation-trained estimates: the model behind the type and the curve was trained on simulated agents and has not yet been validated on human data. Single session: one sitting is a snapshot; scores move with mood, sleep and practice.</p>`;
  root.appendChild(card);
  const status = card.querySelector('.status-line');
  const stamp = new Date().toISOString().slice(0, 10);
  view.on(card.querySelector('#x-json'), 'click', () => {
    const data = { exportedAt: nowIso(), session: deepClone(S), analysis: { features: A.features, levers: A.levers, zone: A.zone, gaps: A.gaps, efficiency: A.efficiency, flowPeak: A.flow.peak, speed: A.speed, sbi: model?.result || null, deltaStar: model?.deltaStar ?? null } };
    download(`ssa_${S.meta.id}_${stamp}.json`, JSON.stringify(data, null, 2), 'application/json');
    status.textContent = 'JSON downloaded.';
  });
  view.on(card.querySelector('#x-csv'), 'click', () => {
    download(`ssa_${S.meta.id}_${stamp}_trials.csv`, '﻿' + buildCSV(S), 'text/csv;charset=utf-8');
    status.textContent = 'CSV downloaded.';
  });
  view.on(card.querySelector('#x-copy'), 'click', async () => {
    const ok = await copyText(plainTextReport(S, A, model, S.results?.teardown?.text));
    status.textContent = ok ? 'Report text copied to the clipboard.' : 'Copying was blocked by this browser.';
  });
  void CITATION_TEXT;
}
