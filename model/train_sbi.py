"""
Amortised simulation-based inference (Cranmer, Brehmer & Louppe, 2020) for the SSA app.

  python3 model/train_sbi.py            # simulate (cached), train, validate, export (~5-10 min CPU)
  python3 model/train_sbi.py --resim    # force re-simulation
  python3 model/train_sbi.py --figure-only   # redraw sbi_validation.png from exported weights

Outputs
  app/data/sbi_weights.json             network weights + standardisation + metadata (read by app/js/sbi.js)
  model/fixtures/feature_cases.json     3 observed sessions -> expected 22 features (+ expected infer())
  model/fixtures/sbi_test_rows.json     500 held-out simulated feature rows + Python predictions
  model/sbi_validation.png              validation figure
  model/sbi_metrics.json                validation numbers
"""
from __future__ import annotations

import copy
import json
import math
import os
import sys
import time

import numpy as np
import torch
import torch.nn as nn

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from app_emulator import (FEATURE_KEYS, FEATURE_DEFAULTS, TYPE_NAMES, PRIORS, MEASUREMENT,  # noqa: E402
                          TARGET_DEFINITIONS, simulate_agents, features_vectorised, features_from_observed,
                          observed_session)

VERSION = "sbi-1.0.0"
N_AGENTS = 200_000
CHUNK = 20_000
TARGETS = ["delta", "S", "q", "a"]
N_MEMBERS = 3
HIDDEN = 64
CACHE = os.path.join(HERE, "cache", "sim.npz")
WEIGHTS_OUT = os.path.join(ROOT, "app", "data", "sbi_weights.json")
NOTE = ("Estimated by a neural network trained on 160k simulated SST agents; "
        "not yet validated on human data.")
CLAMPS = {"delta": [-4.0, 5.0], "S": [0.0, 1.0], "q": [0.5, 1.0], "a": [-3.0, 3.0]}
QLO, QHI = 0.10, 0.90

torch.set_num_threads(4)


# ----------------------------------------------------------------------------- data
def simulate_all(resim=False):
    if os.path.exists(CACHE) and not resim:
        z = np.load(CACHE)
        return z["X"], z["Y"], z["T"]
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    Xs, Ys, Ts = [], [], []
    t0 = time.time()
    for c in range(N_AGENTS // CHUNK):
        L, T, O = simulate_agents(CHUNK, seed=10_000 + c)
        X, _ = features_vectorised(O)
        Xs.append(X)
        Ys.append(np.stack([T[k] for k in TARGETS], 1))
        Ts.append(T["type"])
        print(f"  chunk {c + 1}/{N_AGENTS // CHUNK}  {time.time() - t0:.0f}s", flush=True)
    X, Y, T = np.concatenate(Xs), np.concatenate(Ys), np.concatenate(Ts)
    np.savez_compressed(CACHE, X=X, Y=Y, T=T)
    return X, Y, T


# ----------------------------------------------------------------------------- networks
def mlp(n_out):
    return nn.Sequential(nn.Linear(22, HIDDEN), nn.ReLU(), nn.Linear(HIDDEN, HIDDEN), nn.ReLU(),
                         nn.Linear(HIDDEN, n_out))


def pinball(pred, y, tau):
    e = y - pred
    return torch.mean(torch.maximum(tau * e, (tau - 1) * e))


def reg_loss(out, y):
    m, lo, hi = out[:, 0:4], out[:, 4:8], out[:, 8:12]
    return ((m - y) ** 2).mean() + 2 * (pinball(lo, y, QLO) + pinball(hi, y, QHI))


def train_net(kind, Xtr, ytr, Xva, yva, seed, epochs=40, bs=512, lr=2e-3):
    torch.manual_seed(seed)
    net = mlp(12 if kind == "reg" else 6)
    opt = torch.optim.AdamW(net.parameters(), lr=lr, weight_decay=1e-5)
    steps = epochs * math.ceil(len(Xtr) / bs)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=lr, total_steps=steps)
    lossf = reg_loss if kind == "reg" else nn.CrossEntropyLoss()
    Xtr_t, ytr_t = torch.tensor(Xtr, dtype=torch.float32), torch.tensor(ytr)
    Xva_t, yva_t = torch.tensor(Xva, dtype=torch.float32), torch.tensor(yva)
    if kind == "reg":
        ytr_t, yva_t = ytr_t.float(), yva_t.float()
    else:
        ytr_t, yva_t = ytr_t.long(), yva_t.long()
    g = torch.Generator().manual_seed(seed)
    best, best_state = 1e9, None
    for ep in range(epochs):
        net.train()
        perm = torch.randperm(len(Xtr_t), generator=g)
        for i in range(0, len(perm), bs):
            idx = perm[i:i + bs]
            opt.zero_grad()
            loss = lossf(net(Xtr_t[idx]), ytr_t[idx])
            loss.backward()
            opt.step()
            sched.step()
        net.eval()
        with torch.no_grad():
            vl = float(lossf(net(Xva_t), yva_t))
        if vl < best:
            best, best_state = vl, copy.deepcopy(net.state_dict())
        if ep % 10 == 9 or ep == epochs - 1:
            print(f"    {kind} seed {seed} epoch {ep + 1}: val loss {vl:.4f}", flush=True)
    net.load_state_dict(best_state)
    return net


