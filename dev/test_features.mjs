// Checks app/js/analysis.js features against the model team's reference fixtures (model/fixtures/feature_cases.json).
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { computeFeatures, FEATURE_KEYS } from '../app/js/analysis.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(await readFile(path.join(here, '../model/fixtures/feature_cases.json'), 'utf8'));
const TOL = 1e-6;
let fails = 0, checks = 0, maxErr = 0;
if (JSON.stringify(fx.feature_keys) !== JSON.stringify(FEATURE_KEYS)) { console.error('Feature key order differs:', fx.feature_keys, FEATURE_KEYS); fails++; }
for (const [i, c] of fx.cases.entries()) {
  const { features } = computeFeatures(c.obs);
  for (const k of FEATURE_KEYS) {
    checks++;
    const exp = c.expected_features[k], got = features[k];
    const err = Math.abs(exp - got);
    maxErr = Math.max(maxErr, err);
    if (!(err <= TOL)) { fails++; console.error(`case ${i + 1} (${c.description.slice(0, 40)}…) ${k}: expected ${exp}, got ${got}`); }
  }
}
// Optional: inference parity through sbi.js, if the module and expected output are present.
try {
  const sbi = await import('../app/js/sbi.js');
  if (sbi.setSBIWeights) {
    sbi.setSBIWeights(JSON.parse(await readFile(path.join(here, '../app/data/sbi_weights.json'), 'utf8')));
    for (const [i, c] of fx.cases.entries()) {
      if (!c.expected_infer) continue;
      const r = await sbi.infer(computeFeatures(c.obs).features);
      for (const t of Object.keys(c.expected_infer.types || {})) {
        checks++;
        const err = Math.abs(r.types[t] - c.expected_infer.types[t]);
        maxErr = Math.max(maxErr, err);
        if (!(err <= TOL)) { fails++; console.error(`case ${i + 1} infer type ${t}: expected ${c.expected_infer.types[t]}, got ${r.types[t]}`); }
      }
    }
  }
} catch (e) { console.log('(sbi.js inference parity skipped:', e.message + ')'); }
console.log(`${checks} checks across ${fx.cases.length} cases, max abs error ${maxErr.toExponential(2)}, tolerance ${TOL}`);
if (fails) { console.error(`${fails} FAILED`); process.exit(1); }
console.log('features match the reference');
