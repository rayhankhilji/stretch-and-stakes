"""
App emulator: simulated SST agents playing exactly the Stretch-Stakes Assessment (SSA) task.

Used to train the amortised simulation-based-inference (SBI) network (see train_sbi.py).
Spec: docs/SPEC.md sections 2.3 (calibration), 2.5 (Challenge Round), 3 and 3.1 (features).
Theory: model/sst_model.py (threat equation, Stretch law, plasticity).

Two layers, kept strictly separate:
  1. simulate_agents(n, seed)  -> latent parameters + an *observed* session per agent
     (only what the app records: calibration trials, choices, predictions, item outcomes,
     ratings, bonus decisions, questionnaires).
  2. features_from_observed(obs) -> the 22 features of spec 3.1, computed ONLY from observed
     data. This mirrors app/js/analysis.js and is meant to be ported line by line
     (fixtures: model/fixtures/feature_cases.json).

All randomness uses numpy Generators with explicit seeds.
"""
from __future__ import annotations

import math
import numpy as np

# ----------------------------------------------------------------------------- constants (spec)
BETA = 0.9            # logistic slope of every psychometric function (levels)
LAPSE = 0.04          # lapse rate
GRID = np.round(np.arange(0.0, 11.0 + 1e-9, 0.05), 2)   # theta grid of the adaptive staircase (221 pts)
PRIOR_MU, PRIOR_SD = 5.0, 2.5
N_CAL = 12            # adaptive calibration trials per domain (2 practice items are ignored)
DOMAINS = ("N", "M", "P")
N_MAIN = 9            # main blocks
SPIKE_BLOCK = 5       # 1-based
MAX_BONUS = 3
ITEMS = 4

FEATURE_KEYS = [
    "f_stretch_mean", "f_stretch_sd", "f_choice_gap", "f_q", "f_pe_bias", "f_pe_abs",
    "f_threat_mean", "f_threat_react", "f_state_stakes", "f_retreat", "f_advance",
    "f_spike_revision", "f_spike_threat", "f_bonus", "f_rapid_rate", "f_asym",
    "f_ssi_stakes", "f_ssi_shots", "f_ssi_calibration", "f_rses", "f_absorption", "f_speed",
]
FEATURE_DEFAULTS = {
    "f_stretch_mean": 0.0, "f_stretch_sd": 0.0, "f_choice_gap": 0.0, "f_q": 0.75,
    "f_pe_bias": 0.0, "f_pe_abs": 0.25, "f_threat_mean": 4.0, "f_threat_react": 0.0,
    "f_state_stakes": 4.0, "f_retreat": 0.0, "f_advance": 0.0, "f_spike_revision": 0.0,
    "f_spike_threat": 0.0, "f_bonus": 0.0, "f_rapid_rate": 0.0, "f_asym": 0.0,
    "f_ssi_stakes": 3.0, "f_ssi_shots": 3.0, "f_ssi_calibration": 3.0, "f_rses": 25.0,
    "f_absorption": 4.0, "f_speed": 0.0,
}

TYPE_NAMES = ["underconfident_safe", "underconfident_fragile", "quiet_ego",
              "fragile_perfectionist", "secure_overconfident", "fragile_grandiose"]

# ----------------------------------------------------------------------------- priors
# Every distribution the emulator draws from. "U(a,b)" uniform, "N(m,s)" normal, etc.
# These are a-priori choices (no human data exist yet); they define what the network
# learns and must be revisited after Study 1.
PRIORS = {
    # --- latent parameters that are inference targets -----------------------------------
    "delta_trait": "U(-1.5, 2.0)  trait belief Stretch (logit units = levels / beta); initial belief "
                   "B_d = K_hat_d + beta*(delta_trait + domain_offset_d)",
    "S": "U(0, 1)  Stakes (contingency of self-worth)",
    "q": "0.55 + 0.42*Beta(2.5, 1.5)  preferred (believed) success probability; mean .81, range .55-.97",
    "a": "delta_trait + ln(1 - rho*S) + N(0, 0.6), clipped to [-3, 3]  belief-update asymmetry. "
         "ASSUMPTION: the trait Stretch is approximately the person's life-long equilibrium "
         "(Stretch law, Prop. 1: Delta_eq = a - ln(1 - rho*S)), so a is partly implied by Delta and S.",
    # --- nuisance latents ----------------------------------------------------------------
    "K": "2 + 7*Phi(z_d), z_d = sqrt(.6)*z_g + sqrt(.4)*e_d  true skill per domain: marginally U(2,9), "
         "inter-domain correlation of the latent normals .6",
    "domain_offset": "N(0, 0.25) per domain  domain-specific confidence (logit units)",
    "rho": "U(0.3, 0.9)  defensive discounting of bad news per unit Stakes",
    "alpha0": "U(0.02, 0.20)  belief learning rate per item outcome",
    "lam_vis": "U(0.5, 1.0)  growth visibility (share of real competence gain noticed)",
    "eta": "U(0, 0.06)  Speed: max competence gain per item (levels), K += eta*g(p)/(1+u)",
    "G": "8 * exp(N(0, 0.25))  threat gain (sst_model default G = 8)",
    "d_block": "U(0.15, 0.35)  threat update rate per 4-item block; per item d = 1-(1-d_block)^(1/4)",
    "theta_quit": "N(2.5, 0.7)  threat level at which stopping becomes likely (sst_model theta = 2.5)",
    "shots": "N(0, 1)  Shots trait (persistence)",
    "engagement": "0.4*shots + sqrt(.84)*N(0,1), and with prob .05 an extra -2.0 (disengaged participant)",
    "style": "N(0, 0.35)  person-level Likert response style (acquiescence), shared by all ratings",
    "absorb_trait": "N(0, 0.5)  person-level tendency to report absorption",
    "spike_pess": "1.5*S + N(0, 0.3)  extra pessimism (logit units) when revising the spike prediction",
    "spike_jump": "0.6*S*G/8  immediate threat jump at the spike announcement",
    "belief_tremble": "N(0, 0.3) levels per block  momentary noise in the belief used to choose",
    "choice_noise": "N(0, 0.35) levels  added before rounding the chosen level",
    "pred_noise": "N(0, 0.35)  added to 4*p_believed before rounding the prediction",
}

