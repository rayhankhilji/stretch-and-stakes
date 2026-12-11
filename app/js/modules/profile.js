// Module 2: profile questionnaires, one item per card, auto-advance, Back (button + browser).
import { mount, info } from '../ui.js';
import { esc, mean, nowIso } from '../util.js';
import { IPIP, IPIP_TRAITS, SSI, SSI_ATTENTION, SSI_SUBSCALES, RSES, IM, PROFILE_PARTS, INTERLUDES } from '../items.js';

export function buildSteps(S, rng) {
  if (!S.profile.order) {
    const ipipOrder = [0, 1, 2, 3].flatMap((k) => ['E', 'A', 'C', 'N', 'I'].map((t) => `${t}${k + 1}`));
    S.profile.order = { ipip: ipipOrder, ssi: rng.shuffle([...SSI, SSI_ATTENTION].map((x) => x.id)) };
  }
  const byId = (arr) => Object.fromEntries(arr.map((x) => [x.id, x]));
  const ipip = byId(IPIP), ssi = byId([...SSI, SSI_ATTENTION]);
  const steps = [];
  S.profile.order.ipip.forEach((id, i, a) => steps.push({ kind: 'item', part: 'ipip', item: ipip[id], n: i + 1, of: a.length }));
  steps.push({ kind: 'interlude', key: 'afterIpip' });
  S.profile.order.ssi.forEach((id, i, a) => steps.push({ kind: 'item', part: 'ssi', item: ssi[id], n: i + 1, of: a.length }));
  steps.push({ kind: 'interlude', key: 'afterSsi' });
  RSES.forEach((it, i, a) => steps.push({ kind: 'item', part: 'rses', item: it, n: i + 1, of: a.length }));
  steps.push({ kind: 'interlude', key: 'afterRses' });
  IM.forEach((it, i, a) => steps.push({ kind: 'item', part: 'im', item: it, n: i + 1, of: a.length }));
  return steps;
}

export function scoreProfile(R) {
  const ipip = {};
  for (const t of Object.keys(IPIP_TRAITS)) {
    ipip[t] = mean(IPIP.filter((it) => it.sub === t).map((it) => (R.ipip[it.id] ? (it.rev ? 6 - R.ipip[it.id].v : R.ipip[it.id].v) : NaN)));
  }
  const ssi = {};
  for (const sub of SSI_SUBSCALES) {
    ssi[sub] = mean(SSI.filter((it) => it.sub === sub).map((it) => (R.ssi[it.id] ? (it.rev ? 6 - R.ssi[it.id].v : R.ssi[it.id].v) : NaN)));
  }
  ssi.attention = R.ssi.ATT ? R.ssi.ATT.v : null;
  ssi.attentionPass = R.ssi.ATT ? R.ssi.ATT.v === SSI_ATTENTION.expected : null;
  let rses = 0, nR = 0;
  for (const it of RSES) { const r = R.rses[it.id]; if (r) { rses += it.rev ? 5 - r.v : r.v; nR++; } }
  const im = Object.fromEntries(IM.map((it) => [it.id, R.im[it.id]?.v ?? null]));
  return { ipip, ssi, rses: nR === RSES.length ? rses : (nR ? Math.round((rses / nR) * 10) : null), im };
}

const itemText = (step, phrase) => {
  const t = step.item.text.replace(/\[DOMAIN\]/g, phrase);
  return step.part === 'ipip' ? t : t;
};

function miniProfileHTML(ipip) {
  return `<div class="mini-profile" role="img" aria-label="Your Big Five sketch">${Object.entries(IPIP_TRAITS).map(([k, name]) => {
    const v = ipip[k];
    const w = Number.isFinite(v) ? ((v - 1) / 4) * 100 : 0;
    return `<div class="mp-row"><span class="mp-name">${esc(name)}</span><span class="mp-track"><span class="mp-bar" style="--w:${w.toFixed(1)}%"></span></span><span class="mp-val">${Number.isFinite(v) ? v.toFixed(1) : '–'}</span></div>`;
  }).join('')}<p class="mp-scale"><span>1 low</span><span>5 high</span></p></div>`;
}

