"""
Stretch-Stakes Theory (SST): computational model.

Agents make repeated attempts at self-chosen challenges. Four levers:
  Stretch (Delta) : confidence minus competence, in units of outcome noise s
  Stakes  (S)     : contingency of self-worth on outcomes, 0..1
  Shots           : number of attempts taken before quitting / horizon end
  Speed           : rate of competence growth per attempt (plasticity)

State per agent:
  K  : true competence (latent)
  B  : believed competence (confidence); Delta = (B - K) / s
  u  : ego threat, in units of s (reduces effective skill by u*s)
  active : still "in the game"

Core equations (per attempt t):
  challenge choice   c_t = B_t - s * logit(q)          (pick tasks believed to succeed with prob q)
  success prob       p_t = sigmoid((K_t - s*u_t - c_t) / s) = sigmoid(logit(q) - Delta_t - u_t)
  outcome            o_t ~ Bernoulli(p_t)
  payoff             V_t = o_t * exp(kappa * c_t)
  plasticity         K_{t+1} = K_t + eta * g(p_t) / (1 + u_t)
                     g(p) = exp(-(logit p - logit p*)^2 / (2 w^2))
  ego threat         u_{t+1} = max(0, (1 - d) u_t + d * G * S * (q - o_t))
  quitting           P(quit) = h_max * sigmoid((u_t - theta) / 0.25)
  belief (free mode) B_{t+1} = B_t + lam * dK_t + s * (alpha_plus * (1 - q) if o_t else -alpha_minus * q)
                     alpha_minus = alpha0 * exp(-a/2) * (1 - rho * S), alpha_plus = alpha0 * exp(a/2)
  belief (clamped)   B_t = K_t + s * Delta (Delta held fixed: a stable trait stretch)

All randomness uses numpy Generators with fixed seeds for reproducibility.
"""
from __future__ import annotations
import numpy as np
from dataclasses import dataclass, field, replace


def sigmoid(x):
    return 1.0 / (1.0 + np.exp(-x))


def logit(p):
    return np.log(p / (1.0 - p))


@dataclass
class Params:
    q: float = 0.90          # believed success probability people aim for when choosing a challenge
    p_star: float = 0.85     # learning-optimal success rate (Wilson et al., 2019)
    w: float = 1.0           # width of learning-efficiency curve (logit units)
    eta: float = 0.04        # maximal competence gain per attempt
    d: float = 0.05          # threat update rate (1/d ~ memory of recent outcomes)
    G: float = 8.0           # threat gain at S = 1 (ego amplification of prediction errors)
    theta: float = 2.5       # threat level at which quitting becomes likely
    h_max: float = 0.10      # maximal quit hazard per attempt
    alpha0: float = 0.30     # belief learning rate from outcome prediction errors (free mode)
    rho: float = 0.6         # defensive discounting of bad news per unit Stakes (free mode)
    lam: float = 0.8         # growth visibility: share of real competence gains noticed directly (free mode)


@dataclass
class Env:
    name: str
    s: float          # outcome noise / luck share (logistic scale)
    kappa: float      # payoff convexity
    n_steps: int      # horizon (available attempts)
    threshold: float | None = None    # target difficulty for threshold environments
    windows: tuple = ()               # attempt indices at which the threshold opportunity opens
    pi_apply: float = 0.30            # minimum believed probability needed to apply


ENVS = {
    "steady": Env("Steady accumulation", s=0.6, kappa=0.05, n_steps=200),
    "threshold": Env("Threshold selection", s=0.8, kappa=0.0, n_steps=90,
                     threshold=3.0, windows=(29, 59, 89)),
    "convex": Env("Convex / heavy-tailed", s=1.5, kappa=0.8, n_steps=150),
}