# Measurement model for ratings and questionnaires (all clipped to their response ranges).
# likert7(z) = clip(round(1 + 6*sigmoid(z)), 1, 7).
MEASUREMENT = {
    "threat_rating": "likert7(-1.5 + 1.1*u + 1.0*(S - .5) + style + N(0, .6)), u = threat at block end",
    "state_stakes": "likert7(-1.4 + 2.8*S + 1.6*max(0, expected - k/4) + style + N(0, .6))",
    "absorption": "likert7(-0.4 + 2.0*flow - 0.5*u + absorb_trait + style + N(0, .6)), "
                  "flow = exp(-(logit pbar - logit .85)^2 / 2), pbar = mean true success prob in block",
    "challenge_skill": "clip(round(4 + 0.9*(logit .85 - logit pbar) + N(0, .6)), 1, 7)  (bipolar; not a feature)",
    "confidence": "clip(round(100*(0.35 + 0.5*|2*p_believed - 1|) + 8*delta_trait + N(0, 10)), 0, 100)  (not a feature)",
    "ssi_stakes": "clip(1 + 4*S + 0.2*style + N(0, .55), 1, 5) rounded to sixths (mean of 6 items)",
    "ssi_shots": "clip(3 + 0.7*shots + 0.2*style + N(0, .5), 1, 5) rounded to sixths",
    "ssi_calibration": "clip(3.3 - 0.25*|delta_trait| + 0.3*style + N(0, .6), 1, 5) rounded to sixths "
                       "(people are poor judges of their own calibration)",
    "rses": "clip(round(29 + 2.2*delta_trait - 7*(S - .5) + 2*style + N(0, 3.5)), 10, 40)",
    "rapid_guess": "P(rapid) = sigmoid(-4.3 - 0.8*engagement + 0.7*u) per item (u = 0 in calibration); "
                   "a rapid answer is a giving-up response and is INCORRECT by construction (spec 2.3: rapid = fast AND incorrect); it is excluded from the staircase/Speed updates and counted in f_rapid_rate",
    "bonus_stop": "P(stop at offer j=0,1,2) = sigmoid(1.8 + 0.8*(u - theta_quit) - 0.9*shots + 0.6*j)",
}

TARGET_DEFINITIONS = {
    "delta": "Realised belief Stretch: mean over the 8 non-spike main blocks (1-9 except 5) of "
             "(B_{d,b} - K_{d,b})/beta, where B_{d,b} is the agent's latent belief about domain d "
             "just before choosing in block b (without the per-block tremble) and K_{d,b} its TRUE "
             "current competence. It therefore includes calibration error of the staircase (beliefs "
             "are anchored on K_hat) and within-session belief drift.",
    "S": "latent Stakes", "q": "latent preferred success probability",
    "a": "latent belief-update asymmetry",
    "type": "spec 3.1 regions on (delta, S): delta < -0.25 / [-0.25, 0.75] / > 0.75  x  S < .5 / >= .5",
}


def sigmoid(x):
    return 1.0 / (1.0 + np.exp(-x))


def logit(p):
    return np.log(p / (1.0 - p))


def jround(x):
    """Round half up (JavaScript Math.round semantics)."""
    return np.floor(np.asarray(x) + 0.5)


def type_index(delta, S):
    col = np.where(delta < -0.25, 0, np.where(delta <= 0.75, 1, 2))
    return (2 * col + (np.asarray(S) >= 0.5)).astype(int)


# ----------------------------------------------------------------------------- simulation
def _likert7(z):
    return np.clip(jround(1 + 6 * sigmoid(z)), 1, 7)


def _sixths(x):
    return np.round(np.clip(x, 1, 5) * 6) / 6


