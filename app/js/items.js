// Item banks and copy. Questionnaire texts follow docs/SPEC.md section 2.

export const GOAL_CATEGORIES = [
  { value: 'career', label: 'Career', phrase: 'my career' },
  { value: 'education', label: 'Education', phrase: 'my studies' },
  { value: 'business', label: 'Business', phrase: 'my business' },
  { value: 'money_home', label: 'Money & home', phrase: 'my finances' },
  { value: 'health_fitness', label: 'Health & fitness', phrase: 'my health and fitness' },
  { value: 'creative', label: 'Creative work', phrase: 'my creative work' },
  { value: 'relationships', label: 'Relationships', phrase: 'my relationships' },
  { value: 'sport', label: 'Sport', phrase: 'my sport' },
  { value: 'other', label: 'Something else', phrase: 'the area of my main goal' },
];
export const domainPhrase = (cat) => (GOAL_CATEGORIES.find((c) => c.value === cat) || GOAL_CATEGORIES[8]).phrase;

export const HORIZONS = [
  { value: '3m', label: '3 months', phrase: 'three months' },
  { value: '6m', label: '6 months', phrase: 'six months' },
  { value: '1y', label: '1 year', phrase: 'one year' },
  { value: '3y', label: '3 years', phrase: 'three years' },
  { value: '5y+', label: '5 years +', phrase: 'five years' },
];
export const horizonPhrase = (h) => (HORIZONS.find((x) => x.value === h) || HORIZONS[2]).phrase;

export const ENV_G1 = [
  { value: 'all_or_nothing', label: 'All or nothing', sub: 'You either clear a bar (get the job, pass the exam) or you don’t', env: 'threshold' },
  { value: 'builds_steadily', label: 'It builds up steadily', sub: 'Each bit of progress adds to the last', env: 'steady' },
  { value: 'few_big_wins', label: 'A few big wins', sub: 'Most attempts come to little; a rare one pays off hugely', env: 'convex' },
];
export const envTypeFromG1 = (g1) => (ENV_G1.find((x) => x.value === g1) || ENV_G1[1]).env;
export const noiseFromG2 = (g2) => 0.4 + 0.2 * (g2 - 1);
export const ENV_NAMES = { threshold: 'Threshold (all or nothing)', steady: 'Steady accumulation', convex: 'Few big wins (heavy-tailed)' };

export const LIKERT5_ACC = ['Very inaccurate', 'Moderately inaccurate', 'Neither', 'Moderately accurate', 'Very accurate'];
export const LIKERT5_AGREE = ['Strongly disagree', 'Disagree', 'Neither agree nor disagree', 'Agree', 'Strongly agree'];
export const LIKERT4_RSES = ['Strongly disagree', 'Disagree', 'Agree', 'Strongly agree'];

export const IPIP = [
  ['E1', 'E', false, 'Am the life of the party.'], ['E2', 'E', true, 'Don’t talk a lot.'],
  ['E3', 'E', false, 'Talk to a lot of different people at parties.'], ['E4', 'E', true, 'Keep in the background.'],
  ['A1', 'A', false, 'Sympathize with others’ feelings.'], ['A2', 'A', true, 'Am not interested in other people’s problems.'],
  ['A3', 'A', false, 'Feel others’ emotions.'], ['A4', 'A', true, 'Am not really interested in others.'],
  ['C1', 'C', false, 'Get chores done right away.'], ['C2', 'C', true, 'Often forget to put things back in their proper place.'],
  ['C3', 'C', false, 'Like order.'], ['C4', 'C', true, 'Make a mess of things.'],
  ['N1', 'N', false, 'Have frequent mood swings.'], ['N2', 'N', true, 'Am relaxed most of the time.'],
  ['N3', 'N', false, 'Get upset easily.'], ['N4', 'N', true, 'Seldom feel blue.'],
  ['I1', 'I', false, 'Have a vivid imagination.'], ['I2', 'I', true, 'Am not interested in abstract ideas.'],
  ['I3', 'I', true, 'Have difficulty understanding abstract ideas.'], ['I4', 'I', true, 'Do not have a good imagination.'],
].map(([id, sub, rev, text]) => ({ id, sub, rev, text }));
export const IPIP_TRAITS = { E: 'Extraversion', A: 'Agreeableness', C: 'Conscientiousness', N: 'Neuroticism', I: 'Intellect / imagination' };

