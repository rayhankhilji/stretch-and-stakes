// UI primitives: screen mounting with scoped timers/listeners, form builder, timer bar, toasts.
import { esc } from './util.js';

let current = null;
let keyHandler = null;
const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** A view owns one rendered screen and everything scheduled on it. Disposed on the next mount. */
class View {
  constructor(el) {
    this.el = el;
    this.alive = true;
    this._t = new Set();
    this._i = new Set();
    this._l = [];
    this._raf = new Set();
  }
  on(target, ev, fn, opts) {
    const h = (e) => { if (this.alive) fn(e); };
    target.addEventListener(ev, h, opts);
    this._l.push([target, ev, h, opts]);
    return h;
  }
  timeout(fn, ms) {
    const id = setTimeout(() => { this._t.delete(id); if (this.alive) fn(); }, ms);
    this._t.add(id);
    return id;
  }
  interval(fn, ms) {
    const id = setInterval(() => { if (this.alive) fn(); }, ms);
    this._i.add(id);
    return id;
  }
  raf(fn) {
    const id = requestAnimationFrame((t) => { this._raf.delete(id); if (this.alive) fn(t); });
    this._raf.add(id);
    return id;
  }
  clear(id) { clearTimeout(id); clearInterval(id); this._t.delete(id); this._i.delete(id); }
  keys(fn) { this._keys = fn; }
  dispose() {
    this.alive = false;
    this._t.forEach(clearTimeout); this._i.forEach(clearInterval); this._raf.forEach(cancelAnimationFrame);
    this._l.forEach(([t, ev, h, o]) => t.removeEventListener(ev, h, o));
    this._l = [];
    if (this._onDispose) this._onDispose.forEach((f) => { try { f(); } catch { /* ignore */ } });
  }
  onDispose(fn) { (this._onDispose ||= []).push(fn); }
  sleep(ms) { return new Promise((r) => this.timeout(r, ms)); }
}

export function currentView() { return current; }

if (typeof document !== 'undefined') {
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (current && current._keys) current._keys(e);
  });
}

/**
 * Render a screen into #main. `html` is trusted template markup (all user text must be esc()'d by callers).
 * opts: {cls, focus (selector), wide}
 */
export function mount(html, opts = {}) {
  if (current) current.dispose();
  const main = document.getElementById('main');
  const card = document.createElement('section');
  card.className = 'card' + (opts.cls ? ' ' + opts.cls : '') + (reduceMotion() ? '' : ' enter');
  card.innerHTML = html;
  main.replaceChildren(card);
  main.classList.toggle('wide', !!opts.wide);
  if (!opts.keepScroll) window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  current = new View(card);
  const target = opts.focus ? card.querySelector(opts.focus) : card.querySelector('h1, h2');
  if (target) {
    if (/^H[1-6]$/.test(target.tagName)) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }
  return current;
}

export function timerBar(ms) {
  const el = document.createElement('div');
  el.className = 'timer';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<div class="timer-fill"></div>';
  const fill = el.firstChild;
  let started = 0;
  return {
    el,
    start() {
      started = performance.now();
      fill.style.transition = 'none';
      fill.style.transform = 'scaleX(1)';
      void fill.offsetWidth;
      fill.style.transition = `transform ${ms}ms linear`;
      fill.style.transform = 'scaleX(0)';
      el.classList.add('running');
    },
    stop() {
      const f = Math.max(0, 1 - (performance.now() - started) / ms);
      fill.style.transition = 'none';
      fill.style.transform = `scaleX(${f})`;
      el.classList.remove('running');
    },
  };
}

export function toast(msg, ms = 3200) {
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), ms);
}

/* ------------------------------------------------------------------ */
/* Form builder                                                        */
/* ------------------------------------------------------------------ */

function anchorsHTML(anchors) {
  if (!anchors || !anchors.length) return '';
  return `<div class="anchors">${anchors.map((a) => `<span>${esc(a)}</span>`).join('')}</div>`;
}

