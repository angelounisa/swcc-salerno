"""Clusters of theta in the wet phases and time / rain needed to reach them, by initial state, clear-cut (NV) vs forest (V).

1. Clusters: for each sensor, kernel density of the hourly theta in the wet months (WET_MONTHS) with a fixed bandwidth
   (BW, m3/m3, same for every sensor); clusters = density modes with relative height >= MIN_REL, separated at the density
   minima between them (antimodes). Mode clustering in 1D: the levels where theta sits during the wet season.
2. Targets: the wet cluster levels (modes above the lowest one), the Q_WET quantile where there is a single cluster (15 cm),
   the peak level (Q_PEAK quantile of the wet-month hours), plus the first response (theta0 + ONSET).
3. Initial state: terciles of theta0 (the hour before the first rain hour) over the events of each sensor.
4. For each sensor, initial class x target: events already at/above the target at the start, events that reach it, median
   hours and median rain (from the first rain hour) to reach it. Event windows as in exp/ev_common.js.
5. Curves over a grid of targets, by initial class: share of the events in which theta is >= target at some hour (start
   included), and median hours / rain to get there for the events that start below the target.
usage: python wet_clusters.py forcing_NV.json forcing_V.json infiltration_events.json out.json
"""
import json, sys
import numpy as np, pandas as pd
from scipy.stats import gaussian_kde

CFG = {'wet_months': [10, 11, 12, 1, 2, 3, 4], 'bw': 0.008, 'bw_sens': [0.006, 0.010], 'min_rel': 0.03, 'grid_n': 600, 'kde_stride_h': 3,
       'q_peak': 0.99, 'q_wet': 0.90, 'merge_tol': 0.01, 'onset_dtheta': 0.005, 'win_before_h': 6, 'win_after_h': 48,
       'n_init_classes': 3, 'curve_step': 0.005, 'plot_points': 160}


def arr(v): return np.array([np.nan if a is None else a for a in v], float)


def clusters(x, bw):
    """density modes of x (1D) with a fixed bandwidth bw [m3/m3]"""
    xs = x[::CFG['kde_stride_h']]
    kd = gaussian_kde(xs, bw_method=bw / np.std(xs, ddof=1))
    g = np.linspace(x.min() - 0.01, x.max() + 0.01, CFG['grid_n']); d = kd(g)
    mx = [i for i in range(1, len(g) - 1) if d[i] > d[i - 1] and d[i] >= d[i + 1] and d[i] >= CFG['min_rel'] * d.max()]
    cuts = [float(g[a + int(np.argmin(d[a:b]))]) for a, b in zip(mx[:-1], mx[1:])]
    edges = [-np.inf] + cuts + [np.inf]
    share = [float(((x >= lo) & (x < hi)).mean()) for lo, hi in zip(edges[:-1], edges[1:])]
    return {'modes': [float(g[i]) for i in mx], 'rel': [float(d[i] / d.max()) for i in mx], 'cuts': cuts, 'share': share, 'grid': g, 'dens': d / d.max()}