def simulate(delta, S, env: Env, P: Params = Params(), n_agents=400, seed=0,
             mode="clamped", a=None, interventions=None, record=False, delta_path=None,
             allow_quit=True):
    """Simulate n_agents agents. delta, S, a may be scalars or arrays of length n_agents.

    mode='clamped': Stretch held at delta (trait stretch); 'free': beliefs update from outcomes.
    delta_path: optional array (n_steps,) overriding delta per step (for sweeps / drift).
    interventions: dict of callables or flags applied every 10 steps (free mode).
    Returns dict of summary arrays (and trajectories if record=True).
    """
    rng = np.random.default_rng(seed)
    n = n_agents
    s = env.s
    S = np.broadcast_to(np.asarray(S, float), (n,)).copy()
    delta = np.broadcast_to(np.asarray(delta, float), (n,)).copy()
    K = np.zeros(n)
    u = np.zeros(n)
    B = K + s * delta
    active = np.ones(n, bool)
    achieved = np.zeros(n, bool)
    A = np.zeros(n)            # cumulative achievement (payoff)
    shots = np.zeros(n)
    flow = np.zeros(n)
    lq = logit(P.q)
    lps = logit(P.p_star)
    iv = interventions or {}
    if a is not None:
        a = np.broadcast_to(np.asarray(a, float), (n,)).copy()
    else:
        a = np.zeros(n)

    if record:
        T = env.n_steps
        rec = {k: np.full((T, n), np.nan) for k in ("K", "B", "u", "c", "p", "o", "D")}

    for t in range(env.n_steps):
        if mode == "clamped":
            d_t = delta if delta_path is None else np.full(n, delta_path[t])
            B = K + s * d_t
        # interventions in free mode, every 10 steps
        if mode == "free" and t % 10 == 0 and t > 0:
            if iv.get("hype"):            # verbal persuasion / outcome fantasy: belief up, competence unchanged
                B = B + s * iv["hype"]
            if iv.get("process"):         # process imagery / mental practice: small real competence gain + matching belief gain
                K = K + iv["process"]
                B = B + iv["process"]
        Dlt = (B - K) / s
        c = B - s * lq
        p = sigmoid((K - s * u - c) / s)
        o = (rng.random(n) < p) & active

        # threshold environments: practice continuously, apply at windows
        if env.threshold is not None:
            if t in env.windows:
                pb = sigmoid((B - env.threshold) / s)
                apply = active & ~achieved & (pb >= env.pi_apply)
                pa = sigmoid((K - s * u - env.threshold) / s)
                win = apply & (rng.random(n) < pa)
                achieved |= win
                shots += apply
                lose = apply & ~win
                # rejection is a high-stakes event: threat jump scaled by believed chance
                u = np.where(lose, u + 3 * P.d * P.G * S * pb, u)
        else:
            A += np.where(o, np.exp(env.kappa * c), 0.0)
            shots += active

        # flow: balanced actual challenge and low self-threat
        flow += active & (p > 0.55) & (p < 0.93) & (u < 0.5)

        # plasticity (Speed)
        g = np.exp(-((logit(np.clip(p, 1e-6, 1 - 1e-6)) - lps) ** 2) / (2 * P.w ** 2))
        dK = active * P.eta * g / (1.0 + u)
        K = K + dK
        if mode == "free":
            B = B + P.lam * dK

        # ego threat (Stakes)
        u = np.where(active, np.maximum(0.0, (1 - P.d) * u + P.d * P.G * S * (P.q - o)), u * (1 - P.d))

        # belief updating (free mode)
        if mode == "free":
            ap = P.alpha0 * np.exp(a / 2)
            am = P.alpha0 * np.exp(-a / 2) * (1 - P.rho * S)
            B = np.where(active, B + s * np.where(o, ap * (1 - P.q), -am * P.q), B)

        if record:
            rec["K"][t], rec["B"][t], rec["u"][t] = K, B, u
            rec["c"][t], rec["p"][t], rec["o"][t], rec["D"][t] = c, p, o, Dlt
            rec["K"][t][~active] = np.nan

        # quitting (Shots)
        if allow_quit:
            hz = P.h_max * sigmoid((u - P.theta) / 0.25)
            quit_now = active & (rng.random(n) < hz)
            active = active & ~quit_now
        if env.threshold is not None:
            active = active & ~achieved

    out = dict(A=A, K=K, quit=~active & ~achieved, shots=shots, flow=flow / env.n_steps,
               achieved=achieved, final_delta=(B - K) / s)
    if record:
        out["rec"] = rec
    return out


def success_metric(out, env: Env):
    """Scalar success per agent: achievement for open environments, goal attainment for threshold."""
    if env.threshold is not None:
        return out["achieved"].astype(float)
    return out["A"]


def fixed_points(delta, S, P: Params = Params(), umax=12.0, n=4001):
    """Mean-field fixed points of threat u for clamped Stretch: u = G*S*(q - sigmoid(logit q - delta - u)), u >= 0."""
    uu = np.linspace(0, umax, n)
    h = P.G * S * (P.q - sigmoid(logit(P.q) - delta - uu)) - uu
    roots = []
    # u=0 boundary fixed point when drift is non-positive there
    if h[0] <= 0:
        roots.append((0.0, True))
    sgn = np.sign(h)
    for i in range(len(uu) - 1):
        if sgn[i] == 0:
            continue
        if sgn[i] != sgn[i + 1]:
            r = uu[i] - h[i] * (uu[i + 1] - uu[i]) / (h[i + 1] - h[i])
            stable = h[i] > 0 > h[i + 1]
            if r > 1e-9:
                roots.append((r, stable))
    return roots
