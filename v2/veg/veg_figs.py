"""Figures of the vegetation analyses (veg.json). usage: python veg_figs.py veg.json outdir"""
import sys, json, numpy as np, pandas as pd, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt, matplotlib.dates as mdates
O = json.load(open(sys.argv[1])); od = sys.argv[2]
CN, CV, CW = '#b0651f', '#2f7d4f', '#2563a8'   # dashboard colours: senza vegetazione, vegetata, pioggia
plt.rcParams.update({'font.size': 10, 'axes.grid': True, 'grid.alpha': .3, 'axes.spines.top': False, 'axes.spines.right': False})

# 1. storage and decomposition of the difference
S = pd.DataFrame(O['diff_series']); S['date'] = pd.to_datetime(S.date); S = S.set_index('date').astype(float)
d = (S.SV - S.SN).diff(); wet = S.P >= O['config']['wet_day_mm']
cw = d.where(wet, 0).fillna(0).cumsum(); cd = d.where(~wet, 0).fillna(0).cumsum()
fig, ax = plt.subplots(3, 1, figsize=(13, 10), sharex=True, gridspec_kw={'height_ratios': [0.7, 1.6, 1.6]})
ax[0].bar(S.index, S.P, color=CW, width=1); ax[0].set_ylabel('pioggia [mm/d]')
ax[1].plot(S.index, S.SN, color=CN, lw=1.8, label='senza vegetazione'); ax[1].plot(S.index, S.SV, color=CV, lw=1.8, label='vegetata')
ax[1].set_ylabel('acqua nei primi 75 cm [mm]'); ax[1].legend(loc='upper right', frameon=False)
ax[2].plot(cw.index, cw, color=CW, lw=2, label='nei giorni di pioggia (≥ 1 mm)'); ax[2].plot(cd.index, cd, color='#a8581c', lw=2, label='nei giorni senza pioggia')
ax[2].plot(cw.index, cw + cd, color='#222', lw=1.4, ls='--', label='totale')
ax[2].axhline(0, color='#888', lw=.8); ax[2].set_ylabel('variazione cumulata di\n(vegetata − senza vegetazione) [mm]'); ax[2].legend(loc='lower left', frameon=False)
ax[2].xaxis.set_major_formatter(mdates.DateFormatter('%m/%y'))
plt.tight_layout(); plt.savefig(f'{od}/veg_scomposizione.png', dpi=110); plt.close()

# 2. loss function
L = pd.DataFrame(O['loss_function']); A = pd.DataFrame(O['loss_absolute'])
fig, ax = plt.subplots(1, 3, figsize=(16, 4.8))
for j, sea in enumerate(['ott–mar', 'apr–set']):
    for site, col, mk in [('NV', CN, 'o'), ('V', CV, 's')]:
        q = L[(L.season == sea) & (L.site == site)]
        ax[j].errorbar(q.rel_mid, q.loss_mm_d, yerr=[q.loss_mm_d - q.ci95.str[0], q.ci95.str[1] - q.loss_mm_d], color=col, marker=mk, lw=1.8, capsize=3, label=('senza vegetazione' if site == 'NV' else 'vegetata'))
        for _, r in q.iterrows(): ax[j].annotate(str(r.n), (r.rel_mid, r.loss_mm_d), textcoords='offset points', xytext=(4, 4), fontsize=7, color='#777')
    ax[j].set_title(f'{sea}: perdita giornaliera a parità di umidità relativa', loc='left', fontsize=10); ax[j].set_xlabel('invaso relativo 0–75 cm (0 = minimo, 1 = massimo della parcella)'); ax[j].set_ylabel('perdita [mm/d]')
    ax[j].legend(frameon=False)
for site, col, mk in [('NV', CN, 'o'), ('V', CV, 's')]:
    for sea, ls in [('ott–mar', '-'), ('apr–set', '--')]:
        q = A[(A.season == sea) & (A.site == site)]; ax[2].plot(q.S_mid, q.loss_mm_d, color=col, marker=mk, ls=ls, lw=1.6, label=f"{'senza veg.' if site=='NV' else 'vegetata'}, {sea}")
ax[2].set_title('perdita a parità di invaso assoluto', loc='left', fontsize=10); ax[2].set_xlabel('invaso 0–75 cm [mm]'); ax[2].set_ylabel('perdita [mm/d]'); ax[2].legend(frameon=False, fontsize=8)
plt.tight_layout(); plt.savefig(f'{od}/veg_perdite.png', dpi=110); plt.close()

# 3. monthly daytime uptake at depth (diurnal step method, temperature-corrected series; 15 cm excluded)
D = pd.DataFrame(O['day_night']); D = D[D.corrected & (D.depth != '15')]
mo = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']
fig, ax = plt.subplots(1, 2, figsize=(14, 4.6), sharey=True)
for j, (dn, dv, lab) in enumerate([('30', '35', '30 cm (senza vegetazione) / 35 cm (vegetata)'), ('60', '60', '60 cm')]):
    for k, (site, dep, col) in enumerate([('NV', dn, CN), ('V', dv, CV)]):
        q = D[(D.site == site) & (D.depth == dep)].set_index('month').reindex(range(1, 13))
        ci = 1.96 * q.uptake_sd / np.sqrt(q.n)                                          # 95% interval of the monthly mean (days independent)
        x = np.arange(12) + (k - 0.5) * 0.38
        ax[j].bar(x, q.uptake_mm, width=0.36, color=col, label=('senza vegetazione' if site == 'NV' else 'vegetata'))
        ax[j].errorbar(x, q.uptake_mm, yerr=ci, fmt='none', ecolor='#444', lw=1, capsize=2)
        for xi, (nn, v, c_) in enumerate(zip(q.n, q.uptake_mm, ci)):
            if np.isfinite(nn): ax[j].text(x[xi], -0.33, f'{int(nn)}', ha='center', fontsize=7, color=col)
    ax[j].set_xticks(range(12)); ax[j].set_xticklabels(mo); ax[j].axhline(0, color='#888', lw=.8)
    ax[j].set_title(lab, loc='left', fontsize=10); ax[j].legend(frameon=False)
ax[0].set_ylabel('prelievo diurno stimato [mm/d nello strato]'); ax[0].set_ylim(-0.38, 0.9)
fig.text(0.01, 0.01, 'numeri in basso: giorni utili per mese; barre: intervallo al 95% della media mensile', fontsize=8, color='#666')
plt.tight_layout(); plt.savefig(f'{od}/veg_prelievo.png', dpi=110); plt.close()
print('ok')
