"""Dry and wet states of theta and the response to rain from each state, clear-cut (NV) vs forest (V).

1. States. For each sensor, kernel density of the hourly theta over the whole record with a fixed bandwidth BW (m3/m3, same
   for every sensor); levels = density modes (relative height >= MIN_REL). The lowest level is the dry (summer) state; the
   density minimum between it and the next level is the threshold theta_s: theta < theta_s = DRY state, theta >= theta_s =
   WET state. The levels above theta_s are the wet levels; the main wet level is the one with the highest density.
2. Seasonal transitions: first hour at which theta crosses theta_s and then stays on the new side for PERSIST_H hours
   (missing hours skipped); rain cumulated from REWET_FROM to the dry -> wet transition of autumn.
3. Events (windows as exp/ev_common.js): state of each sensor at the start (theta of the hour before the first rain hour);
   joint state of the pair NV / V at the same depth.
4. Response from each state: first response (theta0 + ONSET), the wet state (theta_s), the main wet level, the peak level
   (Q_PEAK of the whole record): share of events that get there, median hours and median rain from the first rain hour.
   Events that start already at/above a target are counted apart ('gia') and not in the share.
5. Curves over any target theta: share of the events of each state in which theta reaches at least the target at some hour
   (start included); median hours / rain for the events that start below the target and reach it.
usage: python theta_states.py forcing_NV.json forcing_V.json infiltration_events.json out.json
"""
import json, sys
import numpy as np, pandas as pd
from scipy.stats import gaussian_kde

CFG = {'bw': 0.008, 'bw_sens': [0.006, 0.010], 'min_rel': 0.03, 'grid_n': 600, 'kde_stride_h': 3, 'q_peak': 0.99,
       'onset_dtheta': 0.005, 'win_before_h': 6, 'win_after_h': 48, 'persist_h': 168, 'rewet_from': '2025-09-01 00:00:00',
       'curve_step': 0.005, 'plot_points': 160, 'series_step_h': 6,   # series: whole record, one value every series_step_h hours
       'pairs': [['15', '15'], ['30', '35'], ['60', '60']], 'states': ['secco', 'umido']}


def arr(v): return np.array([np.nan if a is None else a for a in v], float)


def levels(x, bw):
    xs = x[::CFG['kde_stride_h']]
    kd = gaussian_kde(xs, bw_method=bw / np.std(xs, ddof=1))
    g = np.linspace(x.min() - 0.01, x.max() + 0.01, CFG['grid_n']); d = kd(g)
    mx = [i for i in range(1, len(g) - 1) if d[i] > d[i - 1] and d[i] >= d[i + 1] and d[i] >= CFG['min_rel'] * d.max()]
    cuts = [float(g[a + int(np.argmin(d[a:b]))]) for a, b in zip(mx[:-1], mx[1:])]
    return {'modes': [float(g[i]) for i in mx], 'rel': [float(d[i] / d.max()) for i in mx], 'cuts': cuts, 'grid': g, 'dens': d / d.max()}


def transitions(t, x, th, persist):
    """hours at which theta crosses th and stays on the new side for >= persist valid hours"""
    out = []; ok = np.isfinite(x); wet = x >= th
    idx = np.where(ok)[0]; xs = wet[idx]
    state = xs[0]; i = 1
    while i < len(idx):
        if xs[i] != state:
            # candidate switch at idx[i]: check persistence over the next persist valid hours
            j = np.searchsorted(idx, idx[i] + persist)
            if j <= len(idx) and np.all(xs[i:j] == xs[i]) and idx[min(j, len(idx) - 1)] - idx[i] >= persist - 1:
                out.append({'t': str(t[idx[i]]), 'i': int(idx[i]), 'to': 'umido' if xs[i] else 'secco'}); state = xs[i]
        i += 1
    return out