function fieldHTML(f) {
  const lab = `<span class="q-label" id="lab-${f.id}">${f.labelHTML ?? esc(f.label)}${f.optional ? ' <span class="opt">(optional)</span>' : ''}</span>`;
  const help = f.help ? `<span class="q-help">${esc(f.help)}</span>` : '';
  switch (f.type) {
    case 'scale': {
      const min = f.min ?? 1, n = f.n ?? 7;
      const opts = Array.from({ length: n }, (_, i) => min + i);
      return `<div class="field field-scale" data-field="${f.id}" role="radiogroup" aria-labelledby="lab-${f.id}">${lab}${help}
        <div class="scale" style="--n:${n}">${opts.map((v) => `<button type="button" role="radio" aria-checked="false" class="opt-btn" data-v="${v}">${v}</button>`).join('')}</div>
        ${anchorsHTML(f.anchors)}</div>`;
    }
    case 'choice':
      return `<div class="field field-choice" data-field="${f.id}" role="radiogroup" aria-labelledby="lab-${f.id}">${lab}${help}
        <div class="choices ${f.layout || ''}">${f.options.map((o, i) => `<button type="button" role="radio" aria-checked="false" class="opt-btn choice-btn" data-v="${esc(o.value)}"><span class="k">${i + 1}</span><span class="t">${esc(o.label)}</span>${o.sub ? `<span class="s">${esc(o.sub)}</span>` : ''}</button>`).join('')}</div></div>`;
    case 'slider': {
      const min = f.min ?? 0, max = f.max ?? 100, mid = Math.round((min + max) / 2);
      return `<div class="field field-slider" data-field="${f.id}">
        <label class="q-label" for="in-${f.id}">${f.labelHTML ?? esc(f.label)}</label>${help}
        <div class="slider-wrap"><input type="range" id="in-${f.id}" min="${min}" max="${max}" step="${f.step ?? 1}" value="${mid}" class="untouched">
        <output class="slider-out" for="in-${f.id}">–</output></div>${anchorsHTML(f.anchors)}</div>`;
    }
    case 'text':
      return `<div class="field field-text" data-field="${f.id}"><label class="q-label" for="in-${f.id}">${f.labelHTML ?? esc(f.label)}${f.optional ? ' <span class="opt">(optional)</span>' : ''}</label>${help}
        <input type="text" id="in-${f.id}" maxlength="${f.max ?? 200}" autocomplete="off" placeholder="${esc(f.placeholder || '')}">
        ${f.max ? `<span class="count" aria-hidden="true"><span>0</span>/${f.max}</span>` : ''}</div>`;
    case 'textarea':
      return `<div class="field field-text" data-field="${f.id}"><label class="q-label" for="in-${f.id}">${f.labelHTML ?? esc(f.label)}${f.optional ? ' <span class="opt">(optional)</span>' : ''}</label>${help}
        <textarea id="in-${f.id}" rows="${f.rows ?? 3}" maxlength="${f.max ?? 1000}" placeholder="${esc(f.placeholder || '')}"></textarea>
        ${f.max ? `<span class="count" aria-hidden="true"><span>0</span>/${f.max}</span>` : ''}</div>`;
    default:
      return '';
  }
}

/**
 * Render a form screen and resolve with the values once valid.
 * spec: {eyebrow, title, leadHTML, fields:[...], submit, values (initial), cls, extraHTML, onMount(view)}
 */
