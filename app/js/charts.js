// Hand-written responsive SVG charts. All text goes in via textContent (never innerHTML).
// Palette in fixed order; thin marks; recessive grid; direct labels; tooltips; table fallback.

const NS = 'http://www.w3.org/2000/svg';
export const PALETTE = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const [BLUE, ORANGE, AQUA, YELLOW, MAGENTA, GREEN, VIOLET, RED] = PALETTE;
export { BLUE, ORANGE, AQUA, YELLOW, MAGENTA, GREEN, VIOLET, RED };

const fin = (x) => typeof x === 'number' && Number.isFinite(x);
const f2 = (x, d = 2) => (fin(x) ? x.toFixed(d) : '–');

export function s(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, String(v));
  if (parent) parent.appendChild(e);
  return e;
}
export function t(parent, x, y, str, attrs = {}) {
  const e = s('text', { x, y, ...attrs }, parent);
  e.textContent = str;
  return e;
}
export const lin = (d0, d1, r0, r1) => {
  const f = (v) => r0 + ((v - d0) / (d1 - d0 || 1)) * (r1 - r0);
  f.inv = (p) => d0 + ((p - r0) / (r1 - r0 || 1)) * (d1 - d0);
  return f;
};
export function niceTicks(lo, hi, n = 5) {
  const span = hi - lo, step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => span / x <= n) || mag * 10;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

/* ---------------- tooltip ---------------- */
function tipEl() {
  let el = document.getElementById('tip');
  if (!el) { el = document.createElement('div'); el.id = 'tip'; el.setAttribute('role', 'tooltip'); document.body.appendChild(el); }
  return el;
}
/** rows: [{value, label, color}] — value leads, label follows; colour as a line key. */
export function showTip(x, y, title, rows) {
  const el = tipEl();
  el.replaceChildren();
  if (title) { const h = document.createElement('div'); h.className = 'tl'; h.textContent = title; el.appendChild(h); }
  for (const r of rows) {
    const d = document.createElement('div'); d.className = 'tr';
    if (r.color) { const i = document.createElement('i'); i.style.background = r.color; d.appendChild(i); }
    const v = document.createElement('span'); v.className = 'tv'; v.textContent = r.value; d.appendChild(v);
    if (r.label) { const l = document.createElement('span'); l.className = 'tl'; l.textContent = r.label; d.appendChild(l); }
    el.appendChild(d);
  }
  el.classList.add('show');
  const w = el.offsetWidth, h = el.offsetHeight;
  let left = x + 14, top = y - h - 12;
  if (left + w > innerWidth - 8) left = x - w - 14;
  if (left < 8) left = 8;
  if (top < 8) top = y + 16;
  el.style.left = left + 'px';
  el.style.top = top + 'px';
}
export function hideTip() { tipEl().classList.remove('show'); }
/** Attach hover + focus tooltip to an SVG hit target. content() → {title, rows}. */
export function tipOn(target, content, mark) {
  target.setAttribute('tabindex', '0');
  const c = content();
  target.setAttribute('aria-label', [c.title, ...c.rows.map((r) => `${r.label || ''} ${r.value}`)].join(', '));
  const show = (x, y) => { const k = content(); showTip(x, y, k.title, k.rows); mark?.classList.add('hl'); };
  target.addEventListener('pointerenter', (e) => show(e.clientX, e.clientY));
  target.addEventListener('pointermove', (e) => show(e.clientX, e.clientY));
  target.addEventListener('pointerleave', () => { hideTip(); mark?.classList.remove('hl'); });
  target.addEventListener('focus', () => { const r = target.getBoundingClientRect(); show(r.left + r.width / 2, r.top); });
  target.addEventListener('blur', () => { hideTip(); mark?.classList.remove('hl'); });
}

/* ---------------- frame: responsive container + table view ---------------- */
/**
 * Create a chart container that redraws on width changes.
 * draw(svg, width) must set the svg viewBox height itself via return value {height}.
 */
