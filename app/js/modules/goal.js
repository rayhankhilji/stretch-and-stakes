// Module 1: your goal + goal environment.
import { form } from '../ui.js';
import { GOAL_CATEGORIES, HORIZONS, ENV_G1, envTypeFromG1, noiseFromG2, domainPhrase } from '../items.js';

export async function run(ctx) {
  const S = ctx.session;
  const g = S.goal || {};
  if (!g.text || g.importance == null) {
    ctx.progress(0.05);
    const a = await form({
      eyebrow: 'Part 1 · Your goal',
      title: 'What are you working towards?',
      leadHTML: '<p>Think of one goal that genuinely matters to you right now. We will use it throughout, and your report will be about it.</p>',
      fields: [
        { id: 'text', type: 'textarea', label: 'My main goal is…', max: 200, rows: 2, placeholder: 'e.g. Get promoted to senior designer', minLen: 3 },
        { id: 'category', type: 'choice', label: 'Which area is it in?', layout: 'grid3', options: GOAL_CATEGORIES.map((c) => ({ value: c.value, label: c.label })) },
        { id: 'horizon', type: 'choice', label: 'When do you hope to achieve it?', layout: 'row', options: HORIZONS.map((h) => ({ value: h.value, label: h.label })) },
        { id: 'importance', type: 'scale', n: 7, label: 'How important is it to you?', anchors: ['Slightly', '', 'Extremely'] },
      ],
      values: g,
    });
    Object.assign(g, a, { domainPhrase: domainPhrase(a.category) });
    S.goal = g;
    ctx.save();
  }
  ctx.progress(0.5);
  if (!g.env) {
    const e = await form({
      eyebrow: 'Part 1 · Your goal',
      title: 'What kind of game is it?',
      leadHTML: '<p>Different goals reward different strategies. These five questions tell us which kind of environment you are playing in.</p>',
      fields: [
        { id: 'G1', type: 'choice', label: 'How is success decided?', layout: 'stack', options: ENV_G1.map((x) => ({ value: x.value, label: x.label, sub: x.sub })) },
        { id: 'G2', type: 'scale', n: 7, label: 'How much does luck decide the result of a single attempt?', anchors: ['Hardly at all', '', 'Mostly luck'] },
        { id: 'G3', type: 'choice', label: 'How many real attempts can you make in the next year?', layout: 'row', options: ['1', '2-3', '4-10', '11-50', '50+'].map((x) => ({ value: x, label: x.replace('-', '–') })) },
        { id: 'G4', type: 'scale', n: 7, label: 'How costly is a failed attempt?', anchors: ['Barely matters', '', 'Very costly'] },
        { id: 'G5', type: 'choice', label: 'How quickly do you find out how an attempt went?', layout: 'row', options: [['days', 'Days'], ['weeks', 'Weeks'], ['months', 'Months'], ['years', 'Years']].map(([value, label]) => ({ value, label })) },
      ],
    });
    g.env = e;
    g.envType = envTypeFromG1(e.G1);
    g.s = noiseFromG2(e.G2);
    ctx.save();
  }
  ctx.progress(1);
}