# ----------------------------------------------------------------------------- export / reference inference
def r5(x):
    """Round to 5 significant digits (as float32-representable decimal)."""
    return float(f"{float(np.float32(x)):.5g}")


def export_layers(net):
    layers = []
    for m in net:
        if isinstance(m, nn.Linear):
            W = m.weight.detach().numpy()
            b = m.bias.detach().numpy()
            layers.append({"W": [[r5(v) for v in row] for row in W], "b": [r5(v) for v in b]})
    return layers


def forward_np(layers, X):
    h = X
    for i, L in enumerate(layers):
        h = h @ np.asarray(L["W"]).T + np.asarray(L["b"])
        if i < len(layers) - 1:
            h = np.maximum(h, 0)
    return h


def clean_features(X):
    """Replace non-finite entries with the spec defaults (column order = FEATURE_KEYS)."""
    X = np.array(X, float)
    for j, k in enumerate(FEATURE_KEYS):
        bad = ~np.isfinite(X[:, j])
        X[bad, j] = FEATURE_DEFAULTS[k]
    return X


def infer_np(W, Xraw):
    """Reference implementation of app/js/sbi.js infer() (vectorised). Returns dict of arrays."""
    X = (clean_features(Xraw) - np.asarray(W["x_mean"])) / np.asarray(W["x_sd"])
    ym, ys = np.asarray(W["y_mean"]), np.asarray(W["y_sd"])
    outs = np.mean([forward_np(m["layers"], X) for m in W["regression"]["members"]], 0)
    res = {}
    for j, t in enumerate(W["targets"]):
        lo_c, hi_c = W["clamps"][t]
        m = np.clip(outs[:, j] * ys[j] + ym[j], lo_c, hi_c)
        lo = np.clip(outs[:, 4 + j] * ys[j] + ym[j], lo_c, hi_c)
        hi = np.clip(outs[:, 8 + j] * ys[j] + ym[j], lo_c, hi_c)
        res[t] = dict(mean=m, lo=np.minimum(lo, m), hi=np.maximum(hi, m))
    logits = np.mean([forward_np(m["layers"], X) for m in W["classifier"]["members"]], 0) / W["classifier"]["temperature"]
    logits -= logits.max(1, keepdims=True)
    p = np.exp(logits)
    res["types"] = p / p.sum(1, keepdims=True)
    return res


# ----------------------------------------------------------------------------- metrics
def r2(y, p):
    return 1 - np.sum((y - p) ** 2) / np.sum((y - y.mean()) ** 2)


def ece(probs, labels, n_bins=15):
    conf = probs.max(1)
    pred = probs.argmax(1)
    acc = pred == labels
    bins = np.linspace(0, 1, n_bins + 1)
    e, rows = 0.0, []
    for lo, hi in zip(bins[:-1], bins[1:]):
        m = (conf > lo) & (conf <= hi)
        if m.sum():
            e += m.mean() * abs(acc[m].mean() - conf[m].mean())
            rows.append((conf[m].mean(), acc[m].mean(), int(m.sum())))
    return e, rows


def fit_temperature(logits, labels):
    best = (1e9, 1.0)
    for T in np.arange(0.5, 3.0, 0.01):
        z = logits / T
        z = z - z.max(1, keepdims=True)
        nll = -np.mean(z[np.arange(len(z)), labels] - np.log(np.exp(z).sum(1)))
        best = min(best, (nll, float(T)))
    return best[1]