export function responsive(container, draw, { minW = 260 } = {}) {
  const box = document.createElement('div');
  box.className = 'chart';
  container.appendChild(box);
  let lastW = 0;
  const render = () => {
    const w = Math.max(minW, Math.round(box.clientWidth || container.clientWidth || 600));
    if (w === lastW) return;
    lastW = w;
    hideTip();
    const svg = s('svg', { role: 'img' });
    const res = draw(svg, w) || {};
    const h = res.height || 260;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('width', w);
    svg.setAttribute('height', h);
    if (res.label) svg.setAttribute('aria-label', res.label);
    box.replaceChildren(svg);
  };
  if (typeof ResizeObserver !== 'undefined') {
    let raf = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); });
    ro.observe(box);
  }
  requestAnimationFrame(render);
  render();
  return box;
}

export function legend(container, items) {
  const d = document.createElement('div');
  d.className = 'legend';
  for (const it of items) {
    const sp = document.createElement('span');
    const i = document.createElement('i');
    i.className = it.kind || '';
    if (it.color) i.style.background = it.color;
    sp.appendChild(i);
    sp.appendChild(document.createTextNode(it.label));
    d.appendChild(sp);
  }
  container.appendChild(d);
  return d;
}

export function tableView(container, headers, rows, summary = 'Show the data as a table') {
  const det = document.createElement('details');
  det.className = 'table-view';
  const sm = document.createElement('summary');
  sm.textContent = summary;
  det.appendChild(sm);
  const wrap = document.createElement('div');
  wrap.className = 'tbl-scroll';
  const tb = document.createElement('table');
  tb.className = 'data';
  const thead = tb.createTHead().insertRow();
  headers.forEach((h) => { const th = document.createElement('th'); th.textContent = h; thead.appendChild(th); });
  const body = tb.createTBody();
  rows.forEach((r) => { const tr = body.insertRow(); r.forEach((c) => { tr.insertCell().textContent = c === null || c === undefined ? '–' : String(c); }); });
  wrap.appendChild(tb);
  det.appendChild(wrap);
  container.appendChild(det);
  return det;
}

function yGrid(g, y, ticks, x0, x1, fmt = (v) => v) {
  const gg = s('g', { class: 'grid' }, g);
  for (const v of ticks) {
    s('line', { x1: x0, x2: x1, y1: y(v), y2: y(v) }, gg);
    t(g, x0 - 8, y(v) + 4, fmt(v), { 'text-anchor': 'end' });
  }
}
function xTicks(g, x, ticks, y0, fmt = (v) => v, grid = null) {
  for (const v of ticks) {
    if (grid) s('line', { x1: x(v), x2: x(v), y1: grid[0], y2: grid[1], class: 'gridv', stroke: 'var(--grid)' }, g);
    t(g, x(v), y0 + 16, fmt(v), { 'text-anchor': 'middle' });
  }
}
const dot = (g, cx, cy, color, r = 4.5, extra = {}) => s('circle', { cx, cy, r, fill: color, stroke: 'var(--card)', 'stroke-width': 2, class: 'mark', ...extra }, g);
const hit = (g, cx, cy, r = 12) => s('circle', { cx, cy, r, class: 'hit' }, g);
const pathD = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');

