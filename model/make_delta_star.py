"""
Build app/data/delta_star.json: SST achievement curves for the app's "Your curve" panel.

  python3 model/make_delta_star.py

For each goal environment type (steady / threshold / convex: the paper's ENVS with luck s overridden),
luck s in {0.4, 0.8, 1.2, 1.6} (spec 2.1 mapping s = 0.4 + 0.2*(G2-1)), Stakes S in {0, .1, ..., 1}
and trait Stretch delta in -1.5..2.5 (step .1), simulate N_PER_CELL agents with
sst_model.simulate(mode="clamped") and store

  rel[S][s][delta]  = mean success / mean success of the calibrated (delta = 0), S = 0 agent of that env x s
  delta_star[S][s]  = argmax_delta of a 3-point moving average of the success curve (reduces Monte-Carlo jitter)

Success metric = sst_model.success_metric (cumulative payoff; goal attainment for threshold).
Seeds are fixed (one per env x s); common random numbers are not used across cells.
"""
import json
import os
import sys
import time
from dataclasses import replace

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from sst_model import ENVS, Params, simulate, success_metric  # noqa: E402

N_PER_CELL = 600
S_GRID = np.round(np.arange(0, 1.0001, 0.1), 2)
s_GRID = [0.4, 0.8, 1.2, 1.6]
D_GRID = np.round(np.arange(-1.5, 2.5001, 0.1), 2)
OUT = os.path.join(os.path.dirname(HERE), "app", "data", "delta_star.json")


def main():
    t0 = time.time()
    P = Params()
    out = {"version": "deltastar-1.0.0",
           "description": "SST simulator (model/sst_model.py, clamped Stretch, default Params) achievement "
                          "curves. rel[iS][is][id] = success relative to a calibrated (delta=0), S=0 agent in "
                          "the same environment and luck s. delta_star[iS][is] = Stretch maximising success.",
           "n_agents_per_cell": N_PER_CELL, "S": S_GRID.tolist(), "s": s_GRID, "delta": D_GRID.tolist(),
           "envs": {}}
    nS, nD = len(S_GRID), len(D_GRID)
    for ei, (ek, env0) in enumerate(ENVS.items()):
        rel = np.zeros((nS, len(s_GRID), nD))
        dstar = np.zeros((nS, len(s_GRID)))
        for si, s in enumerate(s_GRID):
            env = replace(env0, s=s)
            Sg, Dg = np.meshgrid(S_GRID, D_GRID, indexing="ij")          # (nS, nD)
            Sa = np.repeat(Sg.ravel(), N_PER_CELL)
            Da = np.repeat(Dg.ravel(), N_PER_CELL)
            res = simulate(Da, Sa, env, P, n_agents=len(Sa), seed=1000 * ei + si, mode="clamped")
            m = success_metric(res, env).reshape(nS, nD, N_PER_CELL).mean(2)
            base = m[0, np.argmin(np.abs(D_GRID))]
            rel[:, si, :] = m / base
            sm = m.copy()
            sm[:, 1:-1] = (m[:, :-2] + m[:, 1:-1] + m[:, 2:]) / 3
            dstar[:, si] = D_GRID[np.argmax(sm, 1)]
            print(f"{ek} s={s}: base={base:.3f}  delta*(S=0,.5,1)={dstar[0, si]:.1f},{dstar[5, si]:.1f},"
                  f"{dstar[10, si]:.1f}  {time.time() - t0:.0f}s", flush=True)
        out["envs"][ek] = {"name": env0.name, "kappa": env0.kappa, "n_steps": env0.n_steps,
                           "threshold": env0.threshold,
                           "delta_star": np.round(dstar, 2).tolist(), "rel": np.round(rel, 3).tolist()}
    with open(OUT, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print("wrote", OUT, os.path.getsize(OUT) // 1024, "KB")


if __name__ == "__main__":
    main()