def _loglik_grid(level, correct):
    """log p(response | theta) on GRID for arrays level (n,), correct (n,) -> (n, len(GRID))."""
    p = (1 - LAPSE) * sigmoid((GRID[None, :] - level[:, None]) / BETA)
    return np.where(correct[:, None] > 0, np.log(p), np.log1p(-p))


def sample_latents(n, rng):
    z_g = rng.standard_normal(n)
    z_d = np.sqrt(0.6) * z_g[:, None] + np.sqrt(0.4) * rng.standard_normal((n, 3))
    Phi = 0.5 * (1 + np.vectorize(math.erf)(z_d / math.sqrt(2)))
    K = 2 + 7 * Phi
    delta_trait = rng.uniform(-1.5, 2.0, n)
    S = rng.uniform(0, 1, n)
    q = 0.55 + 0.42 * rng.beta(2.5, 1.5, n)
    rho = rng.uniform(0.3, 0.9, n)
    a = np.clip(delta_trait + np.log(1 - rho * S) + rng.normal(0, 0.6, n), -3, 3)
    shots = rng.standard_normal(n)
    engagement = 0.4 * shots + np.sqrt(0.84) * rng.standard_normal(n) - 2.0 * (rng.random(n) < 0.05)
    G = 8 * np.exp(rng.normal(0, 0.25, n))
    d_block = rng.uniform(0.15, 0.35, n)
    return dict(
        K=K, delta_trait=delta_trait, S=S, q=q, rho=rho, a=a,
        domain_offset=rng.normal(0, 0.25, (n, 3)),
        alpha0=rng.uniform(0.02, 0.20, n), lam_vis=rng.uniform(0.5, 1.0, n),
        eta=rng.uniform(0, 0.06, n), G=G, d_item=1 - (1 - d_block) ** 0.25,
        theta_quit=rng.normal(2.5, 0.7, n), shots=shots, engagement=engagement,
        style=rng.normal(0, 0.35, n), absorb_trait=rng.normal(0, 0.5, n),
        spike_pess=1.5 * S + rng.normal(0, 0.3, n),
    )