# ----------------------------------------------------------------------------- fixtures
def make_fixture_sessions():
    L, T, O = simulate_agents(60, seed=777)
    # 1: typical complete session with at least one bonus block
    i1 = int(np.argmax(O["played"][:, 9:].sum(1) >= 1))
    s1 = observed_session(O, i1)
    s1["_description"] = "Complete simulated session with bonus block(s)."
    # 2: incomplete session: missing ratings, missing revised prediction, no bonus, a missing prediction
    i2 = int(np.argmax(O["played"][:, 9:].sum(1) == 0))
    s2 = observed_session(O, i2)
    s2["blocks"] = [b for b in s2["blocks"] if b["block"] <= 9]
    s2["blocks"][1]["threat"] = None
    s2["blocks"][3]["predicted"] = None
    s2["blocks"][4]["predictedRevised"] = None
    s2["blocks"][6]["absorption"] = None
    del s2["blocks"][7]["items"]                # falls back to block 'correct'
    s2["ssi"]["calibration"] = None
    del s2["rses"]
    s2["_description"] = ("Incomplete session: block 2 threat null, block 4 predicted null, spike revised "
                          "prediction null, block 7 absorption null, block 8 has no item list (uses 'correct'), "
                          "SSI calibration null, RSES missing (-> default), no bonus.")
    # 3: edge cases: ceiling levels, spike at level 10, rapid guesses incl. a fast-correct (not a guess)
    i3 = int(np.argmax(T["delta"]))
    s3 = observed_session(O, i3)
    for b in s3["blocks"]:
        if b["block"] in (2, 5):
            b["chosen"] = 10
            b["presented"] = 10
        if b["block"] == 5:
            b["predicted"], b["predictedRevised"] = 3, 1
    s3["blocks"][2]["items"] = [dict(correct=0, rapid=1), dict(correct=0, rapid=1),
                                dict(correct=1, rapid=1), dict(correct=0, rapid=0)]
    s3["blocks"][2]["correct"] = 1
    s3["calibration"]["N"][3]["rapid"] = 1
    s3["calibration"]["N"][3]["correct"] = 0
    s3["_description"] = ("Edge cases: blocks 2 and 5 chosen = presented = 10 (spike capped at 10), block 3 has two "
                          "rapid guesses and one fast CORRECT answer flagged rapid (counts as a normal trial, "
                          "not a guess), one rapid calibration trial (ignored by the staircase).")
    return [s1, s2, s3]