/* ================================================================== */
/* 1. Your curve: relative achievement vs Stretch                      */
/* ================================================================== */
export function curveChart(container, { curve, user, star, zones, envLabel }) {
  legend(container, [
    { label: `Predicted achievement (${envLabel})`, color: BLUE },
    { label: 'You', color: ORANGE, kind: 'dot' },
    { label: 'Best Stretch for you (Δ*)', kind: 'dash' },
  ]);
  responsive(container, (svg, W) => {
    const H = W < 480 ? 250 : 290;
    const m = { l: 44, r: 14, t: 30, b: 40 };
    const xs = lin(-1.5, 2.5, m.l, W - m.r);
    const ymax = Math.max(1.1, ...curve.map((p) => p.y));
    const ymin = Math.min(0, ...curve.map((p) => p.y));
    const ys = lin(ymin, ymax * 1.05, H - m.b, m.t);
    // zones: bands at top, labels above plot (never over marks)
    const zg = s('g', {}, svg);
    zones.forEach((z) => {
      const x0 = xs(Math.max(-1.5, z.from)), x1 = xs(Math.min(2.5, z.to));
      s('rect', { x: x0, y: m.t, width: Math.max(0, x1 - x0), height: H - m.b - m.t, fill: z.fill, opacity: z.opacity ?? 0.07 }, zg);
      t(zg, (x0 + x1) / 2, m.t - 10, W < 420 ? z.short : z.label, { 'text-anchor': 'middle', class: 'lbl' });
    });
    yGrid(svg, ys, niceTicks(ymin, ymax, 4), m.l, W - m.r, (v) => v.toFixed(1));
    xTicks(svg, xs, [-1, 0, 1, 2], H - m.b, (v) => (v > 0 ? '+' + v : String(v).replace('-', '−')));
    t(svg, (m.l + W - m.r) / 2, H - 4, 'Stretch Δ (aim above skill, in units of luck)', { 'text-anchor': 'middle' });
    // reference: calibrated, low-stakes person = 1
    if (ymax * 1.05 >= 1) s('line', { x1: m.l, x2: W - m.r, y1: ys(1), y2: ys(1), class: 'ref', opacity: 0.5 }, svg);
    // star line
    if (fin(star)) {
      s('line', { x1: xs(star), x2: xs(star), y1: m.t, y2: H - m.b, class: 'ref' }, svg);
    }
    // curve
    const pts = curve.filter((p) => p.d >= -1.5 && p.d <= 2.5).map((p) => [xs(p.d), ys(p.y)]);
    s('path', { d: pathD(pts), fill: 'none', stroke: BLUE, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
    // user
    const yAt = (d) => {
      let best = curve[0];
      for (const p of curve) if (Math.abs(p.d - d) < Math.abs(best.d - d)) best = p;
      return best.y;
    };
    const ud = Math.max(-1.5, Math.min(2.5, user));
    const uy = yAt(ud);
    const ux = xs(ud), uyp = ys(uy);
    dot(svg, ux, uyp, ORANGE, 6);
    // place labels where they cross the fewest curve points and stay inside the plot
    const boxes = [];
    const place = (text, ax, ay, cands, cls) => {
      const w = text.length * 7 + 4, h = 15;
      let best = null;
      for (const [dx, dy, anchor] of cands) {
        const x = ax + dx, y = ay + dy;
        const x0 = anchor === 'end' ? x - w : x, x1 = x0 + w, y0 = y - 11, y1 = y0 + h;
        let cost = 0;
        if (x0 < m.l || x1 > W - m.r || y0 < m.t - 2 || y1 > H - m.b) cost += 100;
        for (const [px, py] of pts) if (px >= x0 - 2 && px <= x1 + 2 && py >= y0 - 3 && py <= y1 + 3) cost += 5;
        if (Math.hypot((x0 + x1) / 2 - ux, (y0 + y1) / 2 - uyp) < 12) cost += 50;
        for (const b of boxes) if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) cost += 60;
        if (!best || cost < best.cost) best = { cost, x, y, anchor, box: [x0, y0, x1, y1] };
      }
      boxes.push(best.box);
      t(svg, best.x, best.y, text, { class: `${cls} halo`, 'text-anchor': best.anchor });
    };
    const youText = `You ${user > 0 ? '+' : ''}${f2(user)}`;
    place(youText, ux, uyp, [[10, -10, 'start'], [-10, -10, 'end'], [10, 22, 'start'], [-10, 22, 'end'], [10, 6, 'start'], [-10, 6, 'end']], 'lbl-strong');
    if (fin(star)) {
      const sx = xs(star), base = H - m.b;
      place(`Δ* ${star > 0 ? '+' : ''}${f2(star)}`, sx, base, [[5, -8, 'start'], [-5, -8, 'end'], [5, -30, 'start'], [-5, -30, 'end'], [5, -52, 'start'], [-5, -52, 'end']], 'lbl');
    }
    // crosshair
    const cross = s('line', { y1: m.t, y2: H - m.b, stroke: 'var(--axis)', 'stroke-width': 1, opacity: 0 }, svg);
    const ov = s('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' }, svg);
    const move = (e) => {
      const r = svg.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * W;
      const d = Math.max(-1.5, Math.min(2.5, xs.inv(px)));
      const y = yAt(d);
      cross.setAttribute('x1', xs(d)); cross.setAttribute('x2', xs(d)); cross.setAttribute('opacity', 0.6);
      showTip(e.clientX, e.clientY, `Stretch ${d > 0 ? '+' : ''}${d.toFixed(2)}`, [{ value: y.toFixed(2), label: 'relative achievement', color: BLUE }]);
    };
    ov.addEventListener('pointermove', move);
    ov.addEventListener('pointerenter', move);
    ov.addEventListener('pointerleave', () => { cross.setAttribute('opacity', 0); hideTip(); });
    const uh = hit(svg, ux, uyp, 14);
    tipOn(uh, () => ({ title: 'You', rows: [{ value: `${user > 0 ? '+' : ''}${f2(user)}`, label: 'your Stretch', color: ORANGE }, { value: f2(uy), label: 'relative achievement' }, ...(fin(star) ? [{ value: `${star > 0 ? '+' : ''}${f2(star)}`, label: 'Δ* (best for you)' }] : [])] }));
    return { height: H, label: `Achievement curve. Your Stretch ${f2(user)}, best ${f2(star)}.` };
  });
}