export async function run(ctx) {
  const S = ctx.session;
  const steps = buildSteps(S, ctx.rng('ssi-order'));
  ctx.save();
  const R = S.profile.responses;
  const phrase = S.goal?.domainPhrase || 'the area of my main goal';

  const prevItemIdx = (i) => { let j = i - 1; while (j >= 0 && steps[j].kind !== 'item') j--; return j; };

  while (S.profile.idx < steps.length) {
    const i = S.profile.idx;
    const st = steps[i];
    ctx.progress(i / steps.length);
    if (st.kind === 'interlude') {
      const it = INTERLUDES[st.key];
      const html = `<p class="interlude-text">${esc(it.text)}</p>${st.key === 'afterIpip' ? miniProfileHTML(scoreProfile(R).ipip) : ''}`;
      const r = await new Promise((resolve) => {
        ctx.setBack(() => { resolve('back'); return true; });
        info({ eyebrow: 'Interlude', title: it.title, html, cls: 'interlude', button: 'Next part', secondary: '← Back' })
          .then((x) => resolve(x.choice === 'secondary' ? 'back' : 'next'));
      });
      S.profile.idx = r === 'next' ? i + 1 : prevItemIdx(i);
      ctx.save();
      continue;
    }
    await itemCard(ctx, st, i, steps, phrase, prevItemIdx);
  }
  ctx.setBack(null);
  S.profile.scores = scoreProfile(R);
  ctx.save();
}

function itemCard(ctx, st, i, steps, phrase, prevItemIdx) {
  const S = ctx.session;
  const R = S.profile.responses;
  const part = PROFILE_PARTS[st.part];
  const prev = R[st.part][st.item.id];
  return new Promise((resolve) => {
    const text = itemText(st, phrase);
    const opts = part.anchors.map((a, k) => ({ v: k + 1, a }));
    const v = mount(`
      <p class="eyebrow">Profile · ${esc(part.title)} <span class="count-pill">${st.n} / ${st.of}</span></p>
      ${st.n === 1 ? `<p class="part-intro">${esc(part.intro)}</p>` : ''}
      <h1 class="item-text">${part.stem ? `<span class="stem">${esc(part.stem)}</span> ` : ''}${esc(text)}</h1>
      <div class="likert" role="radiogroup" aria-label="Your answer">
        ${opts.map((o) => `<button type="button" role="radio" class="likert-btn${prev && prev.v === o.v ? ' on' : ''}" aria-checked="${prev && prev.v === o.v}" data-v="${o.v}"><span class="k">${o.v}</span><span class="t">${esc(o.a)}</span></button>`).join('')}
      </div>
      <div class="actions split">
        <button type="button" class="btn ghost back-btn" ${prevItemIdx(i) < 0 ? 'disabled' : ''}>← Back</button>
        <span class="kb-tip hide-coarse">Keys <kbd>1</kbd>–<kbd>${opts.length}</kbd></span>
        ${prev ? '<button type="button" class="btn ghost fwd-btn">Next →</button>' : '<span></span>'}
      </div>`, { cls: 'item-card', focus: '.item-text' });
    const t0 = performance.now();
    let locked = false;
    const choose = (val) => {
      if (locked) return;
      locked = true;
      const old = R[st.part][st.item.id];
      R[st.part][st.item.id] = { v: val, rtMs: Math.round(performance.now() - t0), at: nowIso(), changes: old ? (old.changes || 0) + (old.v !== val ? 1 : 0) : 0 };
      v.el.querySelectorAll('.likert-btn').forEach((b) => { const on = +b.dataset.v === val; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
      S.profile.idx = i + 1;
      ctx.save();
      v.timeout(resolve, ctx.params.turbo ? 30 : 230);
    };
    const back = () => {
      const j = prevItemIdx(i);
      if (j < 0 || locked) return false;
      locked = true;
      S.profile.idx = j;
      ctx.save();
      resolve();
      return true;
    };
    ctx.setBack(back);
    v.on(v.el.querySelector('.likert'), 'click', (e) => { const b = e.target.closest('.likert-btn'); if (b) choose(+b.dataset.v); });
    v.on(v.el.querySelector('.back-btn'), 'click', back);
    const fwd = v.el.querySelector('.fwd-btn');
    if (fwd) v.on(fwd, 'click', () => choose(prev.v));
    v.keys((e) => {
      const k = Number(e.key);
      if (k >= 1 && k <= opts.length) { e.preventDefault(); choose(k); }
      else if (e.key === 'Backspace' || e.key === 'ArrowLeft') { e.preventDefault(); back(); }
      else if ((e.key === 'Enter' || e.key === 'ArrowRight') && prev) { e.preventDefault(); choose(prev.v); }
    });
  });
}
