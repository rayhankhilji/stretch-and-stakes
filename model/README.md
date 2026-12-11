# SSA inference model: amortised simulation-based inference

**Status: trained on simulated agents only. No human data exist yet. The model must be re-trained and validated on human data from Study 1 before any estimate is treated as a measurement.** Every `infer()` output carries this caveat in `note`.

## What it does
From one participant's 22 features (spec 3.1), the app estimates their latent SST parameters (Stretch Δ, Stakes S, preferred success q, belief asymmetry a), each with an 80% interval, plus probabilities for the 6 Stretch × Stakes types. The method is amortised simulation-based inference (Cranmer, Brehmer & Louppe, 2020):

1. `app_emulator.py` simulates agents doing exactly the app's task: calibration staircase, Challenge Round with spike and bonus blocks, ratings and questionnaires.
2. The 22 features are computed from the simulated observations only, with the same code the app uses.
3. Neural networks learn the inverse map from features to latents.

| file | purpose |
|---|---|
| `app_emulator.py` | `PRIORS`, `MEASUREMENT`, `TARGET_DEFINITIONS`, `simulate_agents()`, `features_from_observed(obs)` (pure Python reference to port to `analysis.js`), `features_vectorised()` (fast training version, checked to be identical) |
| `train_sbi.py` | simulate 200k agents (cached in `cache/`), train, validate, export weights, fixtures and figure |
| `make_delta_star.py` | `app/data/delta_star.json` (achievement curves from `sst_model.simulate`, clamped mode) |
| `test_sbi.mjs` | node test: `app/js/sbi.js` against the Python reference |
| `fixtures/feature_cases.json` | 3 observed sessions with expected features and expected `infer()` output. Use it to unit-test the JS feature port (tolerance 1e-9). |
| `fixtures/sbi_test_rows.json` | 500 held-out simulated feature rows with Python predictions |
| `sbi_metrics.json`, `sbi_validation.png` | validation results |

## Re-running
```
pip install torch --index-url https://download.pytorch.org/whl/cpu   # numpy and matplotlib also needed
python3 model/train_sbi.py            # about 5 min on 4 CPUs (simulation 3.5 min, training 1.5 min); --resim forces re-simulation
python3 model/make_delta_star.py      # about 30 s
node model/test_sbi.mjs               # JS vs Python parity (9,844 checks, max error 1e-15)
```
All seeds are fixed.

## Generative model (simulated participant)
The full list is in `PRIORS` and `MEASUREMENT` in `app_emulator.py`. The key points:

- **Skill.** True skill K_d per domain is marginally U(2, 9), and the three domains are correlated (Gaussian copula, ρ = .6).
- **Calibration.** This is the spec 2.3 staircase exactly: grid 0–11 in steps of .05, prior N(5, 2.5²), β = .9, lapse .04, next level = round(E[θ] − 1), 12 trials. Rapid guesses are disengaged responses. They are **incorrect by construction** (spec 2.3: rapid = fast AND incorrect) and are excluded from the posterior. K̂_d = posterior mean.
- **Belief.** Initial belief B_d = K̂_d + β(Δ_trait + domain offset). Beliefs are anchored on the staircase estimate, because both the person and the staircase draw on the same experience.
  - Choice: c = clamp(round(B − β·logit q + noise), 1, 10).
  - Prediction: round(4σ((B − c)/β) + noise).
- **Spike.** The level presented is min(10, c + 3). The revised prediction gets extra pessimism of 1.5·S, and threat jumps by 0.6·S·G/8.
- **Success.** p = (1 − λ)σ((K − βu − L)/β).
- **Ego threat.** Updated per item: u ← max(0, (1 − d)u + d·G·S·(expected − o)), with G = 8·e^{N(0, .25)} and a per-block rate d_block ~ U(.15, .35), converted to a per-item rate.
- **Learning.** K += η·g(p)/(1 + u) (Speed).
- **Belief updating.** Updated after each block with α± as in the paper (Equation 6), including defensive discounting (1 − ρS) and growth visibility.
- **Rapid guesses within blocks.** Their rate rises with u and with low engagement.
- **Bonus decision.** The hazard of stopping rises with u − θ and with fatigue, and falls with the Shots trait.
- **Prior link for a.** a = Δ_trait + ln(1 − ρS) + N(0, .6). This assumes the trait Stretch is roughly the person's life-long equilibrium (Stretch law). As a result, much of what the network "knows" about a comes from this assumption (see below).
- **Measurement assumptions** (all noisy, with a person-level Likert response style):
  - Threat rating: monotone in u (plus some trait S).
  - stateStakes: monotone in S, plus an extra rise after a block with fewer correct than expected.
  - Absorption: peaks when the true success probability is near .85 and u is low.
  - SSI stakes = 1 + 4S + N(0, .55).
  - SSI shots is driven by the Shots trait.
  - SSI calibration is only weakly related to |Δ| (people judge their own calibration poorly).
  - RSES rises with Δ and falls with S.

  These are a-priori choices. Study 1 data should replace them.