# ----------------------------------------------------------------------------- figure
def make_figure(Yte, Tte, pred, probs, cm, rel_rows, metrics, path):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    BLUE, ORANGE, AQUA = "#257de0", "#f47230", "#00b894"
    plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 9, "axes.spines.top": False,
                         "axes.spines.right": False, "axes.edgecolor": "#bdbdbd", "axes.titleweight": "bold",
                         "axes.titlelocation": "left", "figure.facecolor": "white", "axes.facecolor": "white"})
    fig, axes = plt.subplots(2, 3, figsize=(13, 8.4))
    labels = {"delta": "Stretch Δ (realised)", "S": "Stakes S", "q": "Preferred success q", "a": "Asymmetry a"}
    rng = np.random.default_rng(0)
    sub = rng.choice(len(Yte), 4000, replace=False)
    for ax, (j, t) in zip([axes[0, 0], axes[0, 1], axes[0, 2], axes[1, 0]], enumerate(TARGETS)):
        y, m = Yte[sub, j], pred[t]["mean"][sub]
        ax.scatter(y, m, s=3, alpha=0.25, color=BLUE, lw=0)
        lo, hi = np.percentile(np.r_[y, m], [0.5, 99.5])
        ax.plot([lo, hi], [lo, hi], color=ORANGE, lw=1.5, label="identity")
        ax.set_xlim(lo, hi); ax.set_ylim(lo, hi)
        ax.set_xlabel(f"true {labels[t]}"); ax.set_ylabel("estimated (posterior mean)")
        mt = metrics["regression"][t]
        flag = "" if metrics["identifiable"][t] else " (weak)"
        ax.set_title(f"{labels[t]}{flag}\nR² = {mt['r2']:.2f}, 80% coverage = {mt['coverage80']:.2f}", fontsize=9.5)
        ax.legend(frameon=False, loc="upper left", fontsize=8)
    ax = axes[1, 1]
    cmn = cm / cm.sum(1, keepdims=True)
    ax.imshow(cmn, cmap="Blues", vmin=0, vmax=1)
    short = ["under·safe", "under·fragile", "quiet ego", "fragile perf.", "secure over", "fragile grand."]
    ax.set_xticks(range(6)); ax.set_xticklabels(short, rotation=40, ha="right", fontsize=7.5)
    ax.set_yticks(range(6)); ax.set_yticklabels(short, fontsize=7.5)
    for i in range(6):
        for k in range(6):
            ax.text(k, i, f"{cmn[i, k]:.2f}", ha="center", va="center", fontsize=7,
                    color="white" if cmn[i, k] > 0.55 else "#191919")
    ax.set_xlabel("predicted type"); ax.set_ylabel("true type")
    ax.set_title(f"Type confusion (row-normalised), acc = {metrics['classification']['accuracy']:.2f}", fontsize=9.5)
    ax.spines[:].set_visible(False)
    ax = axes[1, 2]
    rel_rows = [r for r in rel_rows if r[2] >= 50]          # hide bins with < 50 agents
    c = np.array([r[0] for r in rel_rows]); a = np.array([r[1] for r in rel_rows])
    ax.plot([0, 1], [0, 1], color="#999999", lw=1, ls="--", label="perfect calibration")
    ax.plot(c, a, marker="o", color=AQUA, lw=2, ms=4, label="network (top-class)")
    ax.set_xlim(0, 1); ax.set_ylim(0, 1)
    ax.set_xlabel("predicted probability of top type"); ax.set_ylabel("observed accuracy")
    ax.set_title(f"Reliability diagram, ECE = {metrics['classification']['ece']:.3f}", fontsize=9.5)
    ax.legend(frameon=False, loc="lower right", fontsize=8)
    fig.suptitle("SBI validation on 20,000 held-out SIMULATED agents (no human data yet)", fontsize=11,
                 fontweight="bold", x=0.01, ha="left")
    fig.tight_layout()
    fig.savefig(path, dpi=150, facecolor="white")
    plt.close(fig)


