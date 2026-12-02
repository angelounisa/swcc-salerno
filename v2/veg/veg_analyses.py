"""Data analyses of the vegetation effect, water content only (v2 calibration), forest plot V vs clear-cut plot NV.

1. Loss function: daily loss of the 0-75 cm storage on rain-free days, as a function of the storage itself (absolute and
   relative to each plot's own range), per season, plus the loss normalised by the potential evaporation of the day.
2. Day/night method: on rain-free days, theta decline per layer during the day (09-19) and during the night (21-07);
   the night rate continued through the day estimates drainage and redistribution, the excess of the day loss over it
   estimates root uptake + evaporation (diurnal step method). Monthly, per depth.
3. Decomposition of the storage difference V - NV: its daily change summed over rain days and over rain-free days,
   per season: what builds up while it rains (less water entering under the forest) and what builds up between
   rains (larger or smaller losses under the forest).

All thresholds are in CFG below. usage: python veg_analyses.py NV_cal.csv V_cal.csv rain.xlsx forcing_NV.json out.json figdir
"""
import sys, json, numpy as np, pandas as pd

CFG = dict(
    layers_cm={'NV': {'VWC 15': 22.5, 'VWC 30': 22.5, 'VWC 60': 30.0}, 'V': {'VWC 15': 22.5, 'VWC 35': 22.5, 'VWC 60': 30.0}},  # thickness [cm], 0-75 cm
    dry_day_rain_mm=0.2,          # a day is rain-free if its rain and the previous day's are below this
    dry_after_rain_days=2,        # and no rain >= wet_day_mm in the previous N days (avoid post-event drainage peaks in the day/night method)
    wet_day_mm=1.0,               # rain day threshold for the decomposition
    day_window=(9, 19), night_window=(21, 7),   # local clock hours (1 h DST ambiguity is inside the 2-h margins)
    rel_quantiles=(0.01, 0.99),   # relative storage = (S - q01) / (q99 - q01) per plot
    seasons={'ott–mar': [10, 11, 12, 1, 2, 3], 'apr–set': [4, 5, 6, 7, 8, 9]},
    n_bins=8, min_days_bin=5, boot=1000, seed=20261202)

def load(f, site):
    D = pd.read_csv(f, parse_dates=['Time']).set_index('Time')
    th = D[[c for c in D.columns if c.startswith('VWC')]].resample('1h').mean()
    th = th.where(th.notna().all(axis=1))                                      # storage only where all three sensors exist
    S = sum(th[c] * h * 10 for c, h in CFG['layers_cm'][site].items())       # mm
    return th, S

def load_temp(ftemp, fmap):
    """soil temperature from the logger file, moved to the rain-consistent time base with the same row mapping used for
    theta (the temperature files share the shifted logger clock); hourly means"""
    T = pd.read_excel(ftemp); M = pd.read_csv(fmap, parse_dates=['t_new', 't_old'])
    m = dict(zip(M.t_new.values, M.t_old.values)); T['Time'] = T.Time.map(lambda t: m.get(np.datetime64(t), np.datetime64('NaT')))
    if T.Time.isna().mean() > 0.10: raise ValueError('temperature rows not matched to the time map: ' + ftemp)
    return T.dropna(subset=['Time']).set_index('Time').sort_index().resample('1h').mean()

def temp_correct(th, T, calm_days, tcols):
    """theta temperature artefact: regress the 24-h high-passed theta on the 24-h high-passed temperature on calm days,
    per sensor and season; return corrected theta (only the diurnal part is removed) and the slopes"""
    hp = lambda x: x - x.rolling(24, center=True, min_periods=20).mean()
    out = th.copy(); info = []
    for c, tc in zip(th.columns, tcols):
        x, y = hp(T[tc]).reindex(th.index), hp(th[c])
        for sea, months in CFG['seasons'].items():
            sel = th.index.normalize().isin(calm_days) & th.index.month.isin(months)
            d = pd.DataFrame({'x': x[sel], 'y': y[sel]}).dropna()
            if len(d) < 200: raise ValueError(f'too few calm hours for the temperature correction {c} {sea}')
            b = np.polyfit(d.x, d.y, 1)[0]; r2 = np.corrcoef(d.x, d.y)[0, 1] ** 2
            mm = th.index.month.isin(months); out.loc[mm, c] = th.loc[mm, c] - b * x[mm].fillna(0)
            info.append(dict(sensor=c, season=sea, slope_per_C=float(b), r2=float(r2), n=len(d)))
    return out, info