// Stretch–Stakes Inventory: 24 items + attention check, from the pilot prototype.
export const SSI = [
  ['S1', 'stakes', false, 'When I fail at [DOMAIN], it feels like a verdict on who I am.'],
  ['S2', 'stakes', false, 'My sense of self-worth rises and falls with how well I do in [DOMAIN].'],
  ['S3', 'stakes', false, 'I avoid situations in [DOMAIN] where I might be seen to fail.'],
  ['S4', 'stakes', false, 'After a setback in [DOMAIN], I find it hard to stop replaying it.'],
  ['S5', 'stakes', false, 'If I stopped being good at [DOMAIN], I would not know who I am.'],
  ['S6', 'stakes', true, 'I can fail badly in [DOMAIN] and still feel fundamentally okay about myself.'],
  ['H1', 'shots', false, 'I put myself forward for opportunities in [DOMAIN] even when my chances seem low.'],
  ['H2', 'shots', false, 'I take many attempts rather than waiting for the perfect one.'],
  ['H3', 'shots', true, 'I often talk myself out of applying, pitching, or trying in [DOMAIN].'],
  ['H4', 'shots', false, 'After a rejection in [DOMAIN], I try again within days rather than months.'],
  ['H5', 'shots', false, 'I deliberately increase the number of people, places, or chances I am exposed to in [DOMAIN].'],
  ['H6', 'shots', true, 'I have given up on goals in [DOMAIN] after only a few failures.'],
  ['P1', 'speed', false, 'After each attempt in [DOMAIN], I identify specifically what to change next time.'],
  ['P2', 'speed', false, 'I actively seek feedback that might be unpleasant to hear.'],
  ['P3', 'speed', false, 'I practise at a level that is just beyond what I can comfortably do.'],
  ['P4', 'speed', true, 'I tend to repeat the same approach even when it is not working.'],
  ['P5', 'speed', false, 'I can point to concrete ways my skills in [DOMAIN] have improved in the last three months.'],
  ['P6', 'speed', false, 'I often lose track of time when working on [DOMAIN] because I am fully absorbed.'],
  ['C1', 'calibration', false, 'I write down or state predictions about my performance and check them afterwards.'],
  ['C2', 'calibration', false, 'I know roughly how often my predictions about my own performance turn out correct.'],
  ['C3', 'calibration', true, 'I am often surprised by how my results in [DOMAIN] turn out.'],
  ['C4', 'calibration', false, 'Before a big attempt, I imagine specific ways it could fail and plan for them.'],
  ['C5', 'calibration', false, 'I can tell the difference between feeling confident and having evidence that I am ready.'],
  ['C6', 'calibration', false, 'People who know my work would describe my self-assessment as accurate.'],
].map(([id, sub, rev, text]) => ({ id, sub, rev, text }));
export const SSI_ATTENTION = { id: 'ATT', sub: 'attention', rev: false, text: 'Please select ‘Agree’ for this item.', expected: 4 };
export const SSI_SUBSCALES = ['stakes', 'shots', 'speed', 'calibration'];

export const RSES = [
  [1, false, 'On the whole, I am satisfied with myself.'],
  [2, true, 'At times I think I am no good at all.'],
  [3, false, 'I feel that I have a number of good qualities.'],
  [4, false, 'I am able to do things as well as most other people.'],
  [5, true, 'I feel I do not have much to be proud of.'],
  [6, true, 'I certainly feel useless at times.'],
  [7, false, 'I feel that I’m a person of worth, at least on an equal plane with others.'],
  [8, true, 'I wish I could have more respect for myself.'],
  [9, true, 'All in all, I am inclined to feel that I am a failure.'],
  [10, false, 'I take a positive attitude toward myself.'],
].map(([n, rev, text]) => ({ id: 'R' + n, rev, text }));