export function form(spec) {
  return new Promise((resolve) => {
    const view = mount(`
      ${spec.eyebrow ? `<p class="eyebrow">${esc(spec.eyebrow)}</p>` : ''}
      ${spec.title ? `<h1 class="${spec.titleCls || ''}">${esc(spec.title)}</h1>` : ''}
      ${spec.leadHTML ? `<div class="lead">${spec.leadHTML}</div>` : ''}
      <form class="qform" novalidate>
        ${spec.fields.map(fieldHTML).join('')}
        ${spec.extraHTML || ''}
        <p class="form-err" role="alert"></p>
        <div class="actions">${spec.backLabel ? `<button type="button" class="btn ghost back-btn">${esc(spec.backLabel)}</button>` : ''}
          <button type="submit" class="btn primary">${esc(spec.submit || 'Continue')}<span class="kbd-hint" aria-hidden="true">Enter ↵</span></button></div>
      </form>`, { cls: spec.cls });
    const root = view.el;
    const values = Object.assign({}, spec.values || {});
    const byId = Object.fromEntries(spec.fields.map((f) => [f.id, f]));

    const setRadio = (fid, v, fromKey) => {
      const fe = root.querySelector(`[data-field="${fid}"]`);
      const f = byId[fid];
      const val = f.type === 'scale' ? Number(v) : v;
      values[fid] = val;
      fe.querySelectorAll('.opt-btn').forEach((b) => {
        const on = String(b.dataset.v) === String(val);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
        b.classList.toggle('on', on);
        b.tabIndex = on ? 0 : -1;
      });
      fe.classList.remove('missing');
      if (fromKey) fe.querySelector('.opt-btn.on')?.classList.add('pulse');
      spec.onChange?.(values, view, fid);
    };
    // Initial state
    spec.fields.forEach((f) => {
      const fe = root.querySelector(`[data-field="${f.id}"]`);
      if (f.type === 'scale' || f.type === 'choice') {
        fe.querySelectorAll('.opt-btn').forEach((b, i) => (b.tabIndex = i === 0 ? 0 : -1));
        if (values[f.id] !== undefined && values[f.id] !== null) setRadio(f.id, values[f.id]);
        view.on(fe, 'click', (e) => { const b = e.target.closest('.opt-btn'); if (b) setRadio(f.id, b.dataset.v); });
        view.on(fe, 'keydown', (e) => {
          if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
          const btns = [...fe.querySelectorAll('.opt-btn')];
          let i = btns.indexOf(document.activeElement);
          if (i < 0) return;
          i = (i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + btns.length) % btns.length;
          btns[i].focus();
          setRadio(f.id, btns[i].dataset.v);
          e.preventDefault();
        });
      } else if (f.type === 'slider') {
        const inp = fe.querySelector('input'), out = fe.querySelector('output');
        const touch = () => { inp.classList.remove('untouched'); out.textContent = f.format ? f.format(Number(inp.value)) : inp.value + (f.unit || ''); values[f.id] = Number(inp.value); fe.classList.remove('missing'); spec.onChange?.(values, view, f.id); };
        if (values[f.id] !== undefined && values[f.id] !== null) { inp.value = values[f.id]; touch(); }
        ['input', 'change', 'pointerdown', 'keydown'].forEach((ev) => view.on(inp, ev, () => setTimeout(touch, 0)));
      } else if (f.type === 'text' || f.type === 'textarea') {
        const inp = fe.querySelector('input, textarea'), cnt = fe.querySelector('.count span');
        if (values[f.id]) inp.value = values[f.id];
        const upd = () => { values[f.id] = inp.value; if (cnt) cnt.textContent = inp.value.length; fe.classList.remove('missing'); spec.onChange?.(values, view, f.id); };
        upd();
        view.on(inp, 'input', upd);
      }
    });

    const firstOpen = () => spec.fields.find((f) => (f.type === 'scale' || f.type === 'choice') && (values[f.id] === undefined || values[f.id] === null));
    view.keys((e) => {
      const tag = e.target.tagName;
      if (tag === 'TEXTAREA' || (tag === 'INPUT' && e.target.type === 'text')) return;
      if (/^[0-9]$/.test(e.key)) {
        const fe = e.target.closest?.('[data-field]');
        let f = fe && byId[fe.dataset.field];
        if (!f || (f.type !== 'scale' && f.type !== 'choice')) f = firstOpen() || null;
        if (!f) return;
        const btns = [...root.querySelectorAll(`[data-field="${f.id}"] .opt-btn`)];
        const k = Number(e.key);
        const b = f.type === 'scale' ? btns.find((x) => Number(x.dataset.v) === k) : btns[k - 1];
        if (b) { setRadio(f.id, b.dataset.v, true); e.preventDefault(); }
      }
    });

    const err = root.querySelector('.form-err');
    const formEl = root.querySelector('form');
    const back = root.querySelector('.back-btn');
    if (back) view.on(back, 'click', () => spec.onBack?.());
    view.on(formEl, 'submit', (e) => {
      e.preventDefault();
      let first = null;
      for (const f of spec.fields) {
        if (f.optional) continue;
        const v = values[f.id];
        const missing = v === undefined || v === null || (typeof v === 'string' && v.trim().length < (f.minLen || 1));
        if (missing) {
          const fe = root.querySelector(`[data-field="${f.id}"]`);
          fe.classList.add('missing');
          first ||= fe;
        }
      }
      const custom = !first && spec.validate ? spec.validate(values) : null;
      if (first || custom) {
        err.textContent = custom || 'Please answer the highlighted question' + (root.querySelectorAll('.missing').length > 1 ? 's.' : '.');
        (first || err).scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
        return;
      }
      const out = {};
      for (const f of spec.fields) {
        let v = values[f.id];
        if (typeof v === 'string') v = v.trim();
        out[f.id] = v === undefined ? null : v;
      }
      resolve(out);
    });
    spec.onMount?.(view, values);
  });
}

/** Simple info screen with one primary button. Resolves when pressed (Enter works too). */
export function info(spec) {
  return new Promise((resolve) => {
    const view = mount(`
      ${spec.eyebrow ? `<p class="eyebrow">${esc(spec.eyebrow)}</p>` : ''}
      <h1>${esc(spec.title)}</h1>
      ${spec.html || ''}
      <div class="actions">${spec.secondary ? `<button type="button" class="btn ghost sec-btn">${esc(spec.secondary)}</button>` : ''}
        <button type="button" class="btn primary go-btn">${esc(spec.button || 'Continue')}<span class="kbd-hint" aria-hidden="true">Enter ↵</span></button></div>`, { cls: spec.cls });
    const go = view.el.querySelector('.go-btn');
    const sec = view.el.querySelector('.sec-btn');
    let t0 = performance.now();
    view.on(go, 'click', () => resolve({ choice: 'primary', rtMs: Math.round(performance.now() - t0) }));
    if (sec) view.on(sec, 'click', () => resolve({ choice: 'secondary', rtMs: Math.round(performance.now() - t0) }));
    view.keys((e) => {
      if (e.key === 'Enter' && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'A' && e.target.tagName !== 'SUMMARY') { e.preventDefault(); go.click(); }
    });
    spec.onMount?.(view);
  });
}