/** Fallback when the model is unavailable: one-dimensional Stretch strip with zones. */
export function stretchStrip(container, { user, zones }) {
  responsive(container, (svg, W) => {
    const H = 92, m = { l: 14, r: 14, t: 26, b: 30 };
    const xs = lin(-1.5, 2.5, m.l, W - m.r);
    zones.forEach((z) => {
      const x0 = xs(Math.max(-1.5, z.from)), x1 = xs(Math.min(2.5, z.to));
      s('rect', { x: x0, y: m.t, width: x1 - x0, height: 16, fill: z.fill, opacity: 0.18, rx: 3 }, svg);
      t(svg, (x0 + x1) / 2, m.t - 8, W < 420 ? z.short : z.label, { 'text-anchor': 'middle', class: 'lbl' });
    });
    xTicks(svg, xs, [-1, 0, 1, 2], m.t + 20, (v) => (v > 0 ? '+' + v : String(v).replace('-', '−')));
    const ux = xs(Math.max(-1.5, Math.min(2.5, user)));
    dot(svg, ux, m.t + 8, ORANGE, 7);
    const h = hit(svg, ux, m.t + 8, 14);
    tipOn(h, () => ({ title: 'You', rows: [{ value: `${user > 0 ? '+' : ''}${f2(user)}`, label: 'your Stretch', color: ORANGE }] }));
    return { height: H, label: `Your Stretch is ${f2(user)}` };
  });
}

/* ================================================================== */
/* 2. Skill vs choice per domain                                       */
/* ================================================================== */
export function skillChoiceChart(container, rows) {
  legend(container, [
    { label: 'Measured skill ± 1 SD', color: BLUE, kind: 'dot' },
    { label: 'Levels you chose', color: ORANGE, kind: 'dot' },
    { label: 'Best-paying level', color: AQUA, kind: 'dot' },
  ]);
  responsive(container, (svg, W) => {
    const rowH = 62, m = { l: 74, r: 14, t: 10, b: 34 };
    const H = m.t + rowH * rows.length + m.b;
    const xs = lin(0.5, 10.5, m.l, W - m.r);
    const g = s('g', { class: 'grid' }, svg);
    for (let L = 1; L <= 10; L++) s('line', { x1: xs(L), x2: xs(L), y1: m.t, y2: H - m.b }, g);
    xTicks(svg, xs, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], H - m.b, (v) => v);
    t(svg, (m.l + W - m.r) / 2, H - 2, 'Level', { 'text-anchor': 'middle' });
    rows.forEach((r, i) => {
      const cy = m.t + rowH * i + rowH / 2;
      t(svg, 8, cy + 4, r.name, { class: 'lbl' });
      if (fin(r.K)) {
        const x0 = xs(Math.max(0.5, r.K - r.sd)), x1 = xs(Math.min(10.5, r.K + r.sd));
        s('rect', { x: x0, y: cy - 4 - 12, width: Math.max(2, x1 - x0), height: 8, rx: 4, fill: BLUE, opacity: 0.18 }, svg);
        const k = dot(svg, xs(Math.min(10.5, r.K)), cy - 12, BLUE, 5);
        tipOn(hit(svg, xs(Math.min(10.5, r.K)), cy - 12), () => ({ title: r.name, rows: [{ value: `${f2(r.K, 1)} ± ${f2(r.sd, 1)}`, label: 'measured skill', color: BLUE }] }), k);
      }
      if (fin(r.opt)) {
        const o = s('rect', { x: xs(r.opt) - 5, y: cy - 17, width: 10, height: 10, transform: `rotate(45 ${xs(r.opt)} ${cy - 12})`, fill: AQUA, stroke: 'var(--card)', 'stroke-width': 2, class: 'mark' }, svg);
        tipOn(hit(svg, xs(r.opt), cy - 12, 10), () => ({ title: r.name, rows: [{ value: `Level ${r.opt}`, label: 'most expected points', color: AQUA }] }), o);
      }
      const counts = {};
      r.choices.forEach((c) => {
        const k = (counts[c.level] = (counts[c.level] || 0) + 1);
        const cx = xs(c.level) + (k - 1) * 0;
        const cyy = cy + 10 + (k - 1) * 9;
        const d = dot(svg, cx, cyy, ORANGE, 4);
        tipOn(hit(svg, cx, cyy, 9), () => ({ title: `${r.name}, block ${c.label}`, rows: [{ value: `Level ${c.level}`, label: 'chosen', color: ORANGE }, { value: `${c.correct}/4`, label: 'correct' }] }), d);
      });
    });
    return { height: H, label: 'Skill versus chosen levels by game' };
  });
}