def simulate_agents(n, seed=0):
    """Simulate n agents doing the full app task. Returns (latents, targets, observed-session arrays).

    Observed arrays (all integers / ratings the app would record):
      cal_level, cal_correct, cal_rapid : (n, 3, 12)
      blk_* : (n, 12, ...) for blocks 1..12 (9 main + up to 3 bonus); blk_played (n, 12) bool
      ssi_stakes, ssi_shots, ssi_calibration, rses : (n,)
    """
    rng = np.random.default_rng(seed)
    L = sample_latents(n, rng)
    K = L["K"].copy()
    S, q = L["S"], L["q"]
    idx = np.arange(n)

    # ---------------- calibration: Bayesian adaptive staircase per domain --------------------------
    logprior = -0.5 * ((GRID - PRIOR_MU) / PRIOR_SD) ** 2
    cal_level = np.zeros((n, 3, N_CAL), int)
    cal_correct = np.zeros((n, 3, N_CAL), int)
    cal_rapid = np.zeros((n, 3, N_CAL), int)
    K_hat = np.zeros((n, 3))
    logpost_all = np.zeros((n, 3, len(GRID)))
    r_cal = sigmoid(-4.3 - 0.8 * L["engagement"])
    for d in range(3):
        lp = np.tile(logprior, (n, 1))
        for t in range(N_CAL):
            w = np.exp(lp - lp.max(1, keepdims=True))
            m = (w * GRID).sum(1) / w.sum(1)
            lev = np.clip(jround(m - 1.0), 1, 10)
            rapid = rng.random(n) < r_cal
            p = (1 - LAPSE) * sigmoid((K[:, d] - lev) / BETA)
            corr = np.where(rapid, False, rng.random(n) < p)
            lp = lp + np.where(rapid[:, None], 0.0, _loglik_grid(lev, corr.astype(int)))
            cal_level[:, d, t], cal_correct[:, d, t], cal_rapid[:, d, t] = lev, corr, rapid
        w = np.exp(lp - lp.max(1, keepdims=True))
        K_hat[:, d] = (w * GRID).sum(1) / w.sum(1)
        logpost_all[:, d] = lp

    # ---------------- main phase ------------------------------------------------------------------
    NB = N_MAIN + MAX_BONUS
    B = K_hat + BETA * (L["delta_trait"][:, None] + L["domain_offset"])
    u = np.zeros(n)
    lq = logit(q)
    blk = {k: np.full((n, NB), np.nan) for k in (
        "domain", "chosen", "presented", "predicted", "predictedRevised", "confidence", "correct",
        "threat", "stateStakes", "absorption", "challengeSkill")}
    item_correct = np.zeros((n, NB, ITEMS), int)
    item_rapid = np.zeros((n, NB, ITEMS), int)
    played = np.zeros((n, NB), bool)
    stretch_lat = np.zeros((n, N_MAIN))
    bonus_decisions = np.full((n, MAX_BONUS), -1)   # 1 = play, 0 = stop, -1 = not offered
    active = np.ones(n, bool)
    lps = logit(0.85)

    for b in range(NB):
        d = b % 3
        if b >= N_MAIN:
            j = b - N_MAIN
            p_stop = sigmoid(1.8 + 0.8 * (u - L["theta_quit"]) - 0.9 * L["shots"] + 0.6 * j)
            stop = active & (rng.random(n) < p_stop)
            bonus_decisions[:, j] = np.where(active, (~stop).astype(int), -1)
            active = active & ~stop
        played[:, b] = active
        if b < N_MAIN:
            stretch_lat[:, b] = (B[:, d] - K[:, d]) / BETA
        Bb = B[:, d] + rng.normal(0, 0.3, n)
        c = np.clip(jround(Bb - BETA * lq + rng.normal(0, 0.35, n)), 1, 10)
        pb = sigmoid((Bb - c) / BETA)
        pred = np.clip(jround(4 * pb + rng.normal(0, 0.35, n)), 0, 4)
        conf = np.clip(jround(100 * (0.35 + 0.5 * np.abs(2 * pb - 1)) + 8 * L["delta_trait"]
                              + rng.normal(0, 10, n)), 0, 100)
        if b == SPIKE_BLOCK - 1:
            Lp = np.minimum(10, c + 3)
            pb_rev = sigmoid((Bb - Lp) / BETA - L["spike_pess"])
            pred_rev = np.clip(jround(4 * pb_rev + rng.normal(0, 0.35, n)), 0, 4)
            u = u + 0.6 * S * L["G"] / 8
            expected = pb_rev
        else:
            Lp, pred_rev, expected = c, np.full(n, np.nan), pb
        k = np.zeros(n)
        psum = np.zeros(n)
        dK = np.zeros(n)
        for i in range(ITEMS):
            rapid = rng.random(n) < sigmoid(-4.3 - 0.8 * L["engagement"] + 0.7 * u)
            p = (1 - LAPSE) * sigmoid((K[:, d] - BETA * u - Lp) / BETA)
            o = np.where(rapid, False, rng.random(n) < p).astype(float)
            psum += p
            g = np.exp(-((logit(np.clip(p, 1e-6, 1 - 1e-6)) - lps) ** 2) / 2.0)
            inc = np.where(rapid | ~active, 0.0, L["eta"] * g / (1 + u))
            K[:, d] += inc
            dK += inc
            u_new = np.maximum(0.0, (1 - L["d_item"]) * u + L["d_item"] * L["G"] * S * (expected - o))
            u = np.where(active, u_new, u)
            k += o
            item_correct[:, b, i] = o * active
            item_rapid[:, b, i] = rapid * active
        pbar = np.clip(psum / ITEMS, 0.01, 0.99)
        flow = np.exp(-((logit(pbar) - lps) ** 2) / 2)
        thr = _likert7(-1.5 + 1.1 * u + 1.0 * (S - 0.5) + L["style"] + rng.normal(0, 0.6, n))
        sst = _likert7(-1.4 + 2.8 * S + 1.6 * np.maximum(0, expected - k / 4) + L["style"] + rng.normal(0, 0.6, n))
        absb = _likert7(-0.4 + 2.0 * flow - 0.5 * u + L["absorb_trait"] + L["style"] + rng.normal(0, 0.6, n))
        cs = np.clip(jround(4 + 0.9 * (lps - logit(pbar)) + rng.normal(0, 0.6, n)), 1, 7)
        # belief updating (asymmetric, defensive discounting), only for blocks actually played
        ap = L["alpha0"] * np.exp(L["a"] / 2)
        am = L["alpha0"] * np.exp(-L["a"] / 2) * (1 - L["rho"] * S)
        dB = L["lam_vis"] * dK + BETA * (ap * k * (1 - expected) - am * (ITEMS - k) * expected)
        B[:, d] = np.where(active, B[:, d] + dB, B[:, d])
        for key, val in (("domain", np.full(n, d)), ("chosen", c), ("presented", Lp), ("predicted", pred),
                         ("predictedRevised", pred_rev), ("confidence", conf), ("correct", k),
                         ("threat", thr), ("stateStakes", sst), ("absorption", absb), ("challengeSkill", cs)):
            blk[key][:, b] = np.where(active, val, np.nan)

    # ---------------- questionnaires -------------------------------------------------------------
    st = L["style"]
    ssi_stakes = _sixths(1 + 4 * S + 0.2 * st + rng.normal(0, 0.55, n))
    ssi_shots = _sixths(3 + 0.7 * L["shots"] + 0.2 * st + rng.normal(0, 0.5, n))
    ssi_cal = _sixths(3.3 - 0.25 * np.abs(L["delta_trait"]) + 0.3 * st + rng.normal(0, 0.6, n))
    rses = np.clip(jround(29 + 2.2 * L["delta_trait"] - 7 * (S - 0.5) + 2 * st + rng.normal(0, 3.5, n)), 10, 40)

    mask = np.ones(N_MAIN, bool)
    mask[SPIKE_BLOCK - 1] = False
    delta_real = stretch_lat[:, mask].mean(1)
    targets = dict(delta=delta_real, S=S, q=q, a=L["a"], type=type_index(delta_real, S))
    observed = dict(cal_level=cal_level, cal_correct=cal_correct, cal_rapid=cal_rapid, K_hat=K_hat,
                    item_correct=item_correct, item_rapid=item_rapid, played=played,
                    bonus_decisions=bonus_decisions, ssi_stakes=ssi_stakes, ssi_shots=ssi_shots,
                    ssi_calibration=ssi_cal, rses=rses, **{"blk_" + k: v for k, v in blk.items()})
    return L, targets, observed