def main():
    fNV, fV, frain, ffor, fout, figdir = sys.argv[1:7]
    ftNV, ftV, fmNV, fmV = sys.argv[7:11]
    rng = np.random.default_rng(CFG['seed'])
    thN, SN = load(fNV, 'NV'); thV, SV = load(fV, 'V')
    R = pd.read_excel(frain).set_index('Data_fine_ora')['P_unificata_mm']; R.index = pd.to_datetime(R.index)
    Fo = json.load(open(ffor)); PE = pd.Series(Fo['PE_mm'], index=pd.date_range(Fo['t0'], periods=Fo['n_hours'], freq='1h'))
    t_end = R.index.max()
    Rd = R.resample('1D').sum(min_count=20); PEd = PE.resample('1D').sum(min_count=20)
    out = {'config': CFG}

    # ---------- 1. loss function ----------
    daily = pd.DataFrame({'SN': SN.resample('1D').mean(), 'SV': SV.resample('1D').mean(), 'P': Rd, 'PE': PEd}).loc[:t_end.normalize()]
    dry = (daily.P < CFG['dry_day_rain_mm']) & (daily.P.shift(1) < CFG['dry_day_rain_mm'])
    rel = {}
    for s in ['SN', 'SV']:
        lo, hi = daily[s].quantile(CFG['rel_quantiles'][0]), daily[s].quantile(CFG['rel_quantiles'][1]); rel[s] = (lo, hi)
        daily['L' + s[1:]] = daily[s].shift(1) - daily[s]                            # loss over the day [mm/d], storage of the previous day
        daily['R' + s[1:]] = (daily[s].shift(1) - lo) / (hi - lo)
    out['storage_range_mm'] = {k: [float(a), float(b)] for k, (a, b) in rel.items()}
    lf = []
    for sea, months in CFG['seasons'].items():
        d = daily[dry & daily.index.month.isin(months)]
        edges = np.linspace(0, 1, CFG['n_bins'] + 1)
        for site, Lc, Rc in [('NV', 'LN', 'RN'), ('V', 'LV', 'RV')]:
            x = d[[Lc, Rc, 'PE']].dropna()
            for i in range(CFG['n_bins']):
                b = x[(x[Rc] >= edges[i]) & (x[Rc] < edges[i + 1] + (1e-9 if i == CFG['n_bins'] - 1 else 0))]
                if len(b) < CFG['min_days_bin']: continue
                bs = [b[Lc].values[rng.integers(0, len(b), len(b))].mean() for _ in range(CFG['boot'])]
                lf.append(dict(season=sea, site=site, rel_mid=float((edges[i] + edges[i + 1]) / 2), n=len(b), loss_mm_d=float(b[Lc].mean()),
                               ci95=[float(np.percentile(bs, 2.5)), float(np.percentile(bs, 97.5))], loss_over_PE=float((b[Lc] / b.PE.clip(lower=0.5)).median())))
    out['loss_function'] = lf
    # same storage in absolute terms: overlap range of the two plots
    out['loss_absolute'] = []
    for sea, months in CFG['seasons'].items():
        d = daily[dry & daily.index.month.isin(months)]
        for site, Lc, Sc in [('NV', 'LN', 'SN'), ('V', 'LV', 'SV')]:
            x = d[[Lc, Sc]].copy(); x['S0'] = daily[Sc].shift(1); x = x.dropna()
            for lo in range(80, 260, 20):
                b = x[(x.S0 >= lo) & (x.S0 < lo + 20)]
                if len(b) >= CFG['min_days_bin']: out['loss_absolute'].append(dict(season=sea, site=site, S_mid=lo + 10, n=len(b), loss_mm_d=float(b[Lc].mean())))

    # ---------- 2. day / night (diurnal step) ----------
    wetday = daily.P >= CFG['wet_day_mm']
    calm = dry.copy()
    for k in range(1, CFG['dry_after_rain_days'] + 1): calm &= ~wetday.shift(k, fill_value=False)
    TN, TV = load_temp(ftNV, fmNV), load_temp(ftV, fmV)
    calm_days = calm[calm].index
    thNc, infN = temp_correct(thN, TN, calm_days, ['T 15', 'T 30', 'T 60'])
    thVc, infV = temp_correct(thV, TV, calm_days, ['T 15', 'T 30', 'T 60'])   # V temperature columns are at the sensor depths 15/35/60
    out['temperature_correction'] = [dict(r, site='NV') for r in infN] + [dict(r, site='V') for r in infV]
    dn = []
    for site, th, corr in [('NV', thN, False), ('V', thV, False), ('NV', thNc, True), ('V', thVc, True)]:
        for c, hcm in CFG['layers_cm'][site].items():
            s = th[c]
            for day in calm[calm].index:
                d0 = day.normalize(); h = lambda hh: d0 + pd.Timedelta(hours=hh)
                a, b = CFG['day_window']; n0, n1 = CFG['night_window']
                try:
                    v_a, v_b = s.loc[h(a)], s.loc[h(b)]; v_n0, v_n1 = s.loc[h(n0) - pd.Timedelta(days=1)], s.loc[h(n1)]
                except KeyError:
                    continue
                if np.isnan([v_a, v_b, v_n0, v_n1]).any(): continue
                night_rate = (v_n0 - v_n1) / ((24 - n0) + n1)                      # m3/m3 per hour, previous night
                day_loss = v_a - v_b; drain_est = night_rate * (b - a)
                dn.append(dict(site=site, depth=c.split()[1], corrected=corr, date=str(d0.date()), month=d0.month,
                               day_mm=day_loss * hcm * 10, night_rate_mm_d=night_rate * 24 * hcm * 10, uptake_mm=(day_loss - drain_est) * hcm * 10))
    DN = pd.DataFrame(dn)
    agg = DN.groupby(['corrected', 'site', 'depth', 'month']).agg(n=('day_mm', 'size'), day_mm=('day_mm', 'mean'), night_rate_mm_d=('night_rate_mm_d', 'mean'), uptake_mm=('uptake_mm', 'mean'), uptake_sd=('uptake_mm', 'std')).reset_index()
    out['day_night'] = agg.to_dict('records')

    # ---------- 3. decomposition of the storage difference ----------
    daily['dDiff'] = (daily.SV - daily.SN).diff()
    dec = []
    for sea, months in list(CFG['seasons'].items()) + [('tutto', list(range(1, 13)))]:
        d = daily[daily.index.month.isin(months)].dropna(subset=['dDiff', 'P'])
        w = d[d.P >= CFG['wet_day_mm']]; z = d[d.P < CFG['wet_day_mm']]
        dec.append(dict(season=sea, wet_days=len(w), dry_days=len(z), rain_mm=float(w.P.sum()),
                        change_on_wet_days_mm=float(w.dDiff.sum()), change_on_dry_days_mm=float(z.dDiff.sum()),
                        gainNV_wet_mm=float((daily.SN.diff()[w.index]).sum()), gainV_wet_mm=float((daily.SV.diff()[w.index]).sum()),
                        lossNV_dry_mm=float(-(daily.SN.diff()[z.index]).sum()), lossV_dry_mm=float(-(daily.SV.diff()[z.index]).sum())))
    out['decomposition'] = dec
    nn = lambda ser: [None if not np.isfinite(v) else round(float(v), 1) for v in ser]   # JSON: missing days as null
    out['diff_series'] = {'date': [str(x.date()) for x in daily.index], 'SN': nn(daily.SN), 'SV': nn(daily.SV), 'P': nn(daily.P)}
    json.dump(out, open(fout, 'w'), allow_nan=False, default=lambda o: None)
    return out, daily, DN

if __name__ == '__main__':
    out, daily, DN = main()
    print('storage range (q01-q99, mm):', out['storage_range_mm'])
    print('\nLOSS FUNCTION (rain-free days, mm/d, by relative storage):')
    for r in out['loss_function']: print(f"  {r['season']:8s} {r['site']:2s} rel {r['rel_mid']:.2f} n {r['n']:3d} loss {r['loss_mm_d']:5.2f} [{r['ci95'][0]:.2f},{r['ci95'][1]:.2f}] loss/PE {r['loss_over_PE']:.2f}")
    print('\nDECOMPOSITION of the change of S_V - S_NV:')
    for r in out['decomposition']: print(' ', r)
