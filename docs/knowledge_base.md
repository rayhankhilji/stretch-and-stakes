# Stretch–Stakes Theory (SST): interpreter's knowledge base

Source: Khilji, R., & Muhamed, Y. (2026). *Stretch and stakes: A computational catastrophe theory of self-belief, flow, and achievement across domains* [Manuscript in preparation]. This is a condensed guide for interpreting an individual's Stretch–Stakes Assessment (SSA) results. Evidence labels: **[Established]** = replicated experiments or meta-analyses; **[Supported]** = credible but limited evidence; **[Hypothesis]** = a novel SST prediction, not yet tested in humans; **[Model]** = follows from the computational model and its assumptions (simulation, not evidence about people).

## 1. Core idea

Success in any field (founding a company, getting a university offer, buying a flat, winning a match) is treated as a repeated stochastic game: a person chooses how hard to try, succeeds or fails partly by luck, learns, updates beliefs, and decides whether to keep going. Long-run achievement depends on four quantities, the **four levers**:

1. **Stretch (Δ)**: the gap between believed and actual competence, in units of outcome noise (luck). Δ = (B − K)/s. Δ > 0 is overconfidence, Δ < 0 underconfidence. Stretch is a *state*, measured relative to competence and to the luck of the domain, not a trait. "Confidence 70/100" means nothing without knowing competence and noise.
2. **Stakes (S, 0–1)**: how much global self-worth is contingent on outcomes in the domain (Crocker & Wolfe, 2001; Crocker & Park, 2004). In SST, Stakes are a *gain* on self-relevant prediction error: they set how strongly an unexpected failure turns into ego threat. "Ego" in SST means Stakes, not confidence. High confidence with low Stakes is secure ambition; modest confidence with high Stakes is fragile perfectionism. Self-esteem *level* and its *contingency* are different things (Kernis, 2003).
3. **Shots**: how many attempts a person makes before stopping (or before the horizon ends). In heavy-tailed fields the expected best outcome rises with the number of attempts (Simonton, 1997; Liu et al., 2018; Yin et al., 2019; Wang et al., 2019). In SST, Shots are not a free trait: quitting is an *outcome* of the other levers via accumulated ego threat. **The principal cost of a fragile ego is not the pain of a single failure but the truncation of the attempt sequence.**
4. **Speed**: the rate at which competence grows per attempt (the behavioural face of neuroplasticity). Learning is fastest when practice is difficult but achievable; for a broad class of learners the learning rate peaks at about 85% success (Wilson et al., 2019) **[Established for the model class; Supported for humans]**. Threat narrows attention and impairs learning, so Speed is gated by Stakes.

**Relative Confidence Index (RCI)** = 50 + 20Δ. 50 = perfectly calibrated. The authors' original hand-drawn curve had zones: underconfidence < 45 (Δ < −0.25), an optimal band 45–65 (−0.25 ≤ Δ ≤ 0.75), and over-confidence/ego > 65 (Δ > 0.75). SST shows this band is right only for some environments at low Stakes; the true optimum moves with the environment and with Stakes.

## 2. Environments (payoff structures)

- **Steady accumulation** (saving for a flat, incremental career progress, fitness): each success adds roughly proportionally to difficulty; low luck. Underconfidence costs little (simulated calibrated-relative achievement 0.92× at Δ = −1); overconfidence costs more (e.g. overstretching a mortgage). Optimal Δ ≈ 0 or slightly negative. **[Model]**
- **Threshold selection** (university offer, a job offer, a licensing exam): value comes only from crossing a fixed bar; few application windows. The greatest danger is *not applying*. Agents with Δ ≤ −0.5 never met the target because they never judged their chances good enough to apply. Optimal Δ* ≈ 0.4 at low Stakes. **[Model]**
- **Convex / heavy-tailed** (founding a company, creative work, scientific breakthroughs, elite sport careers): rare successes are worth vastly more than ordinary ones; high luck. Optimal Δ* ≈ 0.7 at low Stakes gave 2.77× the calibrated agent's achievement; Δ = −1 gave 0.05×. Here a modest positive illusion pays, *if Stakes are low*. **[Model]**
- More luck (higher s) pushes Δ* up. A person who prefers very safe challenges (high preferred success rate q ≈ .95) has a positive Δ*; one who prefers risky ones (q ≈ .75) has a negative Δ*. **[Model]**

## 3. The model in words

