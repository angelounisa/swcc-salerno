"""Interception vs evapotranspiration: what the measured water content says, event by event, clear-cut (NV) vs forest (V).

Questions (user, 2/12/2026):
  (a) does less water enter the forest soil?          -> storage gain 0-75 cm per event vs rain; rain needed before each sensor responds
  (b) is the entry delayed?                            -> onset lag of each sensor from the first rain hour, in hours and in mm of rain
  (c) are the evapotranspiration losses that relevant? -> uses veg/veg.json (rain-day / dry-day decomposition, loss functions, uptake)
  (d) is the range of values larger without vegetation? -> theta and storage quantiles on common hours
  (e) how long to reach near-saturation for a given rain, at each depth?
Near-saturation threshold of each sensor (theta*): the NEAR_SAT_Q quantile of theta over the hours in which the co-located
TEROS 21 reads s <= NEAR_SAT_S_KPA (lower end of its specified range). Suction is used only to place this threshold; all the
timing is done on theta.
usage: python interception.py forcing_NV.json forcing_V.json infiltration_events.json out.json
"""
import json, sys
import numpy as np, pandas as pd

CFG = {
    'layers_cm': {'NV': {'15': 22.5, '30': 22.5, '60': 30.0}, 'V': {'15': 22.5, '35': 22.5, '60': 30.0}},  # same as veg_analyses.py
    'pairs': [['15', '15'], ['30', '35'], ['60', '60']],
    'win_before_h': 6, 'win_after_h': 48,          # same windows as exp/ev_common.js
    'storage_after_end_h': 24,                     # storage gain = max storage from the first rain hour to 24 h after the end, minus S0
    'onset_dtheta': 0.005,                         # m3/m3 above theta0 = first response
    'onset_dtheta_sens': [0.003, 0.01],
    'near_sat_s_kPa': 5.0, 'near_sat_q': 0.10,
    'rain_classes_mm': [7.5, 20, 40, 80, 1e9],
    'wet_months': [10, 11, 12, 1, 2, 3], 'summer_months': [6, 7, 8],
    'boot': 2000, 'seed': 20261202,
}


def arr(v):
    return np.array([np.nan if a is None else a for a in v], float)


def load(fn):
    F = json.load(open(fn))
    t = pd.date_range(F['t0'], periods=F['n_hours'], freq='h')
    obs = {k: arr(v) for k, v in F['obs'].items()}
    obs_s = {k: arr(v) for k, v in F['obs_s'].items()}
    for k in obs: assert len(obs[k]) == F['n_hours'] and len(obs_s[k]) == F['n_hours']
    return F, t, obs, obs_s


def storage(obs, layers):
    """mm in 0-75 cm: sum theta_k * thickness_k (cm) * 10; NaN if any sensor is missing"""
    S = np.zeros(len(next(iter(obs.values()))))
    for k, L in layers.items(): S = S + obs[k] * L * 10.0
    assert abs(sum(layers.values()) - 75.0) < 1e-9
    return S


def boot_median_diff(d, rng, B):
    d = np.asarray(d, float); d = d[np.isfinite(d)]
    if len(d) < 4: return None
    bs = np.median(rng.choice(d, size=(B, len(d)), replace=True), axis=1)
    return [float(np.percentile(bs, 2.5)), float(np.percentile(bs, 97.5))]