/* ================================================================== */
/* 3. Block timeline: small multiples sharing the block axis           */
/* ================================================================== */
export function timelineChart(container, blocks) {
  legend(container, [
    { label: 'Level chosen', color: ORANGE, kind: 'dot' },
    { label: 'Measured skill for that game', color: BLUE },
    { label: 'Predicted correct', color: VIOLET, kind: 'dot' },
    { label: 'Actual correct', color: AQUA, kind: 'dot' },
    { label: 'Worry', color: RED },
    { label: 'Absorption', color: GREEN },
  ]);
  responsive(container, (svg, W) => {
    const m = { l: 40, r: 12, t: 22 };
    const ph = [100, 76, 90], gap = 40;
    const H = m.t + ph[0] + ph[1] + ph[2] + gap * 2 + 34;
    const n = blocks.length;
    const xs = lin(0.5, n + 0.5, m.l, W - m.r);
    const top = [m.t, m.t + ph[0] + gap, m.t + ph[0] + ph[1] + gap * 2];
    // spike column
    blocks.forEach((b, i) => {
      if (b.spike) {
        s('rect', { x: xs(i + 0.5), y: m.t, width: xs(i + 1.5) - xs(i + 0.5), height: top[2] + ph[2] - m.t, fill: YELLOW, opacity: 0.1 }, svg);
        t(svg, xs(i + 1), m.t - 8, 'Spike', { 'text-anchor': 'middle', class: 'lbl' });
      }
    });
    const titles = ['Level', 'Correct of 4', 'Rating 1–7'];
    // panel 1
    const y1 = lin(0.5, 10.5, top[0] + ph[0], top[0]);
    yGrid(svg, y1, [1, 5, 10], m.l, W - m.r);
    const y2 = lin(0, 4, top[1] + ph[1], top[1]);
    yGrid(svg, y2, [0, 2, 4], m.l, W - m.r);
    const y3 = lin(1, 7, top[2] + ph[2], top[2]);
    yGrid(svg, y3, [1, 4, 7], m.l, W - m.r);
    titles.forEach((ti, k) => t(svg, m.l, top[k] - 12, ti, { class: 'lbl', 'text-anchor': 'start' }));
    blocks.forEach((b, i) => {
      const x = xs(i + 1);
      // K tick
      s('line', { x1: x - 9, x2: x + 9, y1: y1(b.K), y2: y1(b.K), stroke: BLUE, 'stroke-width': 2, 'stroke-linecap': 'round' }, svg);
    });
    s('path', { d: pathD(blocks.map((b, i) => [xs(i + 1), y1(b.chosen)])), fill: 'none', stroke: ORANGE, 'stroke-width': 1.5, opacity: 0.5 }, svg);
    blocks.forEach((b, i) => {
      const x = xs(i + 1);
      const c = dot(svg, x, y1(b.chosen), ORANGE, 4.5);
      tipOn(hit(svg, x, y1(b.chosen)), () => ({ title: `Block ${b.label} · ${b.domainName}`, rows: [{ value: `Level ${b.chosen}`, label: 'chosen', color: ORANGE }, { value: f2(b.K, 1), label: 'measured skill', color: BLUE }, ...(b.spike ? [{ value: `Level ${b.presented}`, label: 'played (spike)' }] : [])] }), c);
      // panel 2: predicted vs actual, offset horizontally
      const pv = b.spike ? b.predictedRevised : b.predicted;
      const pd = dot(svg, x - 5, y2(pv), VIOLET, 4);
      const ad = dot(svg, x + 5, y2(b.correct), AQUA, 4);
      tipOn(hit(svg, x, (y2(pv) + y2(b.correct)) / 2, 13), () => ({ title: `Block ${b.label}`, rows: [{ value: String(pv), label: b.spike ? 'predicted (revised)' : 'predicted', color: VIOLET }, { value: String(b.correct), label: 'correct', color: AQUA }] }), ad);
      void pd;
    });
    // panel 3 lines
    const line3 = (key, color) => {
      const pts = blocks.map((b, i) => [xs(i + 1), y3(b[key])]).filter((p) => fin(p[1]));
      s('path', { d: pathD(pts), fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round' }, svg);
      pts.forEach((p) => dot(svg, p[0], p[1], color, 3.5));
    };
    line3('threat', RED);
    line3('absorption', GREEN);
    blocks.forEach((b, i) => {
      const x = xs(i + 1);
      const r = s('rect', { x: x - (xs(1) - xs(0)) / 2, y: top[2], width: xs(1) - xs(0), height: ph[2], class: 'hit' }, svg);
      tipOn(r, () => ({ title: `Block ${b.label}`, rows: [{ value: String(b.threat), label: 'worry', color: RED }, { value: String(b.absorption), label: 'absorption', color: GREEN }, { value: String(b.stateStakes), label: 'result mattered' }] }));
    });
    const step = W / n < 26 ? 2 : 1;
    blocks.forEach((b, i) => { if (i % step === 0 || b.spike) t(svg, xs(i + 1), H - 14, b.label, { 'text-anchor': 'middle' }); });
    t(svg, (m.l + W - m.r) / 2, H - 1, 'Block', { 'text-anchor': 'middle' });
    return { height: H, label: 'Block by block timeline' };
  });
}

/* ================================================================== */
/* 4. Flow map: absorption vs success probability                     */
/* ================================================================== */
export function flowChart(container, { points, fit, peak }) {
  legend(container, [
    { label: 'Blocks', color: BLUE, kind: 'dot' },
    ...(fit ? [{ label: 'Fitted curve', color: ORANGE }] : []),
  ]);
  responsive(container, (svg, W) => {
    const H = 258, m = { l: 36, r: 14, t: 32, b: 40 };
    const xs = lin(0, 1, m.l, W - m.r), ys = lin(1, 7, H - m.b, m.t);
    yGrid(svg, ys, [1, 2, 3, 4, 5, 6, 7], m.l, W - m.r);
    xTicks(svg, xs, [0, 0.25, 0.5, 0.75, 1], H - m.b, (v) => Math.round(v * 100) + '%');
    t(svg, (m.l + W - m.r) / 2, H - 4, 'Chance of success at the level played', { 'text-anchor': 'middle' });
    t(svg, m.l, m.t - 14, 'Absorption', { class: 'lbl' });
    if (fit) {
      const pts = [];
      for (let x = 0; x <= 1.0001; x += 0.02) { const y = fit.a + fit.b * x + fit.c * x * x; pts.push([xs(x), ys(Math.max(1, Math.min(7, y)))]); }
      s('path', { d: pathD(pts), fill: 'none', stroke: ORANGE, 'stroke-width': 2 }, svg);
    }
    if (fin(peak)) {
      s('line', { x1: xs(peak), x2: xs(peak), y1: m.t, y2: H - m.b, class: 'ref' }, svg);
      // label sits above the plot area so it never covers a dot
      const px = xs(peak), lab = `Peak ${Math.round(peak * 100)}%`;
      const anchor = px > W - m.r - 40 ? 'end' : px < m.l + 110 ? 'start' : 'middle';
      t(svg, anchor === 'start' ? Math.max(px, m.l + 80) : px, m.t - 14, lab, { class: 'lbl', 'text-anchor': anchor });
    }
    points.forEach((p) => {
      if (!fin(p.x) || !fin(p.y)) return;
      const d = dot(svg, xs(p.x), ys(p.y), BLUE, 4.5);
      tipOn(hit(svg, xs(p.x), ys(p.y)), () => ({ title: `Block ${p.label}`, rows: [{ value: String(p.y), label: 'absorption', color: BLUE }, { value: Math.round(p.x * 100) + '%', label: 'chance of success' }] }), d);
    });
    return { height: H, label: 'Absorption against chance of success' };
  });
}

/* ================================================================== */
/* 5. Dumbbells (pre → post)                                          */
/* ================================================================== */
export function dumbbellChart(container, { rows, min, max, ticks, fmt = (v) => String(v), title }) {
  responsive(container, (svg, W) => {
    const rowH = 40, m = { l: Math.min(150, W * 0.38), r: 18, t: title ? 22 : 8, b: 26 };
    const H = m.t + rows.length * rowH + m.b;
    const xs = lin(min, max, m.l, W - m.r);
    if (title) t(svg, 0, 13, title, { class: 'lbl' });
    const g = s('g', { class: 'grid' }, svg);
    ticks.forEach((v) => s('line', { x1: xs(v), x2: xs(v), y1: m.t, y2: H - m.b }, g));
    xTicks(svg, xs, ticks, H - m.b, fmt);
    rows.forEach((r, i) => {
      const cy = m.t + rowH * i + rowH / 2;
      t(svg, 0, cy + 4, r.label, { class: 'lbl' });
      if (!fin(r.pre) || !fin(r.post)) { t(svg, m.l, cy + 4, 'not measured'); return; }
      s('line', { x1: xs(r.pre), x2: xs(r.post), y1: cy, y2: cy, stroke: 'var(--axis)', 'stroke-width': 2, opacity: 0.6 }, svg);
      dot(svg, xs(r.pre), cy, BLUE, 5);
      const pd = dot(svg, xs(r.post), cy, ORANGE, 5.5);
      const d = r.post - r.pre;
      const lx = Math.max(xs(r.pre), xs(r.post)) + 10;
      if (lx < W - 30) t(svg, lx, cy + 4, `${d > 0 ? '+' : d < 0 ? '−' : '±'}${fmt(Math.abs(d))}`, { class: 'lbl-strong' });
      const hr = s('rect', { x: m.l - 6, y: cy - rowH / 2, width: W - m.l - m.r + 12, height: rowH, class: 'hit' }, svg);
      tipOn(hr, () => ({ title: r.label, rows: [{ value: fmt(r.pre), label: 'before', color: BLUE }, { value: fmt(r.post), label: 'after', color: ORANGE }] }), pd);
    });
    return { height: H, label: title || 'Before and after' };
  });
}

/* ================================================================== */
/* 6. Horizontal bars (Big Five, type probabilities)                  */
/* ================================================================== */
export function barChart(container, { rows, min = 0, max, ticks, fmt = (v) => String(v), ref, color = BLUE, labelW = 150, highlight }) {
  responsive(container, (svg, W) => {
    // labels go beside the bars when they fit, otherwise on their own line above each bar
    const need = Math.max(...rows.map((r) => String(r.label).length * 6.7)) + 12;
    const side = Math.min(Math.max(labelW, need), W * 0.45);
    const stacked = need > side;
    const rowH = stacked ? 44 : 34, m = { l: stacked ? 0 : side, r: 46, t: 6, b: 24 };
    const H = m.t + rows.length * rowH + m.b;
    const xs = lin(min, max, m.l, W - m.r);
    const g = s('g', { class: 'grid' }, svg);
    ticks.forEach((v) => s('line', { x1: xs(v), x2: xs(v), y1: m.t, y2: H - m.b }, g));
    xTicks(svg, xs, ticks, H - m.b, fmt);
    if (fin(ref?.value)) s('line', { x1: xs(ref.value), x2: xs(ref.value), y1: m.t, y2: H - m.b, class: 'ref' }, svg);
    rows.forEach((r, i) => {
      const top = m.t + rowH * i;
      const cy = stacked ? top + rowH - 13 : top + rowH / 2;
      t(svg, 0, stacked ? top + 13 : cy + 4, r.label, { class: `${highlight === i ? 'lbl-strong' : 'lbl'} halo` });
      if (!fin(r.value)) return;
      const x0 = xs(min), x1 = xs(r.value);
      const w = Math.max(0, x1 - x0), bh = stacked ? 12 : 14;
      const rr = Math.min(4, w / 2);
      // square at baseline, 4px rounded data end
      const d = `M${x0},${cy - bh / 2} H${x0 + w - rr} Q${x0 + w},${cy - bh / 2} ${x0 + w},${cy - bh / 2 + rr} V${cy + bh / 2 - rr} Q${x0 + w},${cy + bh / 2} ${x0 + w - rr},${cy + bh / 2} H${x0} Z`;
      const bar = s('path', { d, fill: color, opacity: highlight === undefined || highlight === i ? 1 : 0.55, class: 'mark' }, svg);
      t(svg, x1 + 6, cy + 4, fmt(r.value), { class: 'lbl halo' });
      const hr = s('rect', { x: 0, y: top, width: W, height: rowH, class: 'hit' }, svg);
      tipOn(hr, () => ({ title: r.label, rows: [{ value: fmt(r.value), label: r.unit || '', color }] }), bar);
    });
    return { height: H, label: 'Bar chart' };
  });
}

/* ================================================================== */
/* 7. Self-esteem x contingency quadrant                               */
/* ================================================================== */
export function quadrantChart(container, { x, y, labels }) {
  responsive(container, (svg, W) => {
    const H = Math.min(310, Math.max(250, W * 0.7)), m = { l: 40, r: 12, t: 26, b: 40 };
    const xs = lin(10, 40, m.l, W - m.r), ys = lin(0, 100, H - m.b, m.t);
    const fills = [[10, 25, 50, 100], [25, 40, 50, 100], [10, 25, 0, 50], [25, 40, 0, 50]];
    fills.forEach(([a, b, c, d], i) => s('rect', { x: xs(a), y: ys(d), width: xs(b) - xs(a), height: ys(c) - ys(d), fill: i === 3 ? GREEN : 'var(--paper-2)', opacity: i === 3 ? 0.07 : 0.55 }, svg));
    s('line', { x1: xs(25), x2: xs(25), y1: m.t, y2: H - m.b, stroke: 'var(--line-2)' }, svg);
    s('line', { x1: m.l, x2: W - m.r, y1: ys(50), y2: ys(50), stroke: 'var(--line-2)' }, svg);
    xTicks(svg, xs, [10, 20, 30, 40], H - m.b, (v) => v);
    yGrid(svg, ys, [0, 50, 100], m.l, m.l);
    t(svg, (m.l + W - m.r) / 2, H - 4, 'Self-esteem (Rosenberg, 10–40)', { 'text-anchor': 'middle' });
    const px = xs(Math.max(10, Math.min(40, x))), py = ys(Math.max(0, Math.min(100, y)));
    // corner labels, moved to the other edge of the quadrant if the dot is near
    const corner = [[xs(10) + 8, ys(100) + 16, 'start', labels.tl], [xs(40) - 8, ys(100) + 16, 'end', labels.tr], [xs(10) + 8, ys(0) - 8, 'start', labels.bl], [xs(40) - 8, ys(0) - 8, 'end', labels.br]];
    corner.forEach(([cx, cy, anchor, lab], i) => {
      let yy = cy;
      if (Math.abs(px - cx) < 120 && Math.abs(py - cy) < 26) yy = i < 2 ? ys(50) - 8 : ys(50) + 18;
      t(svg, cx, yy, lab, { 'text-anchor': anchor, class: 'lbl' });
    });
    const d = dot(svg, px, py, ORANGE, 7);
    tipOn(hit(svg, px, py, 14), () => ({ title: 'You', rows: [{ value: String(x), label: 'self-esteem', color: ORANGE }, { value: String(Math.round(y)), label: 'Stakes index' }] }), d);
    t(svg, m.l, m.t - 10, 'Stakes index (how much self-worth rides on results)', { class: 'lbl' });
    return { height: H, label: 'Self-esteem by contingency quadrant' };
  });
}