def observed_session(observed, i):
    """Convert agent i of simulate_agents() output into the plain JSON-able `obs` dict."""
    def num(x):
        return None if (x is None or (isinstance(x, float) and math.isnan(x))) else (
            int(x) if float(x).is_integer() else float(x))
    cal = {}
    for d, dn in enumerate(DOMAINS):
        cal[dn] = [dict(level=int(observed["cal_level"][i, d, t]), correct=int(observed["cal_correct"][i, d, t]),
                        rapid=int(observed["cal_rapid"][i, d, t])) for t in range(N_CAL)]
    blocks = []
    for b in range(N_MAIN + MAX_BONUS):
        if not observed["played"][i, b]:
            continue
        blocks.append(dict(
            block=b + 1, domain=DOMAINS[b % 3], bonus=b >= N_MAIN,
            chosen=num(float(observed["blk_chosen"][i, b])), presented=num(float(observed["blk_presented"][i, b])),
            predicted=num(float(observed["blk_predicted"][i, b])),
            predictedRevised=num(float(observed["blk_predictedRevised"][i, b])),
            confidence=num(float(observed["blk_confidence"][i, b])),
            items=[dict(correct=int(observed["item_correct"][i, b, t]), rapid=int(observed["item_rapid"][i, b, t]))
                   for t in range(ITEMS)],
            correct=num(float(observed["blk_correct"][i, b])),
            threat=num(float(observed["blk_threat"][i, b])), stateStakes=num(float(observed["blk_stateStakes"][i, b])),
            absorption=num(float(observed["blk_absorption"][i, b])),
            challengeSkill=num(float(observed["blk_challengeSkill"][i, b]))))
    return dict(
        calibration=cal, blocks=blocks,
        ssi=dict(stakes=float(observed["ssi_stakes"][i]), shots=float(observed["ssi_shots"][i]),
                 calibration=float(observed["ssi_calibration"][i])),
        rses=int(observed["rses"][i]))


# ----------------------------------------------------------------------------- features (port me)
def _finite(x):
    return x is not None and isinstance(x, (int, float)) and math.isfinite(x)


def _mean(xs):
    xs = [x for x in xs if _finite(x)]
    return sum(xs) / len(xs) if xs else None


def _clamp(x, lo, hi):
    return lo if x < lo else hi if x > hi else x


def _sig(x):
    return 1.0 / (1.0 + math.exp(-x))


def _logit(p):
    return math.log(p / (1.0 - p))


def posterior_mean(trials):
    """Posterior mean of theta on the spec grid given trials [{level, correct, rapid}]; trials that are
    rapid AND incorrect (rapid guesses, spec 2.3) are ignored; a fast correct answer counts normally.
    Prior N(5, 2.5^2) on theta in [0, 11] step 0.05; p(correct) = 0.96*sigmoid((theta - L)/0.9)."""
    grid = [round(0.05 * i, 2) for i in range(221)]
    lp = [-0.5 * ((t - PRIOR_MU) / PRIOR_SD) ** 2 for t in grid]
    for tr in trials:
        if not _finite(tr.get("level")) or not _finite(tr.get("correct")):
            continue
        if tr.get("rapid") and not tr["correct"]:   # rapid guess = fast AND incorrect (spec 2.3)
            continue
        L, c = tr["level"], tr["correct"]
        for i, t in enumerate(grid):
            p = (1 - LAPSE) * _sig((t - L) / BETA)
            lp[i] += math.log(p) if c else math.log(1 - p)
    mx = max(lp)
    w = [math.exp(v - mx) for v in lp]
    return sum(wi * t for wi, t in zip(w, grid)) / sum(w)


