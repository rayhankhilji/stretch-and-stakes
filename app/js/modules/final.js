// Module 7: final questions.
import { form } from '../ui.js';
import { ordinal } from '../util.js';

export async function run(ctx) {
  const S = ctx.session;
  if (S.final) return;
  ctx.progress(0.1);
  const pct = (id, name) => ({ id, type: 'slider', min: 0, max: 100, format: ordinal, label: `${name}: compared with other people, where do you think you rank?`, anchors: ['Bottom', 'Average', 'Top'] });
  const yn = [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }];
  S.final = await form({
    eyebrow: 'Final questions',
    title: 'Last few questions',
    fields: [
      pct('selfPctN', 'Numbers'), pct('selfPctM', 'Memory'), pct('selfPctP', 'Patterns'),
      { id: 'effort', type: 'scale', n: 7, label: 'How much effort did you put into the games?', anchors: ['Very little', '', 'My very best'] },
      { id: 'outsideHelp', type: 'choice', layout: 'row', label: 'Did you use any outside help (calculator, notes, another person)?', options: yn },
      { id: 'honesty', type: 'choice', layout: 'row', label: 'Honestly: should we use your data? (Say no if you rushed, were distracted or were just exploring.)', options: yn },
    ],
    submit: 'See my results',
  });
  S.meta.completedAt = new Date().toISOString();
  ctx.save();
  ctx.progress(1);
}
