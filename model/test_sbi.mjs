// node model/test_sbi.mjs — checks app/js/sbi.js against the Python reference (model/train_sbi.py: infer_np)
// on the 3 fixture sessions and 500 held-out simulated feature rows, plus delta-star helpers.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const sbi = await import(pathToFileURL(join(root, 'app/js/sbi.js')).href);
const readJSON = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));

sbi.setSBIWeights(readJSON('app/data/sbi_weights.json'));
sbi.setDeltaStarData(readJSON('app/data/delta_star.json'));
const TOL = 1e-3;
let fails = 0, checks = 0, maxErr = 0;
const TARGETS = ['delta', 'S', 'q', 'a'];

function cmp(label, got, exp) {
  checks++;
  const e = Math.abs(got - exp);
  maxErr = Math.max(maxErr, e);
  if (!(e <= TOL)) { fails++; if (fails < 20) console.error(`FAIL ${label}: js=${got} py=${exp}`); }
}

function checkOutput(label, out, exp, typeNames) {
  for (const t of TARGETS) for (const k of ['mean', 'lo', 'hi']) cmp(`${label} ${t}.${k}`, out[t][k], exp[t][k]);
  const probs = Array.isArray(exp.types) ? exp.types : typeNames.map((n) => exp.types[n]);
  typeNames.forEach((n, i) => cmp(`${label} types.${n}`, out.types[n], probs[i]));
  const sum = Object.values(out.types).reduce((a, b) => a + b, 0);
  cmp(`${label} sum(types)`, sum, 1);
  for (const key of ['version', 'note', 'identifiable']) if (!(key in out)) { fails++; console.error(`missing ${key}`); }
  for (const t of TARGETS) if (!(out[t].lo <= out[t].mean && out[t].mean <= out[t].hi)) { fails++; console.error(`${label} ${t} lo<=mean<=hi violated`); }
}

// 1. fixture sessions (features computed by the Python reference features_from_observed)
const fx = readJSON('model/fixtures/feature_cases.json');
const names = readJSON('model/fixtures/sbi_test_rows.json').type_names;
fx.cases.forEach((c, i) => checkOutput(`fixture${i + 1}`, sbi.infer(c.expected_features), c.expected_infer, names));

// 2. 500 held-out simulated rows (some with null features -> defaults)
const rows = readJSON('model/fixtures/sbi_test_rows.json').rows;
rows.forEach((r, i) => checkOutput(`row${i}`, sbi.infer(r.features), r.expected, names));

// 3. robustness: empty / garbage input -> defaults, still a valid distribution
const d0 = sbi.infer({});
const d1 = sbi.infer({ f_q: NaN, f_rses: 'x', f_bonus: null });
checkOutput('defaults', d1, d0, names);

// 4. delta-star helpers: grid points reproduce the table; interpolation stays between neighbours
const DS = readJSON('app/data/delta_star.json');
for (const env of Object.keys(DS.envs)) {
  DS.S.forEach((S, i) => DS.s.forEach((s, j) => {
    cmp(`dstar ${env} ${S} ${s}`, sbi.deltaStar(env, S, s), DS.envs[env].delta_star[i][j]);
    cmp(`rel ${env} ${S} ${s} d0`, sbi.relAchievement(env, S, s, DS.delta[7]), DS.envs[env].rel[i][j][7]);
  }));
  const a = sbi.deltaStar(env, 0.3, 0.8), b = sbi.deltaStar(env, 0.4, 0.8), m = sbi.deltaStar(env, 0.35, 0.8);
  cmp(`dstar midpoint ${env}`, m, (a + b) / 2);
}
cmp('rel(steady, S=0, s=0.4, delta=0) == 1', sbi.relAchievement('steady', 0, 0.4, 0), 1);

console.log(`checks: ${checks}, failures: ${fails}, max |js - py| = ${maxErr.toExponential(2)}`);
console.log('example infer(fixture 1):', JSON.stringify(sbi.infer(fx.cases[0].expected_features), null, 1));
process.exit(fails ? 1 : 0);