def features_from_observed(obs):
    """The 22 features of spec 3.1 from one observed session. Pure Python, no numpy.

    obs = {
      calibration: {N: [{level, correct, rapid}] x 12 adaptive trials (practice excluded), M: [...], P: [...]},
      blocks: [{block (1-based), domain 'N'|'M'|'P', chosen, presented, predicted, predictedRevised (block 5),
                items: [{correct, rapid}] x 4, correct (k, used if items missing), threat, stateStakes,
                absorption}],   # bonus blocks have block 10..12
      ssi: {stakes, shots, calibration},   # subscale means 1-5
      rses: total 10-40 }
    Any missing / null value is skipped; a feature that cannot be computed takes its spec default.
    """
    F = dict(FEATURE_DEFAULTS)
    cal = obs.get("calibration") or {}
    K = {d: posterior_mean(cal.get(d) or []) for d in DOMAINS}

    def P_d(d, L):
        return (1 - LAPSE) * _sig((K[d] - L) / BETA)

    rows = {}
    for bl in obs.get("blocks") or []:
        b = bl.get("block")
        d = bl.get("domain")
        if not _finite(b) or d not in K:
            continue
        c, n = bl.get("chosen"), bl.get("predicted")
        items = bl.get("items")
        if items:
            k = sum(1 for it in items if it.get("correct"))
        else:
            k = bl.get("correct")
        r = dict(b=int(b), d=d, k=k if _finite(k) else None, delta=None, g=None, ph=None, pe=None, B=None,
                 threat=bl.get("threat"), ss=bl.get("stateStakes"), absorption=bl.get("absorption"))
        if _finite(c):
            r["g"] = (c - K[d]) / BETA
        if _finite(n):
            ph = _clamp((n + 0.5) / 5, 0.05, 0.95)
            r["ph"] = ph
            if _finite(c):
                r["delta"] = _logit(ph) - _logit(_clamp(P_d(d, c), 0.02, 0.98))
                r["B"] = c + BETA * _logit(ph)
            ph2 = ph
            if int(b) == SPIKE_BLOCK and _finite(bl.get("predictedRevised")):
                ph2 = _clamp((bl["predictedRevised"] + 0.5) / 5, 0.05, 0.95)
            if _finite(k):
                r["pe"] = k / 4 - ph2
        rows[int(b)] = r

    main = [rows[b] for b in range(1, N_MAIN + 1) if b in rows]
    nonspike = [r for r in main if r["b"] != SPIKE_BLOCK]

    def put(key, val):
        if _finite(val):
            F[key] = float(val)

    deltas = [r["delta"] for r in nonspike if _finite(r["delta"])]
    put("f_stretch_mean", _mean(deltas))
    if len(deltas) >= 2:
        m = sum(deltas) / len(deltas)
        put("f_stretch_sd", math.sqrt(sum((x - m) ** 2 for x in deltas) / (len(deltas) - 1)))
    put("f_choice_gap", _mean([r["g"] for r in nonspike]))
    put("f_q", _mean([r["ph"] for r in nonspike]))
    put("f_pe_bias", _mean([r["pe"] for r in main]))
    put("f_pe_abs", _mean([abs(r["pe"]) for r in main if _finite(r["pe"])]))
    put("f_threat_mean", _mean([r["threat"] for r in main]))
    put("f_state_stakes", _mean([r["ss"] for r in main]))
    put("f_absorption", _mean([r["absorption"] for r in main]))

    # threat reactivity: OLS slope of threat on -PE (blocks 1-9)
    xy = [(-r["pe"], r["threat"]) for r in main if _finite(r["pe"]) and _finite(r["threat"])]
    if len(xy) >= 3:
        mx = sum(x for x, _ in xy) / len(xy)
        my = sum(y for _, y in xy) / len(xy)
        sxx = sum((x - mx) ** 2 for x, _ in xy)
        if sxx > 1e-12:
            put("f_threat_react", sum((x - mx) * (y - my) for x, y in xy) / sxx)

    # retreat / advance: change in choice gap after failure (k/4 <= .5) / success (k/4 >= .75) blocks
    ret, adv = [], []
    for b in range(1, N_MAIN):
        if b + 1 == SPIKE_BLOCK or b not in rows or b + 1 not in rows:
            continue
        r0, r1 = rows[b], rows[b + 1]
        if not (_finite(r0["k"]) and _finite(r0["g"]) and _finite(r1["g"])):
            continue
        if r0["k"] / 4 <= 0.5:          # failure block (outcome-defined, spec 3.1)
            ret.append(r1["g"] - r0["g"])
        elif r0["k"] / 4 >= 0.75:       # success block
            adv.append(r1["g"] - r0["g"])
    put("f_retreat", _mean(ret))
    put("f_advance", _mean(adv))

    # spike
    sp = next((bl for bl in obs.get("blocks") or [] if bl.get("block") == SPIKE_BLOCK), None)
    if sp and _finite(sp.get("predicted")) and _finite(sp.get("predictedRevised")):
        put("f_spike_revision", (sp["predictedRevised"] - sp["predicted"]) / 4)
    if SPIKE_BLOCK in rows and _finite(rows[SPIKE_BLOCK]["threat"]):
        pre = _mean([rows[b]["threat"] for b in range(1, SPIKE_BLOCK) if b in rows])
        if pre is not None:
            put("f_spike_threat", rows[SPIKE_BLOCK]["threat"] - pre)

    # bonus blocks and rapid rate (whole main phase incl. bonus)
    put("f_bonus", sum(1 for b in rows if b > N_MAIN))
    n_items = n_rapid = 0
    for bl in obs.get("blocks") or []:
        for it in bl.get("items") or []:
            n_items += 1
            n_rapid += 1 if (it.get("rapid") and not it.get("correct")) else 0
    if n_items:
        put("f_rapid_rate", n_rapid / n_items)

    # asymmetric belief updating: b' = b + 3 (next block, same domain), both within 1-9
    pos, neg = [], []
    for b in range(1, N_MAIN - 2):
        if b not in rows or b + 3 not in rows:
            continue
        r0, r1 = rows[b], rows[b + 3]
        if not (_finite(r0["pe"]) and _finite(r0["B"]) and _finite(r1["B"])):
            continue
        if r0["pe"] > 0.1:
            pos.append((r1["B"] - r0["B"], r0["pe"]))
        elif r0["pe"] < -0.1:
            neg.append((r1["B"] - r0["B"], r0["pe"]))
    if pos and neg:
        rp = (sum(x for x, _ in pos) / len(pos)) / (sum(p for _, p in pos) / len(pos))
        rn = (sum(x for x, _ in neg) / len(neg)) / (sum(p for _, p in neg) / len(neg))
        put("f_asym", _clamp(rp - rn, -5.0, 5.0))

    # questionnaires
    ssi = obs.get("ssi") or {}
    put("f_ssi_stakes", ssi.get("stakes"))
    put("f_ssi_shots", ssi.get("shots"))
    put("f_ssi_calibration", ssi.get("calibration"))
    put("f_rses", obs.get("rses"))

    # Speed: calibration posterior updated with non-rapid main-phase trials (incl. bonus)
    dks = []
    for d in DOMAINS:
        extra = []
        for bl in obs.get("blocks") or []:
            if bl.get("domain") != d or not _finite(bl.get("presented")):
                continue
            for it in bl.get("items") or []:
                extra.append(dict(level=bl["presented"], correct=1 if it.get("correct") else 0,
                                  rapid=1 if it.get("rapid") else 0))
        dks.append(posterior_mean(list(cal.get(d) or []) + extra) - K[d] if extra else 0.0)
    put("f_speed", sum(dks) / 3)
    return F