def main(fNV, fV, fEv, out):
    rng = np.random.default_rng(CFG['seed'])
    FN, t, oN, sN = load(fNV); FV, tV, oV, sV = load(fV)
    assert FN['t0'] == FV['t0'] and FN['n_hours'] == FV['n_hours']
    P = np.array(FN['P_gross_mm'], float); assert np.allclose(P, FV['P_gross_mm'])
    n = len(P); t0 = pd.Timestamp(FN['t0'])
    hix = lambda s: int((pd.Timestamp(s) - t0) / pd.Timedelta(hours=1))
    OBS = {'NV': (oN, sN), 'V': (oV, sV)}
    S = {s: storage(OBS[s][0], CFG['layers_cm'][s]) for s in OBS}

    # ---- near-saturation threshold per sensor
    thr = {}
    for s, (o, ss) in OBS.items():
        thr[s] = {}
        for k in o:
            m = np.isfinite(o[k]) & np.isfinite(ss[k]) & (ss[k] <= CFG['near_sat_s_kPa'])
            if m.sum() < 50: raise ValueError(f'too few near-saturated hours {s} {k}: {m.sum()}')
            thr[s][k] = {'theta_star': float(np.quantile(o[k][m], CFG['near_sat_q'])), 'hours_s_le': int(m.sum()),
                         'hours_valid': int((np.isfinite(o[k]) & np.isfinite(ss[k])).sum()),
                         'hours_theta_ge_star': int((o[k] >= np.quantile(o[k][m], CFG['near_sat_q'])).sum()),
                         'hours_theta_valid': int(np.isfinite(o[k]).sum())}

    # ---- event windows (as exp/ev_common.js)
    EV = json.load(open(fEv))['events']
    rows = []
    for j, e in enumerate(EV):
        iS, iEnd = hix(e['start']), hix(e['end']) + 1
        i0 = iS - CFG['win_before_h']; nxt = hix(EV[j + 1]['start']) - CFG['win_before_h'] if j + 1 < len(EV) else 10 ** 9
        i1 = min(iEnd + CFG['win_after_h'], nxt, n)
        if i0 <= 0 or i1 - iEnd < 12: continue
        Pe = float(P[iS:iEnd].sum()); assert abs(Pe - e['P_mm']) < 0.5, (e['start'], Pe, e['P_mm'])
        cumP = np.cumsum(P[iS:i1])
        month = pd.Timestamp(e['start']).month
        r = {'start': e['start'], 'end': e['end'], 'P_mm': round(Pe, 2), 'dur_h': iEnd - iS, 'imax_mm_h': float(P[iS:iEnd].max()),
             'month': month, 'season': 'ott–mar' if month in CFG['wet_months'] else 'apr–set', 'summer': month in CFG['summer_months']}
        iSto = min(iEnd + CFG['storage_after_end_h'], i1)
        for s, (o, ss) in OBS.items():
            S0 = S[s][iS - 1]; seg = S[s][iS:iSto]
            r[f'S0_{s}'] = float(S0) if np.isfinite(S0) else None
            r[f'dS_{s}'] = float(np.nanmax(seg) - S0) if np.isfinite(S0) and np.isfinite(seg).mean() > 0.8 else None
            for k in o:
                x = o[k]; th0 = x[iS - 1]; key = f'{s}{k}'
                if not np.isfinite(th0) or np.isfinite(x[iS:i1]).mean() < 0.8: r[key] = None; continue
                seg = x[iS:i1]; d = seg - th0
                res = {'th0': float(th0), 'dth_peak': float(np.nanmax(d)), 't_peak_h': int(np.nanargmax(seg))}
                for lab, D in [('on', CFG['onset_dtheta'])] + [(f'on_{v}', v) for v in CFG['onset_dtheta_sens']]:
                    hit = np.where(d >= D)[0]
                    res[f'{lab}_h'] = int(hit[0]) if len(hit) else None
                    res[f'{lab}_P'] = float(cumP[hit[0]]) if len(hit) else None
                ts = thr[s][k]['theta_star']
                res['sat0'] = bool(th0 >= ts)
                hit = np.where(seg >= ts)[0]
                res['sat_h'] = int(hit[0]) if (len(hit) and not res['sat0']) else None
                res['sat_P'] = float(cumP[hit[0]]) if (len(hit) and not res['sat0']) else None
                res['sat_hours'] = int((seg >= ts).sum())
                r[key] = res
        rows.append(r)

    # ---- (a,b) paired comparison per depth pair
    def get(r, s, k, f):
        v = r.get(f'{s}{k}'); return None if v is None else v.get(f)
    pairs = []
    for kN, kV in CFG['pairs']:
        for sub, sel in [('tutti', lambda r: True), ('ott–mar', lambda r: r['season'] == 'ott–mar'), ('apr–set', lambda r: r['season'] == 'apr–set')]:
            R = [r for r in rows if sel(r) and r.get(f'NV{kN}') and r.get(f'V{kV}')]
            both = [r for r in R if get(r, 'NV', kN, 'on_h') is not None and get(r, 'V', kV, 'on_h') is not None]
            onlyN = sum(1 for r in R if get(r, 'NV', kN, 'on_h') is not None and get(r, 'V', kV, 'on_h') is None)
            onlyV = sum(1 for r in R if get(r, 'NV', kN, 'on_h') is None and get(r, 'V', kV, 'on_h') is not None)
            none_ = sum(1 for r in R if get(r, 'NV', kN, 'on_h') is None and get(r, 'V', kV, 'on_h') is None)
            dh = [get(r, 'V', kV, 'on_h') - get(r, 'NV', kN, 'on_h') for r in both]
            dP = [get(r, 'V', kV, 'on_P') - get(r, 'NV', kN, 'on_P') for r in both]
            pk = [(get(r, 'NV', kN, 'dth_peak'), get(r, 'V', kV, 'dth_peak')) for r in R]
            pairs.append({'pair': f'{kN}/{kV}', 'subset': sub, 'n_events': len(R), 'n_both': len(both), 'only_NV': onlyN, 'only_V': onlyV, 'neither': none_,
                          'lag_NV_h_med': float(np.median([get(r, 'NV', kN, 'on_h') for r in both])) if both else None,
                          'lag_V_h_med': float(np.median([get(r, 'V', kV, 'on_h') for r in both])) if both else None,
                          'Pon_NV_med': float(np.median([get(r, 'NV', kN, 'on_P') for r in both])) if both else None,
                          'Pon_V_med': float(np.median([get(r, 'V', kV, 'on_P') for r in both])) if both else None,
                          'dlag_h_med': float(np.median(dh)) if dh else None, 'dlag_h_ci': boot_median_diff(dh, rng, CFG['boot']),
                          'dPon_med': float(np.median(dP)) if dP else None, 'dPon_ci': boot_median_diff(dP, rng, CFG['boot']),
                          'n_V_later': int(sum(1 for v in dh if v > 0)), 'n_V_earlier': int(sum(1 for v in dh if v < 0)),
                          'peak_NV_med': float(np.median([a for a, b in pk])) if pk else None, 'peak_V_med': float(np.median([b for a, b in pk])) if pk else None})

    # sensitivity of the onset threshold (all events)
    sens = []
    for lab in ['on'] + [f'on_{v}' for v in CFG['onset_dtheta_sens']]:
        for kN, kV in CFG['pairs']:
            both = [r for r in rows if r.get(f'NV{kN}') and r.get(f'V{kV}') and get(r, 'NV', kN, f'{lab}_h') is not None and get(r, 'V', kV, f'{lab}_h') is not None]
            dP = [get(r, 'V', kV, f'{lab}_P') - get(r, 'NV', kN, f'{lab}_P') for r in both]
            dh = [get(r, 'V', kV, f'{lab}_h') - get(r, 'NV', kN, f'{lab}_h') for r in both]
            nN = sum(1 for r in rows if r.get(f'NV{kN}') and r.get(f'V{kV}') and get(r, 'NV', kN, f'{lab}_h') is not None)
            nV = sum(1 for r in rows if r.get(f'NV{kN}') and r.get(f'V{kV}') and get(r, 'V', kV, f'{lab}_h') is not None)
            sens.append({'threshold': lab, 'pair': f'{kN}/{kV}', 'n_resp_NV': nN, 'n_resp_V': nV, 'n_both': len(both),
                         'dPon_med': float(np.median(dP)) if dP else None, 'dlag_h_med': float(np.median(dh)) if dh else None})

    # ---- (a) storage gain vs rain
    stor = {}
    for sub, sel in [('tutti', lambda r: True), ('ott–mar', lambda r: r['season'] == 'ott–mar'), ('apr–set', lambda r: r['season'] == 'apr–set')]:
        R = [r for r in rows if sel(r) and r['dS_NV'] is not None and r['dS_V'] is not None]
        Pt = sum(r['P_mm'] for r in R); gN = sum(r['dS_NV'] for r in R); gV = sum(r['dS_V'] for r in R)
        fit = {}
        for s in ['NV', 'V']:
            x = np.array([r['P_mm'] for r in R]); y = np.array([r[f'dS_{s}'] for r in R])
            b, a = np.polyfit(x, y, 1)
            bb = []
            for _ in range(CFG['boot']):
                ii = rng.integers(0, len(x), len(x)); bb.append(np.polyfit(x[ii], y[ii], 1)[0])
            fit[s] = {'slope': float(b), 'intercept': float(a), 'P0_mm': float(-a / b) if b > 0 else None, 'slope_ci': [float(np.percentile(bb, 2.5)), float(np.percentile(bb, 97.5))]}
        stor[sub] = {'n': len(R), 'P_mm': Pt, 'gain_NV': gN, 'gain_V': gV, 'frac_NV': gN / Pt, 'frac_V': gV / Pt, 'V_over_NV': gV / gN,
                     'deficit_mm': gN - gV, 'fit': fit,
                     'n_V_gain_lt_2mm': int(sum(1 for r in R if r['dS_V'] < 2)), 'n_NV_gain_lt_2mm': int(sum(1 for r in R if r['dS_NV'] < 2))}

    # ---- (d) ranges on common hours
    ranges = []
    for kN, kV in CFG['pairs']:
        m = np.isfinite(oN[kN]) & np.isfinite(oV[kV])
        for s, k, x in [('NV', kN, oN[kN][m]), ('V', kV, oV[kV][m])]:
            q = np.quantile(x, [0.01, 0.05, 0.25, 0.5, 0.75, 0.95, 0.99])
            mon = pd.Series(x, index=t[m]).groupby(pd.Grouper(freq='MS')).median().dropna()
            ranges.append({'pair': f'{kN}/{kV}', 'site': s, 'sensor': k, 'n_hours': int(m.sum()), 'q': [float(v) for v in q],
                           'range_99_01': float(q[6] - q[0]), 'range_95_05': float(q[5] - q[1]), 'iqr': float(q[4] - q[2]),
                           'monthly_median_range': float(mon.max() - mon.min()), 'theta_star': thr[s][k]['theta_star'],
                           'frac_hours_ge_star': float((x >= thr[s][k]['theta_star']).mean())})
    m = np.isfinite(S['NV']) & np.isfinite(S['V'])
    for s in ['NV', 'V']:
        q = np.quantile(S[s][m], [0.01, 0.05, 0.25, 0.5, 0.75, 0.95, 0.99])
        ranges.append({'pair': 'invaso 0–75 cm', 'site': s, 'sensor': 'S', 'n_hours': int(m.sum()), 'q': [float(v) for v in q],
                       'range_99_01': float(q[6] - q[0]), 'range_95_05': float(q[5] - q[1]), 'iqr': float(q[4] - q[2])})
    # hourly series for box plots (common hours, 1 every 6 h to keep the page light; quantiles above use all hours)
    box = {}
    for kN, kV in CFG['pairs']:
        mm = np.isfinite(oN[kN]) & np.isfinite(oV[kV]); idx = np.where(mm)[0][::6]
        box[f'{kN}/{kV}'] = {'NV': [round(float(v), 4) for v in oN[kN][idx]], 'V': [round(float(v), 4) for v in oV[kV][idx]]}

    # ---- (e) near-saturation by rain class
    sat = []
    cls = CFG['rain_classes_mm']
    for s, keys in [('NV', ['15', '30', '60']), ('V', ['15', '35', '60'])]:
        for k in keys:
            for c0, c1 in zip(cls[:-1], cls[1:]):
                R = [r for r in rows if c0 <= r['P_mm'] < c1 and r.get(f'{s}{k}')]
                already = [r for r in R if r[f'{s}{k}']['sat0']]
                cand = [r for r in R if not r[f'{s}{k}']['sat0']]
                hit = [r for r in cand if r[f'{s}{k}']['sat_h'] is not None]
                sat.append({'site': s, 'sensor': k, 'class': f'{c0:g}–{c1:g}' if c1 < 1e8 else f'≥{c0:g}', 'n': len(R), 'already': len(already),
                            'n_cand': len(cand), 'n_hit': len(hit), 'frac_hit': len(hit) / len(cand) if cand else None,
                            't_med_h': float(np.median([r[f'{s}{k}']['sat_h'] for r in hit])) if hit else None,
                            't_range_h': [int(min(r[f'{s}{k}']['sat_h'] for r in hit)), int(max(r[f'{s}{k}']['sat_h'] for r in hit))] if hit else None,
                            'P_med_mm': float(np.median([r[f'{s}{k}']['sat_P'] for r in hit])) if hit else None,
                            'hours_above_med': float(np.median([r[f'{s}{k}']['sat_hours'] for r in R])) if R else None})

    O = {'config': CFG, 'theta_star': thr, 'events': rows, 'pairs': pairs, 'onset_sensitivity': sens, 'storage_gain': stor,
         'ranges': ranges, 'box': box, 'near_sat': sat}
    json.dump(O, open(out, 'w'), ensure_ascii=False, allow_nan=False, indent=1)
    # console summary
    for s in thr:
        for k, v in thr[s].items(): print(s, k, 'theta*', round(v['theta_star'], 3), 'h s<=5', v['hours_s_le'], 'h theta>=*', v['hours_theta_ge_star'], '/', v['hours_theta_valid'])
    for p in pairs:
        print(p['pair'], p['subset'], 'n', p['n_events'], 'both', p['n_both'], 'onlyNV', p['only_NV'], 'onlyV', p['only_V'], 'neither', p['neither'],
              'lag NV/V', p['lag_NV_h_med'], p['lag_V_h_med'], 'Pon NV/V', p['Pon_NV_med'], p['Pon_V_med'], 'dP', p['dPon_med'], p['dPon_ci'], 'dh', p['dlag_h_med'], p['dlag_h_ci'],
              'later/earlier', p['n_V_later'], p['n_V_earlier'], 'peak', p['peak_NV_med'], p['peak_V_med'])
    for x in sens: print('sens', x)
    for k, v in stor.items(): print('storage', k, {kk: (round(vv, 3) if isinstance(vv, float) else vv) for kk, vv in v.items() if kk != 'fit'}, {s: {a: (round(b, 3) if isinstance(b, float) else b) for a, b in f.items()} for s, f in v['fit'].items()})
    for r in ranges: print('range', r['pair'], r['site'], [round(v, 3) for v in r['q']], 'r99', round(r['range_99_01'], 3), 'r95', round(r['range_95_05'], 3), 'mon', round(r.get('monthly_median_range', float('nan')), 3), 'f*', r.get('frac_hours_ge_star'))
    for x in sat: print('sat', x)


if __name__ == '__main__':
    main(*sys.argv[1:5])