### Targets (precise definitions)
- **delta** (realised belief Stretch): the mean over the 8 non-spike main blocks of (B_{d,b} − K_{d,b})/β.
  - B_{d,b} is the latent belief just before choosing, without the per-block tremble.
  - K_{d,b} is the **true** current skill.
  - Delta therefore includes the staircase's calibration error and any within-session belief drift. It is the theory's Stretch, not the app's measured Δ_b.
- **S, q, a**: the latent parameters.
- **type**: the spec 3.1 regions applied to (delta, S).

## Networks
- **Ensembles.** Two ensembles of 3 MLPs each (22 → 64 → 64 → k, ReLU). Inputs are standardised; the means and SDs are stored in the weights file.
- **Regression.** Outputs, in standardised target units: posterior mean (MSE loss) plus the 10% and 90% quantiles (pinball loss) for delta, S, q and a.
- **Classifier.** 6-way softmax with temperature scaling (T = 1.02, fitted on the validation split).
- **Split and size.** 160k train / 20k validation / 20k test. Weights are rounded to 5 significant digits (`sbi_weights.json`, 338 KB).
- **Metadata.** The JSON also stores `priors`, `measurement_model`, `target_definitions`, `validation` and `identifiable`.

## Validation (20,000 held-out simulated agents, using the exported rounded weights)
| target | R² | RMSE (prior SD) | 80% interval coverage | mean width | identifiable |
|---|---|---|---|---|---|
| Δ (realised) | .844 | .45 (1.14) | .804 | 1.14 | yes |
| S | .919 | .082 (.29) | .798 | .21 | yes |
| q | .748 | .046 (.091) | .798 | .11 | yes |
| a | .695 | .67 (1.22) | .799 | 1.74 | **no** |

- **Types.** Accuracy .747 (chance about .19). Accuracy on the Stretch band alone is .803; on the Stakes half alone it is .929. ECE is .007 on test (.010 on validation), log loss .605, Brier .345. Errors are almost all between adjacent regions; see the confusion matrix in `sbi_validation.png`. The middle band (quiet ego / fragile perfectionist) is hardest (.60–.62), because it is only 1 logit unit wide.
- **Why a is flagged `identifiable:false`.** A linear model on the network's own Δ and S estimates already gives R² = .647 for a, so the session adds only about .05 beyond the prior link between a, Δ and S. Nine blocks give too few belief updates to measure the asymmetry directly; `f_asym` is very noisy. Report a only as theory-implied.

## Notes for the front-end (`analysis.js` port)
Feature conventions, which the fixtures enforce:
- `f_stretch_sd` uses the sample SD (n − 1) and needs at least 2 values.
- Rapid trial = `rapid && !correct`. This applies to `f_rapid_rate` (rapid-incorrect items ÷ all logged main-phase items, bonus included) and to every posterior update.
- `f_retreat` / `f_advance` are outcome-defined: k/4 ≤ .5 counts as a failure block and k/4 ≥ .75 as a success block. Both b and b + 1 must be in 1–9, and b + 1 must not be 5.
- `f_asym` uses b′ = b + 3, with both blocks within 1–9 (bonus blocks are not used). It needs at least one block with PE > .1 and at least one with PE < −.1; otherwise it takes its default.
- `f_threat_react` needs at least 3 points and non-zero variance in PE.
- `f_speed` adds non-rapid main-phase items (bonus included, at the presented level) to the calibration posterior.
- K is recomputed from the 12 adaptive calibration trials. Practice items are excluded.
- Missing values are skipped; a feature that cannot be computed takes its spec default.

## Limitations
- The priors, the measurement model and the theory itself are assumptions. High accuracy here only shows that the task is informative *if* people behave like SST agents.
- Expect lower accuracy on humans.
- The network extrapolates poorly outside the simulated feature ranges.
- Re-fit after Study 1 by recalibrating the priors and measurement model, re-training, and validating against held-out human data, for example with simulation-based calibration and posterior predictive checks.
- delta_star curves come from the paper's model with default parameters and luck s overridden. Treat them as theory illustrations, not individual predictions.
