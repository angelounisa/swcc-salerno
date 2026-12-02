"""Bundle for the dashboard tab 'Effetto della vegetazione' (site/veg_view.js).
Inputs: veg/interception.json (data, events), veg/veg.json (budget, loss functions, uptake), exp/ev_intercept.json (model, interception only).
usage: python veg_dashboard_data.py interception.json veg.json ev_intercept.json theta_states.json out.json
"""
import json, sys
import numpy as np

CFG = {'synthetic_states': {'fine estate (asciutto)': 'secco, 8/9/2025', 'inverno (umido)': 'umido, 22/12/2025'},   # model initial states shown, renamed by the state of theta (theta_states.py)
       'C_example_mm': 15, 'boot': 2000, 'seed': 20261202, 'pairs_model': [['15', '15'], ['30', '35'], ['60', '60']]}


def r4(v): return None if v is None else round(float(v), 4)


def main(fI, fV, fE, fW, out):
    I = json.load(open(fI)); V = json.load(open(fV)); E = json.load(open(fE)); WC = json.load(open(fW))
    rng = np.random.default_rng(CFG['seed'])
    ev = I['events']; byd = {e['start']: e for e in ev}
    # ---- events (data): storage gain and onset per pair
    evs = []
    for e in ev:
        x = {'d': e['start'], 'P': e['P_mm'], 'imax': round(e['imax_mm_h'], 1), 'season': e['season'], 'summer': e['summer'],
             'dS_NV': None if e['dS_NV'] is None else round(e['dS_NV'], 1), 'dS_V': None if e['dS_V'] is None else round(e['dS_V'], 1)}
        for s, keys in [('NV', ['15', '30', '60']), ('V', ['15', '35', '60'])]:
            for k in keys:
                v = e.get(s + k)
                x[s + k] = None if v is None else {'th0': r4(v['th0']), 'on_h': v['on_h'], 'on_P': None if v['on_P'] is None else round(v['on_P'], 1),
                                                    'peak': r4(v['dth_peak']), 'sat0': v['sat0'], 'sat_h': v['sat_h'], 'sat_P': None if v['sat_P'] is None else round(v['sat_P'], 1)}
        evs.append(x)
    # ---- uptake by month (diurnal step, temperature-corrected, 30/35 and 60 cm)
    up = [{'site': r['site'], 'depth': r['depth'], 'month': r['month'], 'n': r['n'], 'mm_d': r['uptake_mm'], 'sd': r['uptake_sd']}
          for r in V['day_night'] if r['corrected'] and r['depth'] != '15']
    # ---- model: interception only
    M = [e for e in E['events'] if not e['summer']]
    Cs = [str(c) for c in E['CFG']['C_mm']]
    g0 = sum(e['runs']['0']['dS'] for e in M)
    obsN = [byd[e['d']] for e in M]
    okS = [o for o in obsN if o['dS_NV'] is not None and o['dS_V'] is not None]
    obs = {'ratio': sum(o['dS_V'] for o in okS) / sum(o['dS_NV'] for o in okS), 'n_storage': len(okS), 'n': len(M),
           'resp': {s + k: sum(1 for o in obsN if o.get(s + k) and o[s + k]['on_h'] is not None) for s, ks in [('NV', ['15', '30', '60']), ('V', ['15', '35', '60'])] for k in ks},
           'valid': {s + k: sum(1 for o in obsN if o.get(s + k)) for s, ks in [('NV', ['15', '30', '60']), ('V', ['15', '35', '60'])] for k in ks}}
    d15 = [o['V15']['on_P'] - o['NV15']['on_P'] for o in obsN if o.get('V15') and o.get('NV15') and o['V15']['on_P'] is not None and o['NV15']['on_P'] is not None]
    bs = np.median(rng.choice(d15, size=(CFG['boot'], len(d15))), axis=1)
    obs['dPon15'] = {'med': float(np.median(d15)), 'ci': [float(np.percentile(bs, 2.5)), float(np.percentile(bs, 97.5))], 'n': len(d15)}
    cum = lambda e, h: float(np.sum(e['Pg'][5:5 + h + 1]))
    summ = []
    for C in Cs:
        ex = [cum(e, e['runs'][C]['15']['on_h']) - cum(e, e['runs']['0']['15']['on_h']) for e in M if e['runs'][C]['15']['on_h'] is not None and e['runs']['0']['15']['on_h'] is not None]
        summ.append({'C': float(C), 'ratio': sum(e['runs'][C]['dS'] for e in M) / g0, 'sum_dS': sum(e['runs'][C]['dS'] for e in M),
                     'resp': {k: sum(1 for e in M if e['runs'][C][k]['on_h'] is not None) for k in ['15', '30', '60']},
                     'sat': {k: sum(1 for e in M if e['runs'][C][k]['sat_h'] is not None) for k in ['15', '30', '60']},
                     'dPg_on15_med': float(np.median(ex)) if ex else None, 'n_dPg': len(ex),
                     'input_frac': sum(e['runs'][C]['Pin_tot'] for e in M) / sum(e['runs'][C]['Pg_tot'] for e in M)})
    Ce = str(CFG['C_example_mm']); assert Ce in Cs
    examples = []
    for e in M:
        o = e['obs']
        examples.append({'d': e['d'], 'P': e['P'], 'Pg': [round(v, 2) for v in e['Pg']],
                         'obs': {s: {k: [r4(v) for v in o[s][k]] for k in o[s]} for s in o},
                         'gross': {k: e['runs']['0']['theta'][k] for k in ['15', '30', '60']}, 'canopy': {k: e['runs'][Ce]['theta'][k] for k in ['15', '30', '60']},
                         'dS': {'gross': round(e['runs']['0']['dS'], 1), 'canopy': round(e['runs'][Ce]['dS'], 1)}})
    O = {'config': {'interception': I['config'], 'veg': V['config'], 'model': E['CFG'], 'bundle': CFG},
         'theta_star': I['theta_star'], 'events': evs, 'pairs': I['pairs'], 'onset_sensitivity': I['onset_sensitivity'], 'storage_gain': I['storage_gain'],
         'ranges': I['ranges'], 'near_sat': I['near_sat'],
         'budget': V['decomposition'], 'loss_abs': V['loss_absolute'], 'loss_rel': V['loss_function'], 'storage_range_mm': V['storage_range_mm'], 'uptake': up,
         'states': WC,
         'model': {'M7': E['M7'], 'summary': summ, 'obs': obs, 'synthetic': [dict(r, state=CFG['synthetic_states'][r['state']]) for r in E['synthetic'] if r['state'] in CFG['synthetic_states']], 'examples': examples, 'C_example': CFG['C_example_mm']}}
    json.dump(O, open(out, 'w'), ensure_ascii=False, allow_nan=False, separators=(',', ':'))
    print('obs', {k: (round(v, 3) if isinstance(v, float) else v) for k, v in obs.items()})
    for s in summ: print(s)
    import os; print(out, os.path.getsize(out) / 1e3, 'kB')


if __name__ == '__main__':
    main(*sys.argv[1:6])