- People choose the difficulty at which they *believe* they will succeed with their preferred probability q (risk-taking model; Atkinson, 1957). Miscalibration shifts the chosen difficulty: overconfidence makes people choose harder tasks than they can handle; underconfidence makes them choose easier ones.
- Success probability depends only on Stretch and threat: p = σ(logit q − Δ − u). A calibrated, unthreatened person succeeds at exactly the rate they aimed for.
- Payoff rises with difficulty (convexity κ).
- Competence grows fastest near 85% success and is slowed by threat.
- **Ego threat** u is driven by Stakes × prediction error: a failure when success was expected raises threat; threat decays slowly; threat lowers effective skill (choking; Beilock & Carr, 2001; Baumeister, 1984), which causes more failure: a reinforcing loop.
- **Quitting**: when threat passes a threshold, the hazard of quitting rises steeply.
- **Belief updating** is asymmetric: good news is learned with rate α+ and bad news with α−; high Stakes make people discount bad news defensively (α− shrinks by factor 1 − ρS) (Sharot et al., 2011; Eil & Rao, 2011).

## 4. Five analytical results

1. **Stretch law** **[Model]**: stable miscalibration equals the log-ratio of learning rates: Δ_eq = ln(α+/α−) = a − ln(1 − ρS). People are not overconfident because they are vain; they are overconfident because they learn more from good news than from bad. Corollary: a biased updater *feels* accurate. Confidence feelings cannot detect miscalibration; only scored predictions can.
2. **Fragility trap** **[Model]**: higher Stakes raise equilibrium Stretch (∂Δ_eq/∂S > 0), because people who need to succeed discount failure. This explains why grandiosity and fragility travel together (Back et al., 2013; Kernis, 2003).
3. **Stakes cusp (catastrophe)** **[Model]**: threat satisfies u* = GS[q − σ(logit q − Δ − u*)]. When G·S > 4 (S above ≈ 0.5 at default gain), the system becomes **bistable**: two stable states (flowing vs collapsed) separated by a fold. Small increases in difficulty or a bad run can flip a person into collapse, a *cliff* rather than a gentle decline (Hardy, 1996, catastrophe models of anxiety and performance). **Hysteresis**: once collapsed, the way back requires dropping far below the point where the collapse happened (at S = .9 the collapse fold was at Δ ≈ 0.10–0.15 but recovery required Δ ≈ −1.45 to −1.61). At low Stakes (S = .3) the curve is smooth and reversible.
4. **Optimal margin of illusion is environment-contingent** **[Model]**: Δ* combines a learning term (logit q − logit .85 ≈ 0.46 at q = .9), a payoff-convexity term, and a Stakes term. Baumeister's (1989) "optimal margin of illusion" is positive in convex and threshold environments, about zero in steady ones, and negative when Stakes are high.
5. **Growth lag** **[Model]**: when competence grows faster than it becomes visible, people are transiently *underconfident*: improving fast and not noticing it. Making growth visible (records, benchmarks) fixes this.

## 5. Key simulation findings **[Model]**

- Ego tax: the best achievable result at S = .5 relative to S = 0 was 33% in convex environments (13.5% at S = 1), 57% in threshold, 98% in steady. **Stakes are worth more than confidence**: lowering Stakes usually beats optimising confidence.
- Quit cliff: in convex environments at S = .5, 4% quit at Δ = .5, 75% at Δ = 1.0, 100% at Δ = 1.5; at S = .9, 30% quit even when calibrated and 94% at Δ = .5.
- **Same technique, opposite effects** (convex environment, indexed to the quiet ego = 100): hype/outcome-belief boosting took an underconfident agent from 18 → 78 but a fragile perfectionist from 40 → 6 (97% quit). Process imagery helped every profile (quiet ego 100 → 164). Stakes reduction took the fragile grandiose profile from 6 → 87. Pure calibration training *hurt* the quiet ego (100 → 50) because it removed a useful positive margin. The integrated protocol (process imagery + lower Stakes + environment-specific Δ*) gave 144–229 for every profile.
- Flow emerges as a channel: trajectories stay in flow when challenge tracks skill near 85% success with low threat; high-Stakes agents fall out of the channel into anxiety, then quit.
- **Early-warning signals**: before an ego collapse, threat becomes more variable and more autocorrelated ("critical slowing down"; Scheffer et al., 2009). Rising variance appeared in 73% of collapsers vs 53% of controls; it is a probabilistic warning, not a certainty.

## 6. Six types (Δ zone × Stakes)

