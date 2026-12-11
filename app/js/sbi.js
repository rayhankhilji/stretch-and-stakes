// sbi.js — amortised simulation-based inference for the Stretch–Stakes Assessment.
// ES module, no dependencies. Weights: data/sbi_weights.json (model/train_sbi.py).
// Achievement curves: data/delta_star.json (model/make_delta_star.py).
//
//   await loadSBI();            infer(features) -> spec 3.1 object
//   await loadDeltaStar();      deltaStar(envType, S, s), relAchievement(envType, S, s, delta)
//
// IMPORTANT: the network was trained on simulated agents only (model/app_emulator.py).
// It has not been validated on human data; every output carries that note.

let W = null;   // weights
let DS = null;  // delta-star tables

export async function loadSBI(url = 'data/sbi_weights.json') {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`loadSBI: ${r.status} ${url}`);
  setSBIWeights(await r.json());
  return W;
}

/** Use already-parsed weights (e.g. in tests or bundlers). */
export function setSBIWeights(json) { W = json; }

export function sbiReady() { return W !== null; }

function dense(layers, x) {
  let h = x;
  for (let li = 0; li < layers.length; li++) {
    const { W: M, b } = layers[li];
    const out = new Array(b.length);
    for (let i = 0; i < b.length; i++) {
      const row = M[i];
      let s = b[i];
      for (let j = 0; j < row.length; j++) s += row[j] * h[j];
      out[i] = li < layers.length - 1 ? (s > 0 ? s : 0) : s;   // ReLU on hidden layers
    }
    h = out;
  }
  return h;
}

function ensemble(members, x) {
  let acc = null;
  for (const m of members) {
    const o = dense(m.layers, x);
    if (!acc) acc = o.slice(); else for (let i = 0; i < o.length; i++) acc[i] += o[i];
  }
  return acc.map((v) => v / members.length);
}

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

/** Feature vector in model order; missing / null / NaN / non-numeric -> spec default. */
export function featureVector(features = {}) {
  return W.feature_keys.map((k) => {
    const v = features == null ? undefined : features[k];
    return typeof v === 'number' && Number.isFinite(v) ? v : W.feature_defaults[k];
  });
}

/**
 * @param {Object} features  the 22 spec-3.1 features keyed by name (f_stretch_mean, ...)
 * @returns {{version, delta:{mean,lo,hi}, S:{mean,lo,hi}, q:{mean,lo,hi}, a:{mean,lo,hi},
 *            types:Object<string,number>, identifiable:Object<string,boolean>, interval:number, note:string}}
 */
export function infer(features) {
  if (!W) throw new Error('infer: call loadSBI() first');
  const raw = featureVector(features);
  const x = raw.map((v, i) => (v - W.x_mean[i]) / W.x_sd[i]);
  const reg = ensemble(W.regression.members, x);
  const res = { version: W.version };
  W.targets.forEach((t, j) => {
    const [lo0, hi0] = W.clamps[t];
    const un = (z) => clamp(z * W.y_sd[j] + W.y_mean[j], lo0, hi0);
    const mean = un(reg[j]);
    res[t] = { mean, lo: Math.min(un(reg[4 + j]), mean), hi: Math.max(un(reg[8 + j]), mean) };
  });
  const T = W.classifier.temperature;
  const z = ensemble(W.classifier.members, x).map((v) => v / T);
  const mx = Math.max(...z);
  const e = z.map((v) => Math.exp(v - mx));
  const se = e.reduce((a, b) => a + b, 0);
  res.types = {};
  W.type_names.forEach((nm, i) => { res.types[nm] = e[i] / se; });
  res.identifiable = { ...W.identifiable };
  res.interval = W.interval[1] - W.interval[0];   // 0.8: lo/hi are the 10% and 90% quantiles
  res.note = W.note;
  return res;
}

// ---------------------------------------------------------------- delta-star / achievement curves
export async function loadDeltaStar(url = 'data/delta_star.json') {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`loadDeltaStar: ${r.status} ${url}`);
  setDeltaStarData(await r.json());
  return DS;
}

export function setDeltaStarData(json) { DS = json; }

// index + fraction for linear interpolation on an ascending grid (clamped to the ends)
function locate(grid, v) {
  const n = grid.length;
  if (!(v > grid[0])) return [0, 0];
  if (v >= grid[n - 1]) return [n - 2, 1];
  let i = 0;
  while (v > grid[i + 1]) i++;
  return [i, (v - grid[i]) / (grid[i + 1] - grid[i])];
}

function envTable(envType) {
  if (!DS) throw new Error('call loadDeltaStar() first');
  const e = DS.envs[envType];
  if (!e) throw new Error(`unknown envType '${envType}' (steady | threshold | convex)`);
  return e;
}

/** Optimal Stretch Δ* for envType ('steady'|'threshold'|'convex'), Stakes S (0..1), luck s (0.4..1.6). Bilinear in (S, s). */
export function deltaStar(envType, S, s) {
  const e = envTable(envType);
  const [i, fi] = locate(DS.S, S);
  const [j, fj] = locate(DS.s, s);
  const g = e.delta_star;
  return (1 - fi) * ((1 - fj) * g[i][j] + fj * g[i][j + 1]) + fi * ((1 - fj) * g[i + 1][j] + fj * g[i + 1][j + 1]);
}

/** Achievement relative to a calibrated (Δ=0), S=0 person in the same environment. Bilinear in (S, s), linear in Δ. */
export function relAchievement(envType, S, s, delta) {
  const e = envTable(envType);
  const [i, fi] = locate(DS.S, S);
  const [j, fj] = locate(DS.s, s);
  const [k, fk] = locate(DS.delta, delta);
  const r = e.rel;
  const at = (a, b) => (1 - fk) * r[a][b][k] + fk * r[a][b][k + 1];
  return (1 - fi) * ((1 - fj) * at(i, j) + fj * at(i, j + 1)) + fi * ((1 - fj) * at(i + 1, j) + fj * at(i + 1, j + 1));
}

/** Convenience: the whole curve for plotting, [{delta, rel}] over the stored Δ grid. */
export function achievementCurve(envType, S, s) {
  if (!DS) throw new Error('call loadDeltaStar() first');
  return DS.delta.map((d) => ({ delta: d, rel: relAchievement(envType, S, s, d) }));
}