export const IM = [
  ['IM1', 'When I think about my goals, I picture the end result in vivid detail.'],
  ['IM2', 'When I picture my goals, I picture the specific steps I will take.'],
  ['IM3', 'I deliberately imagine what could go wrong and plan for it.'],
  ['IM4', 'After daydreaming about success, I sometimes feel as if I have already achieved it.'],
  ['IM5', 'I can form clear, vivid mental images.'],
  ['IM6', 'I believe that thinking positively about an outcome makes it more likely to happen.'],
  ['IM7', 'When I visualise, I see the scene through my own eyes rather than watching myself.'],
  ['IM8', 'My best work happens when I lose track of time.'],
].map(([id, text]) => ({ id, text }));

export const PROFILE_PARTS = {
  ipip: { title: 'How you tend to be', stem: 'I…', anchors: LIKERT5_ACC, n: 5, intro: 'Describe yourself as you generally are now, not as you wish to be. Go with your first answer.' },
  ssi: { title: 'You and your goal', stem: '', anchors: LIKERT5_AGREE, n: 5, intro: 'These statements are about the area of your main goal.' },
  rses: { title: 'How you see yourself', stem: '', anchors: LIKERT4_RSES, n: 4, intro: 'How strongly do you agree with each statement?' },
  im: { title: 'Imagination & mindset', stem: '', anchors: LIKERT5_AGREE, n: 5, intro: 'Last set: how you use your imagination.' },
};

export const INTERLUDES = {
  afterIpip: {
    title: 'Your broad sketch',
    text: 'Personality sets the weather; it does not decide the journey. What matters more for goals is how you aim, how much rides on each attempt, and how often you try.',
  },
  afterSsi: {
    title: 'A thought on Stakes',
    text: 'The same confidence boost that triples one person’s results can wreck another’s. The difference is Stakes: how much your self-worth rides on the outcome.',
  },
  afterRses: {
    title: 'Confidence is not self-esteem',
    text: 'Stretch is how far your aim sits above your current skill. A little stretch speeds learning. Too much wastes attempts and, when stakes are high, can tip into a sudden collapse.',
  },
};

export const IMAGERY_SCRIPTS = {
  outcome: {
    title: 'Imagine the result',
    paras: [
      'Settle in. Let your breathing follow the circle.',
      'Imagine you have already finished the Challenge Round, with a top score.',
      'See the final number on the screen: its size, its colour, how high it is.',
      'Feel how proud you are. Notice where that feeling sits in your body.',
      'Now imagine telling someone you know about the result, and their reaction.',
    ],
  },
  process: {
    title: 'Imagine the steps',
    paras: [
      'Settle in. Let your breathing follow the circle.',
      'Picture yourself in the Challenge Round, reading each problem carefully before you answer.',
      'See yourself holding numbers in mind, and tracing the tile positions as they light up.',
      'Imagine checking an answer before you submit it.',
      'Now imagine missing one, taking a breath, and calmly moving to the next.',
      'Finally, see yourself picking a level that stretches you, just beyond comfortable.',
    ],
  },
  control: {
    title: 'Imagine a familiar route',
    paras: [
      'Settle in. Let your breathing follow the circle.',
      'Picture a walk or route you know well, perhaps from your home to a nearby shop.',
      'Notice the ordinary details: the pavement, the buildings, any trees or signs.',
      'Hear the everyday sounds, and notice the weather and the light.',
      'Follow the route turn by turn, at a steady, unhurried pace.',
    ],
  },
};

export const PROBE_FALLBACK = [
  'What would you need to believe about yourself to take that step?',
  'What will you do if the first attempt does not work?',
];

export const DOMAIN_INFO = {
  N: { name: 'Numbers', verb: 'Work out the answer in your head', icon: '±' },
  M: { name: 'Memory', verb: 'Remember the order the tiles light up', icon: '▦' },
  P: { name: 'Patterns', verb: 'Find the next number in the series', icon: '⋯' },
};