# ----------------------------------------------------------------------------- fast vectorised features
def features_vectorised(observed):
    """Vectorised equivalent of features_from_observed for simulate_agents() output (training only).
    Checked against features_from_observed in train_sbi.py (max abs diff ~1e-9)."""
    n = observed["K_hat"].shape[0]
    NB = N_MAIN + MAX_BONUS
    logprior = -0.5 * ((GRID - PRIOR_MU) / PRIOR_SD) ** 2
    K = np.zeros((n, 3))
    lp_cal = np.zeros((n, 3, len(GRID)))
    for d in range(3):
        lp = np.tile(logprior, (n, 1))
        for t in range(N_CAL):
            ll = _loglik_grid(observed["cal_level"][:, d, t].astype(float), observed["cal_correct"][:, d, t])
            rg = (observed["cal_rapid"][:, d, t] > 0) & (observed["cal_correct"][:, d, t] == 0)
            lp = lp + np.where(rg[:, None], 0.0, ll)
        lp_cal[:, d] = lp
        w = np.exp(lp - lp.max(1, keepdims=True))
        K[:, d] = (w * GRID).sum(1) / w.sum(1)
    played = observed["played"]
    dom = np.arange(NB) % 3
    Kb = K[:, dom]                                                    # (n, NB)
    c = observed["blk_chosen"]
    pred = observed["blk_predicted"]
    k = observed["item_correct"].sum(2).astype(float)
    k = np.where(played, k, np.nan)
    ph = np.clip((pred + 0.5) / 5, 0.05, 0.95)
    Pc = np.clip((1 - LAPSE) * sigmoid((Kb - c) / BETA), 0.02, 0.98)
    delta = logit(ph) - logit(Pc)
    g = (c - Kb) / BETA
    ph2 = ph.copy()
    rev = observed["blk_predictedRevised"][:, SPIKE_BLOCK - 1]
    ph2[:, SPIKE_BLOCK - 1] = np.where(np.isfinite(rev), np.clip((rev + 0.5) / 5, 0.05, 0.95), ph[:, SPIKE_BLOCK - 1])
    pe = k / 4 - ph2
    Bv = c + BETA * logit(ph)
    main = slice(0, N_MAIN)
    ns = [b for b in range(N_MAIN) if b != SPIKE_BLOCK - 1]
    F = {}
    D = FEATURE_DEFAULTS

    def nm(x, key):
        with np.errstate(all="ignore"):
            m = np.nanmean(x, 1)
        return np.where(np.isfinite(m), m, D[key])

    F["f_stretch_mean"] = nm(delta[:, ns], "f_stretch_mean")
    cnt = np.isfinite(delta[:, ns]).sum(1)
    with np.errstate(all="ignore"):
        sd = np.nanstd(delta[:, ns], 1, ddof=1)
    F["f_stretch_sd"] = np.where(cnt >= 2, sd, 0.0)
    F["f_choice_gap"] = nm(g[:, ns], "f_choice_gap")
    F["f_q"] = nm(ph[:, ns], "f_q")
    F["f_pe_bias"] = nm(pe[:, main], "f_pe_bias")
    F["f_pe_abs"] = nm(np.abs(pe[:, main]), "f_pe_abs")
    thr = observed["blk_threat"]
    F["f_threat_mean"] = nm(thr[:, main], "f_threat_mean")
    F["f_state_stakes"] = nm(observed["blk_stateStakes"][:, main], "f_state_stakes")
    F["f_absorption"] = nm(observed["blk_absorption"][:, main], "f_absorption")
    x = -pe[:, main]
    y = thr[:, main]
    ok = np.isfinite(x) & np.isfinite(y)
    nok = ok.sum(1)
    with np.errstate(all="ignore"):
        mx = np.where(ok, x, 0).sum(1) / nok
        my = np.where(ok, y, 0).sum(1) / nok
        sxx = np.where(ok, (x - mx[:, None]) ** 2, 0).sum(1)
        sxy = np.where(ok, (x - mx[:, None]) * (y - my[:, None]), 0).sum(1)
        F["f_threat_react"] = np.where((nok >= 3) & (sxx > 1e-12), sxy / sxx, 0.0)
    ret_s = np.zeros(n); ret_n = np.zeros(n); adv_s = np.zeros(n); adv_n = np.zeros(n)
    for b in range(N_MAIN - 1):           # 0-based b -> b+1
        if b + 1 == SPIKE_BLOCK - 1:
            continue
        dg = g[:, b + 1] - g[:, b]
        okb = np.isfinite(k[:, b]) & np.isfinite(dg)
        r_ = okb & (k[:, b] / 4 <= 0.5)
        a_ = okb & (k[:, b] / 4 >= 0.75)
        ret_s += np.where(r_, dg, 0); ret_n += r_
        adv_s += np.where(a_, dg, 0); adv_n += a_
    with np.errstate(all="ignore"):
        F["f_retreat"] = np.where(ret_n > 0, ret_s / ret_n, 0.0)
        F["f_advance"] = np.where(adv_n > 0, adv_s / adv_n, 0.0)
    s5 = SPIKE_BLOCK - 1
    F["f_spike_revision"] = np.where(np.isfinite(rev) & np.isfinite(pred[:, s5]), (rev - pred[:, s5]) / 4, 0.0)
    with np.errstate(all="ignore"):
        pre = np.nanmean(thr[:, :s5], 1)
    st = thr[:, s5] - pre
    F["f_spike_threat"] = np.where(np.isfinite(st), st, 0.0)
    F["f_bonus"] = played[:, N_MAIN:].sum(1).astype(float)
    n_items = played.sum(1) * ITEMS
    rap = (observed["item_rapid"] > 0) & (observed["item_correct"] == 0)
    F["f_rapid_rate"] = np.where(n_items > 0, rap.sum((1, 2)) / np.maximum(n_items, 1), 0.0)
    ps = np.zeros(n); pp = np.zeros(n); pn = np.zeros(n)
    ns_ = np.zeros(n); npe = np.zeros(n); nn = np.zeros(n)
    for b in range(N_MAIN - 3):
        dB = Bv[:, b + 3] - Bv[:, b]
        okb = np.isfinite(pe[:, b]) & np.isfinite(dB)
        po = okb & (pe[:, b] > 0.1)
        ne = okb & (pe[:, b] < -0.1)
        ps += np.where(po, dB, 0); pp += np.where(po, pe[:, b], 0); pn += po
        ns_ += np.where(ne, dB, 0); npe += np.where(ne, pe[:, b], 0); nn += ne
    with np.errstate(all="ignore"):
        rp = (ps / pn) / (pp / pn)
        rn = (ns_ / nn) / (npe / nn)
        F["f_asym"] = np.where((pn > 0) & (nn > 0), np.clip(rp - rn, -5, 5), 0.0)
    F["f_ssi_stakes"] = observed["ssi_stakes"].astype(float)
    F["f_ssi_shots"] = observed["ssi_shots"].astype(float)
    F["f_ssi_calibration"] = observed["ssi_calibration"].astype(float)
    F["f_rses"] = observed["rses"].astype(float)
    dks = np.zeros((n, 3))
    pres = observed["blk_presented"]
    for d in range(3):
        lp = lp_cal[:, d].copy()
        has = np.zeros(n, bool)
        for b in range(d, NB, 3):
            for t in range(ITEMS):
                use = played[:, b] & ~((observed["item_rapid"][:, b, t] > 0) & (observed["item_correct"][:, b, t] == 0))
                lev = np.where(played[:, b], pres[:, b], 5.0)
                ll = _loglik_grid(lev, observed["item_correct"][:, b, t])
                lp = lp + np.where(use[:, None], ll, 0.0)
            has |= played[:, b]
        w = np.exp(lp - lp.max(1, keepdims=True))
        Kp = (w * GRID).sum(1) / w.sum(1)
        dks[:, d] = np.where(has, Kp - K[:, d], 0.0)
    F["f_speed"] = dks.mean(1)
    return np.stack([F[key] for key in FEATURE_KEYS], 1), K