# ----------------------------------------------------------------------------- main
def figure_only():
    """Re-draw the validation figure from the exported weights + cached simulation (no retraining)."""
    X, Y, T = simulate_all()
    te = np.random.default_rng(42).permutation(len(X))[:len(X) // 10]
    W = json.load(open(WEIGHTS_OUT))
    metrics = json.load(open(os.path.join(HERE, "sbi_metrics.json")))
    pred = infer_np(W, X[te])
    cm = np.array(metrics["classification"]["confusion_matrix"])
    make_figure(Y[te], T[te], pred, pred["types"], cm, ece(pred["types"], T[te])[1], metrics,
                os.path.join(HERE, "sbi_validation.png"))


def main():
    if "--figure-only" in sys.argv:
        return figure_only()
    t0 = time.time()
    print("simulating ...", flush=True)
    X, Y, T = simulate_all(resim="--resim" in sys.argv)
    n = len(X)
    perm = np.random.default_rng(42).permutation(n)
    ntest, nval = n // 10, n // 10
    te, va, tr = perm[:ntest], perm[ntest:ntest + nval], perm[ntest + nval:]
    x_mean, x_sd = X[tr].mean(0), X[tr].std(0) + 1e-6
    y_mean, y_sd = Y[tr].mean(0), Y[tr].std(0)
    Xs = (X - x_mean) / x_sd
    Ys = (Y - y_mean) / y_sd

    print("training ...", flush=True)
    reg_nets = [train_net("reg", Xs[tr], Ys[tr], Xs[va], Ys[va], seed=s) for s in range(N_MEMBERS)]
    cls_nets = [train_net("cls", Xs[tr], T[tr], Xs[va], T[va], seed=100 + s, epochs=30) for s in range(N_MEMBERS)]

    W = {
        "version": VERSION, "note": NOTE,
        "created": time.strftime("%Y-%m-%d"),
        "method": "Amortised simulation-based inference: ensemble of MLPs (22-64-64-k, ReLU) trained on "
                  f"{n} simulated agents (model/app_emulator.py). Regression head: posterior mean (MSE) + "
                  "10%/90% quantiles (pinball loss) for delta, S, q, a. Classifier: 6-way softmax, "
                  "temperature-scaled on a validation split. Ensemble = average of member outputs/logits.",
        "feature_keys": FEATURE_KEYS, "feature_defaults": FEATURE_DEFAULTS,
        "x_mean": [r5(v) for v in x_mean], "x_sd": [r5(v) for v in x_sd],
        "targets": TARGETS, "y_mean": [r5(v) for v in y_mean], "y_sd": [r5(v) for v in y_sd],
        "clamps": CLAMPS, "interval": [QLO, QHI], "activation": "relu",
        "regression": {"outputs": "[mean x4, q10 x4, q90 x4] in standardised target units, order = targets",
                       "members": [{"layers": export_layers(m)} for m in reg_nets]},
        "classifier": {"members": [{"layers": export_layers(m)} for m in cls_nets], "temperature": 1.0},
        "type_names": TYPE_NAMES,
        "target_definitions": TARGET_DEFINITIONS,
    }
    # temperature scaling on validation logits (using exported/rounded weights)
    Xv = clean_features(X[va])
    zv = np.mean([forward_np(m["layers"], (Xv - np.asarray(W["x_mean"])) / np.asarray(W["x_sd"]))
                  for m in W["classifier"]["members"]], 0)
    W["classifier"]["temperature"] = round(fit_temperature(zv, T[va]), 3)
    print("temperature", W["classifier"]["temperature"])

    # ---------------- validation on held-out test set (with the exported, rounded weights)
    pred = infer_np(W, X[te])
    metrics = {"n_train": int(len(tr)), "n_val": int(len(va)), "n_test": int(len(te)), "regression": {}}
    for j, t in enumerate(TARGETS):
        y = Y[te, j]
        p = pred[t]
        metrics["regression"][t] = dict(
            r2=round(float(r2(y, p["mean"])), 3),
            rmse=round(float(np.sqrt(np.mean((y - p["mean"]) ** 2))), 3),
            prior_sd=round(float(y.std()), 3),
            coverage80=round(float(np.mean((y >= p["lo"]) & (y <= p["hi"]))), 3),
            mean_width80=round(float(np.mean(p["hi"] - p["lo"])), 3))
    # How much of a is recoverable just from (true) delta and S via the prior link?
    from numpy.linalg import lstsq
    Ate = np.c_[np.ones(len(te)), Y[te, 0], Y[te, 1], np.log(1 - 0.6 * Y[te, 1])]
    Atr = np.c_[np.ones(len(tr)), Y[tr, 0], Y[tr, 1], np.log(1 - 0.6 * Y[tr, 1])]
    coef = lstsq(Atr, Y[tr, 3], rcond=None)[0]
    r2_a_oracle = float(r2(Y[te, 3], Ate @ coef))
    # residual identifiability: does the network know a beyond what its own delta/S estimates imply?
    Ae = np.c_[np.ones(len(te)), pred["delta"]["mean"], pred["S"]["mean"], np.log(1 - 0.6 * pred["S"]["mean"])]
    c2 = lstsq(Ae, Y[te, 3], rcond=None)[0]
    r2_a_from_est = float(r2(Y[te, 3], Ae @ c2))
    metrics["a_diagnostics"] = dict(
        r2_a_from_true_delta_S=round(r2_a_oracle, 3), r2_a_from_estimated_delta_S=round(r2_a_from_est, 3),
        explanation="a is linked to delta and S by the prior (Stretch law). If the network's R2 for a is not "
                    "clearly above r2_a_from_estimated_delta_S, the session itself carries little information "
                    "about a beyond Stretch and Stakes.")
    probs = pred["types"]
    yhat = probs.argmax(1)
    cm = np.zeros((6, 6), int)
    np.add.at(cm, (T[te], yhat), 1)
    e, rel_rows = ece(probs, T[te])
    pv = infer_np(W, X[va])["types"]
    metrics["classification"] = dict(
        accuracy=round(float(np.mean(yhat == T[te])), 3), ece=round(float(e), 4),
        log_loss=round(float(-np.mean(np.log(probs[np.arange(len(te)), T[te]] + 1e-12))), 3),
        brier=round(float(np.mean(np.sum((probs - np.eye(6)[T[te]]) ** 2, 1))), 3),
        accuracy_within_one_region=None, confusion_matrix=cm.tolist(), labels=TYPE_NAMES,
        class_frequencies=np.round(np.bincount(T[te], minlength=6) / len(te), 3).tolist(),
        val_ece=round(float(ece(pv, T[va])[0]), 4))
    # separate accuracies for the two axes
    col_t, col_p = T[te] // 2, yhat // 2
    metrics["classification"]["accuracy_stretch_band"] = round(float(np.mean(col_t == col_p)), 3)
    metrics["classification"]["accuracy_stakes_half"] = round(float(np.mean(T[te] % 2 == yhat % 2)), 3)
    del metrics["classification"]["accuracy_within_one_region"]

    ident = {}
    for t in TARGETS:
        ident[t] = bool(metrics["regression"][t]["r2"] >= 0.5)
    if metrics["regression"]["a"]["r2"] - r2_a_from_est < 0.05:
        ident["a"] = False
    metrics["identifiable"] = ident
    W["identifiable"] = ident
    W["validation"] = {k: metrics[k] for k in ("regression", "a_diagnostics")}
    W["validation"]["classification"] = {k: metrics["classification"][k] for k in
                                         ("accuracy", "ece", "accuracy_stretch_band", "accuracy_stakes_half")}
    W["validation"]["data"] = "20,000 held-out simulated agents (same simulator and priors as training)"
    W["priors"] = PRIORS
    W["measurement_model"] = MEASUREMENT

    os.makedirs(os.path.dirname(WEIGHTS_OUT), exist_ok=True)
    with open(WEIGHTS_OUT, "w") as f:
        json.dump(W, f, separators=(",", ":"))
    print("wrote", WEIGHTS_OUT, os.path.getsize(WEIGHTS_OUT) // 1024, "KB")
    with open(os.path.join(HERE, "sbi_metrics.json"), "w") as f:
        json.dump(metrics, f, indent=1)
    print(json.dumps({k: v for k, v in metrics.items() if k != "classification"}, indent=1))
    print({k: v for k, v in metrics["classification"].items() if k != "confusion_matrix"})
    print(np.array(cm))

    # ---------------- fixtures for the JS port
    os.makedirs(os.path.join(HERE, "fixtures"), exist_ok=True)
    sessions = make_fixture_sessions()
    cases = []
    for s in sessions:
        feats = features_from_observed(s)
        r = infer_np(W, np.array([[feats[k] for k in FEATURE_KEYS]]))
        cases.append({"description": s.pop("_description"), "obs": s, "expected_features": feats,
                      "expected_infer": {**{t: {k: float(r[t][k][0]) for k in ("mean", "lo", "hi")} for t in TARGETS},
                                         "types": {nm: float(r["types"][0, i]) for i, nm in enumerate(TYPE_NAMES)}}})
    with open(os.path.join(HERE, "fixtures", "feature_cases.json"), "w") as f:
        json.dump({"spec": "docs/SPEC.md 3.1 (rapid = fast AND incorrect; retreat/advance by outcome k/4)",
                   "tolerance": 1e-9, "feature_keys": FEATURE_KEYS, "cases": cases}, f, indent=1)
    sel = te[:500]
    Xsel = X[sel].copy()
    # exercise the NaN/default path on a few rows
    Xsel[0, 3] = np.nan
    Xsel[1, [5, 15, 19]] = np.nan
    psel = infer_np(W, Xsel)
    rows = []
    for i in range(len(sel)):
        rows.append({"features": {k: (None if not np.isfinite(Xsel[i, j]) else float(Xsel[i, j]))
                                  for j, k in enumerate(FEATURE_KEYS)},
                     "expected": {**{t: {k: float(psel[t][k][i]) for k in ("mean", "lo", "hi")} for t in TARGETS},
                                  "types": [float(v) for v in psel["types"][i]]}})
    with open(os.path.join(HERE, "fixtures", "sbi_test_rows.json"), "w") as f:
        json.dump({"type_names": TYPE_NAMES, "rows": rows}, f)

    make_figure(Y[te], T[te], pred, probs, cm, rel_rows, metrics, os.path.join(HERE, "sbi_validation.png"))
    print(f"done in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