def main(fNV, fV, fEv, out):
    F = {s: json.load(open(f)) for s, f in [('NV', fNV), ('V', fV)]}
    assert F['NV']['t0'] == F['V']['t0'] and F['NV']['n_hours'] == F['V']['n_hours']
    n = F['NV']['n_hours']; t = pd.date_range(F['NV']['t0'], periods=n, freq='h'); t0 = t[0]
    P = np.array(F['NV']['P_gross_mm'], float); assert np.allclose(P, F['V']['P_gross_mm'])
    hix = lambda s: int((pd.Timestamp(s) - t0) / pd.Timedelta(hours=1))
    EV = json.load(open(fEv))['events']; W = []
    for j, e in enumerate(EV):
        iS, iEnd = hix(e['start']), hix(e['end']) + 1
        i0 = iS - CFG['win_before_h']; nxt = hix(EV[j + 1]['start']) - CFG['win_before_h'] if j + 1 < len(EV) else 10 ** 9
        i1 = min(iEnd + CFG['win_after_h'], nxt, n)
        if i0 <= 0 or i1 - iEnd < 12: continue
        W.append({'d': e['start'], 'P': float(P[iS:iEnd].sum()), 'iS': iS, 'i1': i1, 'cumP': np.cumsum(P[iS:i1])})
    O = {'config': CFG, 'sensors': {}, 'pairs': []}
    sres = {}
    for s in ['NV', 'V']:
        for k, v in F[s]['obs'].items():
            x = arr(v); xv = x[np.isfinite(x)]
            L = levels(xv, CFG['bw'])
            if len(L['modes']) < 2: raise ValueError(f'{s}{k}: no dry/wet separation at bw {CFG["bw"]}')
            th_s = L['cuts'][0]
            wl = [(m, r) for m, r in zip(L['modes'], L['rel']) if m > th_s]
            Lmain = max(wl, key=lambda z: z[1])[0]
            peak = float(np.quantile(xv, CFG['q_peak']))
            sens = {}
            for b in CFG['bw_sens']:
                Lb = levels(xv, b); sens[str(b)] = {'modes': Lb['modes'], 'theta_s': Lb['cuts'][0] if Lb['cuts'] else None}
            # time in each state, by season
            mon = t.month; fin = np.isfinite(x)
            share = {}
            for lab, mm in [('ott–apr', [10, 11, 12, 1, 2, 3, 4]), ('mag–set', [5, 6, 7, 8, 9])]:
                m = fin & np.asarray(mon.isin(mm)); share[lab] = float((x[m] < th_s).mean())
            tr = transitions(t, x, th_s, CFG['persist_h'])
            i_rw = hix(CFG['rewet_from'])
            for z in tr: z['P_since_rewet_from_mm'] = float(P[i_rw:z['i']].sum()) if z['i'] >= i_rw else None
            # events
            E = []
            for w in W:
                th0 = x[w['iS'] - 1]; seg = x[w['iS']:w['i1']]
                if not np.isfinite(th0) or np.isfinite(seg).mean() < 0.8: continue
                E.append({'d': w['d'], 'P': w['P'], 'th0': float(th0), 'state': 'umido' if th0 >= th_s else 'secco', 'seg': seg, 'cumP': w['cumP']})
            targets = [('prima risposta', None), ('stato umido', th_s), ('livello umido principale', Lmain), ('picco', peak)]
            def reach(e, target):
                if e['th0'] >= target: return True, None, None
                hit = np.where(e['seg'] >= target)[0]
                return False, (int(hit[0]) if len(hit) else None), (float(e['cumP'][hit[0]]) if len(hit) else None)
            mat = []
            for st in CFG['states']:
                Es = [e for e in E if e['state'] == st]
                row = {'state': st, 'n': len(Es), 'theta0_med': float(np.median([e['th0'] for e in Es])) if Es else None,
                       'P_med': float(np.median([e['P'] for e in Es])) if Es else None, 'cells': []}
                for name, tg in targets:
                    R = [reach(e, e['th0'] + CFG['onset_dtheta'] if tg is None else tg) for e in Es]
                    cand = [r for r in R if not r[0]]; hit = [r for r in cand if r[1] is not None]
                    row['cells'].append({'target': name, 'theta': tg, 'already': len(R) - len(cand), 'n_cand': len(cand), 'n_hit': len(hit),
                                         'frac': len(hit) / len(cand) if cand else None,
                                         'h_med': float(np.median([r[1] for r in hit])) if hit else None,
                                         'P_med': float(np.median([r[2] for r in hit])) if hit else None,
                                         'P_all': [round(r[2], 1) for r in hit], 'h_all': [r[1] for r in hit]})
                mat.append(row)
            grid = np.round(np.arange(np.floor(xv.min() / 0.01) * 0.01, xv.max() + CFG['curve_step'], CFG['curve_step']), 4)
            curves = {}
            for st in CFG['states']:
                Es = [e for e in E if e['state'] == st]; fr, hm, pm, nc = [], [], [], []
                for g in grid:
                    R = [reach(e, g) for e in Es]; cand = [r for r in R if not r[0]]; hit = [r for r in cand if r[1] is not None]
                    fr.append((len(R) - len(cand) + len(hit)) / len(R) if R else None); nc.append(len(cand))
                    hm.append(float(np.median([r[1] for r in hit])) if len(hit) >= 2 else None)
                    pm.append(float(np.median([r[2] for r in hit])) if len(hit) >= 2 else None)
                curves[st] = {'frac': fr, 'h_med': hm, 'P_med': pm, 'n_cand': nc}
            idx = np.linspace(0, len(L['grid']) - 1, CFG['plot_points']).astype(int)
            sres[f'{s}{k}'] = {'E': E}
            O['sensors'][f'{s}{k}'] = {'site': s, 'depth': k, 'levels': L['modes'], 'rel': L['rel'], 'cuts': L['cuts'], 'theta_s': th_s, 'main_wet': Lmain,
                                       'peak': peak, 'bw_sens': sens, 'dry_share': share, 'transitions': [{kk: vv for kk, vv in z.items() if kk != 'i'} for z in tr],
                                       'density': {'theta': [round(float(v), 4) for v in L['grid'][idx]], 'dens': [round(float(v), 4) for v in L['dens'][idx]]},
                                       'matrix': mat, 'curve_grid': [float(v) for v in grid], 'curves': curves,
                                       'events': [{'d': e['d'], 'P': round(e['P'], 1), 'th0': round(e['th0'], 4), 'state': e['state']} for e in E],
                                       'series': [None if not np.isfinite(v) else round(float(v), 4) for v in x[::CFG['series_step_h']]]}
            print(f'{s}{k}', 'levels', np.round(L['modes'], 3), 'theta_s', round(th_s, 3), 'main', round(Lmain, 3), 'peak', round(peak, 3),
                  'sens', {b: (np.round(z['modes'], 3).tolist(), None if z['theta_s'] is None else round(z['theta_s'], 3)) for b, z in sens.items()},
                  'dry share', {a: round(b, 2) for a, b in share.items()})
            for z in tr: print('   ', z['t'], '->', z['to'], 'P since 1/9', None if z['P_since_rewet_from_mm'] is None else round(z['P_since_rewet_from_mm']))
            for r in mat:
                print('   ', r['state'], r['n'], ' | '.join(f"{c['target']}: {c['n_hit']}/{c['n_cand']}+{c['already']} {c['h_med']}h {None if c['P_med'] is None else round(c['P_med'])}mm" for c in r['cells']))
    # joint state of the pair at the start of each event, and paired rain to first response when both start in the same state
    for kN, kV in CFG['pairs']:
        a = {e['d']: e for e in sres['NV' + kN]['E']}; b = {e['d']: e for e in sres['V' + kV]['E']}
        common = sorted(set(a) & set(b)); tab = {}
        for d in common: key = f"{a[d]['state']}/{b[d]['state']}"; tab[key] = tab.get(key, 0) + 1
        def onP(e):
            hit = np.where(e['seg'] - e['th0'] >= CFG['onset_dtheta'])[0]; return float(e['cumP'][hit[0]]) if len(hit) else None
        paired = []
        for d in common:
            pa, pb = onP(a[d]), onP(b[d])
            paired.append({'d': d, 'P': round(a[d]['P'], 1), 'state_NV': a[d]['state'], 'state_V': b[d]['state'], 'on_P_NV': pa, 'on_P_V': pb})
        summ = {}
        for js in ['secco/secco', 'umido/umido']:
            Pj = [z for z in paired if f"{z['state_NV']}/{z['state_V']}" == js]
            both = [z for z in Pj if z['on_P_NV'] is not None and z['on_P_V'] is not None]
            d = [z['on_P_V'] - z['on_P_NV'] for z in both]
            summ[js] = {'n': len(Pj), 'resp_NV': sum(1 for z in Pj if z['on_P_NV'] is not None), 'resp_V': sum(1 for z in Pj if z['on_P_V'] is not None),
                        'n_both': len(both), 'dP_med': float(np.median(d)) if d else None, 'n_V_more': sum(1 for v in d if v > 0)}
        O['pairs'].append({'pair': f'{kN}/{kV}', 'n': len(common), 'joint': tab, 'events': paired, 'paired': summ})
        print(f'{kN}/{kV}', 'n', len(common), tab, summ)
    O['series_t0'] = str(t0); O['series_rain'] = [round(float(P[i:i + CFG['series_step_h']].sum()), 1) for i in range(0, n, CFG['series_step_h'])]
    json.dump(O, open(out, 'w'), ensure_ascii=False, allow_nan=False)


if __name__ == '__main__':
    main(*sys.argv[1:5])