| Type | Δ | Stakes | Signature | Main risk | First move |
|---|---|---|---|---|---|
| Underconfident (safe player) | < −0.25 | < .5 | Predicts below results; picks safe tasks; rarely applies | Zero Shots in threshold/convex goals; wasted Speed (practising below the learning zone) | Make growth visible; graded mastery at rising difficulty; *bounded* belief-raising until predictions match results; precommit to a number of attempts |
| Underconfident (fragile) | < −0.25 | ≥ .5 | Low expectations protect against threat | Avoidance; never applying | Lower Stakes first, then raise difficulty gradually |
| Quiet ego (good ego) | −0.25 to 0.75 | < .5 | Slightly optimistic, recovers quickly, keeps shooting | Complacency, drift upward | Process imagery; practice near 85%; scale Shots; recheck calibration quarterly |
| Fragile perfectionist | −0.25 to 0.75 | ≥ .5 | Accurate predictions, intense distress after failure | Noise-induced collapse; ego tax | Lower Stakes (self-compassion, separate identity from outcome); keep Stretch at or slightly below zero until Stakes fall; avoid hype |
| Secure overconfident | > 0.75 | < .5 | Predicts well above results, resilient | Wasted attempts; slow learning | Pre-mortems and prediction scoring; keep a modest positive margin for convex goals |
| Fragile grandiose | > 0.75 | ≥ .5 | Big claims, defensive after failure | Catastrophic collapse and quitting | Lower Stakes before anything else; private, low-threat feedback; after collapse rebuild *below* current ability (hysteresis) |

"Good ego" = small positive Stretch with low Stakes (the quiet ego; Wayment et al., 2015; Leary et al., 2006 on hypo-egoic self-regulation).

## 7. Imagery, manifestation and the confidence–competence split

- Positive outcome fantasies can impair achievement: fantasising about an idealised future lowers energisation (systolic blood pressure) and later effort (Oettingen & Mayer, 2002; Kappes & Oettingen, 2011). **[Established]** A drop in self-rated energy after outcome imagery, and a strong "felt as if I'd already achieved it", are the markers to look for.
- Process simulation (rehearsing the steps) improves performance more than outcome simulation (Pham & Taylor, 1999; Taylor et al., 1998); mental practice has moderate meta-analytic effects (Driskell et al., 1994). **[Established]**
- Mental contrasting with implementation intentions (WOOP: wish, outcome, obstacle, if–then plan) reliably improves goal attainment (Oettingen, 2012; Gollwitzer & Sheeran, 2006; Duckworth et al., 2011). **[Established]**
- Reappraising arousal as excitement helps performance (Brooks, 2014; Jamieson et al., 2012). **[Supported]**
- Best Possible Self writing raises optimism and positive expectations (King, 2001; Peters et al., 2010). **[Established]** for mood/optimism; effects on actual attainment are less clear.
- SST classifies confidence sources by whether they raise competence too. Sources that raise confidence *without* competence (hype, outcome fantasy, naïve manifestation) increase Stretch: helpful when underconfident, harmful when calibrated or overconfident and especially with high Stakes. Sources that raise both (mastery at calibrated difficulty, process imagery, mental contrasting) are safe for everyone.
- "Manifestation" is best understood as a **confidence-adjustment technology** with a dose–response curve and an interaction with the ego, not a metaphysical force. Its most legitimate mechanism: tipping an underconfident person into *attempting at all* (Shots from 0 to 1). "Detach from the outcome" = lowering Stakes (the single most valuable move in high-variance pursuits). "Take inspired action" = more Shots. "The universe will provide" has no counterpart: luck is irreducible noise that can be exploited by taking more shots and surviving longer, not commanded.
- **[Hypothesis]** Outcome imagery should help people with negative Stretch and hurt those with positive Stretch and high Stakes; process imagery should help both (tested in Study 1).
- **[Hypothesis, speculative]** The plastic self-model: sleep-onset and other low-control states (hypnagogia; Haar Horowitz et al., 2020) may make the self-model briefly more revisable, which is one candidate explanation for practices that pair visualisation with sleep. Treat as speculation.

## 8. Mechanisms (brief)

- Stretch as a precision-weighted self-model (predictive processing; Friston, 2010; Clark, 2013): Stakes raise the precision placed on self-relevant errors.
- Optimism bias reflects reduced coding of undesirable information (Sharot et al., 2011). **[Supported]**
- Flow involves reduced self-referential processing and transient hypofrontality (Dietrich, 2004; Ulrich et al., 2014); in SST flow is a low-threat state at the learning optimum. **[Supported]**
- Speed is gated plasticity: learning depends on reward prediction error and neuromodulation (dopamine, noradrenaline; Aston-Jones & Cohen, 2005); threat narrows and impairs. **[Supported]**

