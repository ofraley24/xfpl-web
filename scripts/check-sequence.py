"""Exact optimum of the transfer-sequence problems written by check-sequence.mjs (scipy's HiGHS integer solver)."""
import json, sys, time
import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import coo_matrix

data = json.load(open(sys.argv[1], encoding="utf8"))
limit = float(sys.argv[2]) if len(sys.argv) > 2 else 60
gaps = []
for n, case in enumerate(data["cases"]):
    o = case["input"]; own = set(o["squad"])
    P = [p for p in data["players"] if p["id"] in own or (p["buy"] and sum(p["ev"]) > 0)]
    I, W = len(P), len(P[0]["ev"]); bw = o["benchWeight"]
    ev = np.array([p["ev"] for p in P]); price = np.array([p["price"] for p in P]); pos = np.array([p["pos"] for p in P]); team = np.array([p["team"] for p in P])
    X, S, C, IN, OUT = (k * I * W for k in range(5)); F = 5 * I * W; H = F + W + 1; N = H + W
    v = lambda base, i, w: base + i * W + w
    c = np.zeros(N); up = np.ones(N); lo = np.zeros(N); up[F:] = 5; integ = np.ones(N)
    for i in range(I):
        for w in range(W):
            c[v(X, i, w)] = -bw * ev[i, w]; c[v(S, i, w)] = -(1 - bw) * ev[i, w]; c[v(C, i, w)] = -ev[i, w]
            if not P[i]["buy"]: up[v(IN, i, w)] = 0
    at = {p["id"]: i for i, p in enumerate(P)}
    for w, week in enumerate(o.get("locks") or []):   # locked moves: made that week, not undone, and not made sooner
        for m in week:
            i, j = at[m["out"]], at[m["in"]]
            for z in range(W): lo[v(X, i, z)], up[v(X, i, z)], lo[v(X, j, z)], up[v(X, j, z)] = (1, 1, 0, 0) if z < w else (0, 0, 1, 1)
    c[H:H + W] = 4; c[F + W] = -o["freeValue"]; lo[F] = up[F] = o["free"]
    r, col, val, L, U = [], [], [], [], []
    def con(terms, a, b):
        k = len(L)
        for j, x in terms: r.append(k); col.append(j); val.append(x)
        L.append(a); U.append(b)
    for w in range(W):
        A = range(I)
        for i in A:
            prev = (P[i]["id"] in own) if w == 0 else None
            con([(v(X, i, w), 1), (v(IN, i, w), -1), (v(OUT, i, w), 1)] + ([] if w == 0 else [(v(X, i, w - 1), -1)]), prev or 0, prev or 0)
            con([(v(S, i, w), 1), (v(X, i, w), -1)], -np.inf, 0); con([(v(C, i, w), 1), (v(S, i, w), -1)], -np.inf, 0)
            con([(v(IN, i, w), 1), (v(OUT, i, w), 1)], 0, 1)
        for q, (k, a, b) in enumerate([(2, 1, 1), (5, 3, 5), (5, 2, 5), (3, 1, 3)]):
            con([(v(X, i, w), 1) for i in A if pos[i] == q], k, k); con([(v(S, i, w), 1) for i in A if pos[i] == q], a, b)
        for t in set(team): con([(v(X, i, w), 1) for i in A if team[i] == t], 0, 3)
        con([(v(S, i, w), 1) for i in A], 11, 11); con([(v(C, i, w), 1) for i in A], 1, 1)
        con([(v(b, i, z), s * price[i]) for i in A for z in range(w + 1) for b, s in ((IN, 1), (OUT, -1))], -np.inf, o["bank"])
        ins = [(v(IN, i, w), 1) for i in A]
        con(ins + [(H + w, -1), (F + w, -1)], -np.inf, 0)
        con(ins + [(H + w, -1), (F + w, -1), (F + w + 1, 1)], -np.inf, 1)
    t = time.time()
    res = milp(c, integrality=integ, bounds=Bounds(lo, up), constraints=LinearConstraint(coo_matrix((val, (r, col)), shape=(len(L), N)).tocsr(), L, U),
               options={"time_limit": limit, "mip_rel_gap": 1e-5})
    if res.x is None or case["plan"].get("failed") is not None:
        print(f"{n}: exact {'infeasible' if res.status == 2 else res.message if res.x is None else f'{-res.fun:.2f}'}, search {'found no plan' if case['plan'].get('failed') is not None else case['plan']['objective']}", flush=True); continue
    best, bound = -res.fun, -res.mip_dual_bound
    # recompute the search's own objective, so a scoring mistake there cannot hide
    gaps.append(best - case["plan"]["objective"])
    tr = [int(round(sum(res.x[v(IN, i, w)] for i in range(I)))) for w in range(W)]
    print(f"{n}: exact {best:.2f} (bound {bound:.2f}, {time.time() - t:.0f}s) search {case['plan']['objective']:.2f} gap {gaps[-1]:+.2f}  exact transfers {tr} search {[len(w['in']) for w in case['plan']['weeks']]}", flush=True)
print(f"mean gap {np.mean(gaps):.2f}, worst {max(gaps):.2f}, optimal in {sum(g < .01 for g in gaps)} of {len(gaps)}")