def main(fNV, fV, fEv, out):
    F = {s: json.load(open(f)) for s, f in [('NV', fNV), ('V', fV)]}
    assert F['NV']['t0'] == F['V']['t0'] and F['NV']['n_hours'] == F['V']['n_hours']
    n = F['NV']['n_hours']; t = pd.date_range(F['NV']['t0'], periods=n, freq='h'); t0 = t[0]
    P = np.array(F['NV']['P_gross_mm'], float); assert np.allclose(P, F['V']['P_gross_mm'])
    wet = np.asarray(t.month.isin(CFG['wet_months']))
    hix = lambda s: int((pd.Timestamp(s) - t0) / pd.Timedelta(hours=1))
    EV = json.load(open(fEv))['events']
    W = []
    for j, e in enumerate(EV):
        iS, iEnd = hix(e['start']), hix(e['end']) + 1
        i0 = iS - CFG['win_before_h']; nxt = hix(EV[j + 1]['start']) - CFG['win_before_h'] if j + 1 < len(EV) else 10 ** 9
        i1 = min(iEnd + CFG['win_after_h'], nxt, n)
        if i0 <= 0 or i1 - iEnd < 12: continue
        W.append({'d': e['start'], 'P': float(P[iS:iEnd].sum()), 'iS': iS, 'i1': i1, 'cumP': np.cumsum(P[iS:i1])})
    O = {'config': CFG, 'sensors': {}}
    for s in ['NV', 'V']:
        for k, v in F[s]['obs'].items():
            x = arr(v); xw = x[wet & np.isfinite(x)]
            C = clusters(xw, CFG['bw'])
            sens = {str(b): clusters(xw, b)['modes'] for b in CFG['bw_sens']}
            peak = float(np.quantile(xw, CFG['q_peak']))
            # targets: the wet cluster levels (all modes but the lowest, which is the post-summer dry state; the single mode when
            # there is only one), then 'umido' (Q_WET quantile) when there is no cluster above the main one, then the peak level;
            # a level within merge_tol of the previous one is dropped
            modes = C['modes'][1:] if len(C['modes']) > 1 else C['modes']
            T = [{'name': f'livello {len(C["modes"]) - len(modes) + i + 1}', 'theta': m} for i, m in enumerate(modes)]
            if len(C['modes']) == 1: T.append({'name': 'umido', 'theta': float(np.quantile(xw, CFG['q_wet']))})
            T.append({'name': 'picco', 'theta': peak})
            keep = [T[0]]
            for tg in T[1:]:
                if tg['theta'] - keep[-1]['theta'] > CFG['merge_tol']: keep.append(tg)
            T = keep
            # events with data
            E = []
            for w in W:
                th0 = x[w['iS'] - 1]; seg = x[w['iS']:w['i1']]
                if not np.isfinite(th0) or np.isfinite(seg).mean() < 0.8: continue
                E.append({'d': w['d'], 'P': w['P'], 'th0': float(th0), 'seg': seg, 'cumP': w['cumP']})
            th0s = np.array([e['th0'] for e in E])
            qb = np.quantile(th0s, np.linspace(0, 1, CFG['n_init_classes'] + 1))
            cls = np.clip(np.searchsorted(qb[1:-1], th0s, side='right'), 0, CFG['n_init_classes'] - 1)
            def reach(e, target):   # (already, hour, rain) for an absolute target
                if e['th0'] >= target: return True, None, None
                hit = np.where(e['seg'] >= target)[0]
                return False, (int(hit[0]) if len(hit) else None), (float(e['cumP'][hit[0]]) if len(hit) else None)
            mat = []
            for c in range(CFG['n_init_classes']):
                Ec = [e for e, q in zip(E, cls) if q == c]
                row = {'class': c, 'n': len(Ec), 'theta0_range': [float(qb[c]), float(qb[c + 1])], 'theta0_med': float(np.median([e['th0'] for e in Ec])),
                       'P_med': float(np.median([e['P'] for e in Ec])), 'cells': []}
                for tg in [{'name': 'prima risposta', 'theta': None}] + T:
                    R = [reach(e, e['th0'] + CFG['onset_dtheta'] if tg['theta'] is None else tg['theta']) for e in Ec]
                    cand = [r for r in R if not r[0]]; hit = [r for r in cand if r[1] is not None]
                    row['cells'].append({'target': tg['name'], 'theta': tg['theta'], 'already': len(R) - len(cand), 'n_cand': len(cand), 'n_hit': len(hit),
                                         'frac': len(hit) / len(cand) if cand else None,
                                         'h_med': float(np.median([r[1] for r in hit])) if hit else None,
                                         'h_iqr': [float(np.percentile([r[1] for r in hit], 25)), float(np.percentile([r[1] for r in hit], 75))] if hit else None,
                                         'P_med': float(np.median([r[2] for r in hit])) if hit else None})
                mat.append(row)
            # curves over a grid of absolute targets
            grid = np.round(np.arange(np.floor(xw.min() / 0.01) * 0.01, xw.max() + CFG['curve_step'], CFG['curve_step']), 4)
            curves = {}
            for c in list(range(CFG['n_init_classes'])) + ['tutti']:
                Ec = E if c == 'tutti' else [e for e, q in zip(E, cls) if q == c]
                fr, hm, pm, nc = [], [], [], []
                for g in grid:
                    # frac: share of ALL the events of the class in which theta is >= g at some hour (start included):
                    # exceedance of the event maximum, monotonic in g; hours and rain only for events that start below g
                    R = [reach(e, g) for e in Ec]; cand = [r for r in R if not r[0]]; hit = [r for r in cand if r[1] is not None]
                    fr.append((len(R) - len(cand) + len(hit)) / len(R)); nc.append(len(cand))
                    hm.append(float(np.median([r[1] for r in hit])) if len(hit) >= 2 else None)
                    pm.append(float(np.median([r[2] for r in hit])) if len(hit) >= 2 else None)
                curves[str(c)] = {'frac': fr, 'h_med': hm, 'P_med': pm, 'n_cand': nc}
            idx = np.linspace(0, len(C['grid']) - 1, CFG['plot_points']).astype(int)
            O['sensors'][f'{s}{k}'] = {'site': s, 'depth': k, 'n_hours_wet': int(len(xw)), 'clusters': {kk: C[kk] for kk in ['modes', 'rel', 'cuts', 'share']},
                                       'density': {'theta': [round(float(v), 4) for v in C['grid'][idx]], 'dens': [round(float(v), 4) for v in C['dens'][idx]]},
                                       'modes_bw_sens': sens, 'peak': peak, 'targets': T, 'init_bounds': [float(v) for v in qb], 'matrix': mat,
                                       'curve_grid': [float(v) for v in grid], 'curves': curves,
                                       'events': [{'d': e['d'], 'P': round(e['P'], 1), 'th0': round(e['th0'], 4), 'cls': int(q)} for e, q in zip(E, cls)]}
            print(f'{s}{k}', 'modes', np.round(C['modes'], 3), 'rel', np.round(C['rel'], 2), 'cuts', np.round(C['cuts'], 3), 'share', np.round(C['share'], 2),
                  'peak', round(peak, 3), 'sens', {b: np.round(m, 3).tolist() for b, m in sens.items()}, 'init', np.round(qb, 3))
            for r in mat:
                print('   init', r['class'], r['n'], np.round(r['theta0_range'], 3), ' | '.join(f"{c['target']}{'' if c['theta'] is None else '(' + format(c['theta'], '.3f') + ')'}: "
                      f"{c['n_hit']}/{c['n_cand']}+{c['already']} h{c['h_med']} P{None if c['P_med'] is None else round(c['P_med'], 1)}" for c in r['cells']))
    json.dump(O, open(out, 'w'), ensure_ascii=False, allow_nan=False)


if __name__ == '__main__':
    main(*sys.argv[1:5])