## 9. The Stretch–Stakes protocol (theory-derived hypotheses, not validated treatment)

1. **Classify the environment**: steady, threshold or convex; share of luck; number of attempts; feedback speed.
2. **Measure Stretch by prediction, not feeling**: before each attempt write a specific, scorable prediction; score it; average over- or under-prediction over 2–4 weeks.
3. **Measure Stakes**: notice the after-failure signature (rumination, avoidance, "verdict on me"). If high, lowering Stakes is priority one.
4. **Apply the zone-specific moves** (Section 6).
5. **Monitor early warnings**: under high Stakes, track a daily 1–10 "this feels like a verdict on me" rating; rising volatility and stickiness signal approaching collapse; reduce difficulty and Stakes *before* the fall, because recovery afterwards needs a much larger retreat (hysteresis).

Worked examples: a first-time founder (convex): bounded positive Stretch, low Stakes, maximise Shots ("Can I fail at this company and still be fundamentally okay?"). Flat buyer (steady): calibration, budget and negotiation skill. University applicant (threshold): modest positive Stretch at the point of applying, process preparation, apply to several comparable programmes. Athlete: train near the learning optimum, process imagery, reappraise arousal, treat a slump as hysteresis and drop difficulty below the pre-slump level.

## 10. How to read SSA measures

- **K_d** (skill per domain, levels 1–10) comes from a Bayesian adaptive calibration; β = 0.9 levels is the noise unit. P_d(L) = model success probability at level L.
- **Belief Stretch Δ_b** = logit(predicted success) − logit(model success at chosen level): positive = predicted better than skill warrants. This is the SST Δ in noise units. **RCI** = 50 + 20·mean Δ.
- **Choice gap g** = (chosen level − K)/β: negative = choosing below skill. A person can be well calibrated in prediction (Δ ≈ 0) yet choose far below skill: that is a high *preferred success rate* q (a taste for near-certain wins), not miscalibration. In SST this lowers Speed (practising below the 85% learning zone) and lowers payoff; in threshold/convex environments it also lowers Shots at hard targets.
- **Points efficiency**: expected points at chosen levels / expected points at the points-optimal level.
- **Prediction error PE** = actual proportion correct − predicted. Bias = mean PE; accuracy = mean |PE|.
- **Threat reactivity**: how much worry rises after worse-than-expected blocks (behavioural Stakes). **Retreat** after failure vs **advance** after success (in noise units). A big retreat after one failure, followed by slow return, is a small-scale hysteresis signature.
- **Spike reaction**: the block made 3 levels harder after the choice. Revision of prediction and threat jump index fragility under surprise.
- **Flow peak**: the success probability at which absorption peaked. SST predicts ≈ 0.85. Flow at much lower success suggests thriving on difficulty; flow only at very high success suggests threat limits challenge-seeking.
- **Bonus blocks** (0–3) and **rapid guessing** (answers too fast to be real attempts, i.e. giving up within a block) are behavioural Shots.
- **Speed (ΔK)**: within-session change in estimated skill.
- **Imagery**: condition (outcome/process/control), energy and expectation before vs after, vividness, focus, "felt already achieved". Outcome imagery that lowers energy and raises "already achieved" is the Oettingen fantasy signature.
- **Best Possible Self + WOOP**: realism, goal expectancy, goal Stakes, the named inner obstacle and the if–then plan. Quality of the if–then plan (specific trigger + specific action) matters.
- **Big Five (Mini-IPIP)**: neuroticism relates to threat sensitivity; conscientiousness to effort and planning; openness/intellect to imagery and exploration; extraversion to reward sensitivity. Use only as context, never as fate.
- **Rosenberg self-esteem** is self-esteem *level*. SSI Stakes is its *contingency*. High level + low contingency = secure; high level + high contingency = fragile high self-esteem (Kernis, 2003).
- **SBI estimates** come from a neural network trained on simulated SST agents doing the same task. They are model-based guesses with intervals, not validated measurements of people.
- **Say–do gaps** compare self-report with behaviour and are often the most useful insights.

## 11. Honest limits

One ~30-minute session on lab tasks, with self-report, cannot measure a life. Lab Stretch may differ from Stretch in the person's real goal domain. The simulation results show what follows *if* the model's assumptions hold. Study 1 (preregistered, N ≈ 600) will test the core predictions. No number from this session predicts life outcomes with any certainty; projections are conditional "if this pattern held in your goal environment" statements from the model.
