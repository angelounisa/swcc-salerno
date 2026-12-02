"""Video summary of the vegetation analyses (tab 'Effetto della vegetazione' of dashboard v2).
Every number comes from veg/veg_dashboard.json (the same bundle the dashboard reads).
usage: python make_video.py veg_dashboard.json outdir preview|render [scene numbers]
  preview: the last frame of each scene as PNG (no video); render: one MP4 per scene, then joined into outdir/video_vegetazione.mp4
"""
import json, os, sys, subprocess, textwrap, datetime as dt
from functools import partial
from PIL import Image
from multiprocessing import Pool
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import matplotlib.ticker, matplotlib.dates, matplotlib.patches, matplotlib.transforms
from matplotlib.collections import LineCollection

W, H, FPS, FADE = 1920, 1080, 30, 12
BG, FG, MU, GR, LN = '#f7f5f0', '#1d1d1b', '#6b6b66', '#e3dfd6', '#c9c4b8'
NV, VV, RAIN = '#b0651f', '#2f7d4f', '#2563a8'
DR = ['#86b6ef', '#2a78d6', '#104281']
TAGC = {'METODO': '#5a6b85', 'RISULTATO': '#1d1d1b', 'CAUTELA': '#9a5b12'}
plt.rcParams.update({'font.family': 'Inter', 'figure.facecolor': BG, 'axes.facecolor': BG, 'savefig.facecolor': BG, 'axes.edgecolor': LN,
                     'axes.labelcolor': MU, 'xtick.color': MU, 'ytick.color': MU, 'axes.grid': True, 'grid.color': GR, 'grid.linewidth': 1.0,
                     'axes.spines.top': False, 'axes.spines.right': False, 'font.size': 15, 'axes.labelsize': 15, 'xtick.labelsize': 13.5, 'ytick.labelsize': 13.5,
                     'legend.frameon': False, 'legend.fontsize': 13.5})
BGRGB = np.array([int(BG[i:i + 2], 16) for i in (1, 3, 5)], float)
ff = lambda pxs: pxs * 0.72          # px -> pt at dpi 100
def ax_at(fig, x, y, w, h): return fig.add_axes([x / W, 1 - (y + h) / H, w / W, h / H])
def it(x, k=0): return '–' if x is None else f'{x:.{k}f}'.replace('.', ',')
def pc(x): return f'{round(100 * x)}%'
def ddm(t): return f'{int(t[8:10])}/{int(t[5:7])}'
def ease(p): return 1 - (1 - p) ** 3


class Out:
    def __init__(self, path, preview):
        self.path, self.preview, self.n, self.last, self.tail = path, preview, 0, None, []
        if not preview:
            self.tmp = path[:-4] + '.part.mp4'
            self.p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                                       '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-r', str(FPS), self.tmp], stdin=subprocess.PIPE)
    def _emit(self, a):
        if self.n < FADE: a = (BGRGB + (a - BGRGB) * (self.n + 1) / (FADE + 1)).astype(np.uint8)
        self.n += 1; self.tail.append(a)
        if len(self.tail) > FADE: self.p.stdin.write(self.tail.pop(0).tobytes())
    def frame(self, fig):
        self.fig = fig
        if self.preview: return
        fig.canvas.draw(); a = np.asarray(fig.canvas.buffer_rgba())[:, :, :3].copy()
        assert a.shape == (H, W, 3), a.shape
        self.last = a; self._emit(a)
    def hold(self, sec):
        if self.preview: return
        for _ in range(max(1, round(sec * FPS))): self._emit(self.last)
    def tween(self, fig, fn, sec):
        self.fig = fig
        if self.preview: fn(1.0); return
        n = max(1, round(sec * FPS))
        for i in range(n): fn(ease((i + 1) / n)); self.frame(fig)
    def close(self):
        if self.preview:
            self.fig.savefig(self.path[:-4] + '.png', dpi=100); plt.close(self.fig); return
        k = len(self.tail)
        for i, a in enumerate(self.tail):
            f = (k - i) / (k + 1); self.p.stdin.write((BGRGB + (a.astype(float) - BGRGB) * f).astype(np.uint8).tobytes())
        self.p.stdin.close(); rc = self.p.wait()
        if rc != 0: raise RuntimeError(f'ffmpeg failed {self.path}')
        os.replace(self.tmp, self.path); plt.close(self.fig)


def base_fig(idx, n_scenes, kicker, title, note=None):
    fig = plt.figure(figsize=(W / 100, H / 100), dpi=100)
    fig.text(80 / W, 1 - 58 / H, kicker.upper(), fontsize=ff(17), color=MU, fontweight='semibold', va='baseline')
    fig.text(80 / W, 1 - 112 / H, title, fontsize=ff(42), color=FG, fontweight='bold', va='baseline')
    fig.add_artist(plt.Line2D([80 / W, (W - 80) / W], [1 - 140 / H, 1 - 140 / H], color=LN, lw=1))
    fig.text(80 / W, 22 / H, note or 'Parcella senza vegetazione (disboscata) e parcella a leccio · versante piroclastico, Salerno · feb 2025 – lug 2026',
             fontsize=ff(14), color=MU, va='bottom')
    progress(fig, idx, n_scenes)
    return fig


def progress(fig, idx, n):
    x0, x1, y = 1240 / W, (W - 80) / W, 30 / H
    fig.add_artist(plt.Line2D([x0, x1], [y, y], color=LN, lw=3, solid_capstyle='round'))
    fig.add_artist(plt.Line2D([x0, x0 + (x1 - x0) * (idx + 1) / n], [y, y], color=FG, lw=3, solid_capstyle='round'))


class Comments:
    """comments: (tag, text), revealed one at a time; cols = [(x, wrap)], items placed round-robin in the columns"""
    def __init__(self, fig, items, x=1300, y=180, width=540, size=21, wrap=43, gap=30, cols=None):
        cols = cols or [(x, wrap)]
        self.items, self.art, yy = items, [], [y] * len(cols)
        for i, (tag, text) in enumerate(items):
            c = i % len(cols); cx, cw = cols[c]
            t1 = fig.text(cx / W, 1 - yy[c] / H, tag, fontsize=ff(14), color=TAGC[tag], fontweight='bold', va='top', alpha=0)
            lines = textwrap.fill(text, cw)
            t2 = fig.text(cx / W, 1 - (yy[c] + 26) / H, lines, fontsize=ff(size), color=FG, va='top', linespacing=1.38, alpha=0)
            self.art.append((t1, t2)); yy[c] += 26 + (lines.count('\n') + 1) * size * 1.62 + gap
        self.bottom = max(yy)
    def reveal(self, out, fig, i, read=None):
        t1, t2 = self.art[i]
        def f(p): t1.set_alpha(p); t2.set_alpha(p)
        out.tween(fig, f, 0.5)
        words = len(self.items[i][1].split())
        out.hold(read if read is not None else max(4.0, words / 3.0 + 1.0))
    def all(self, out, fig):
        for i in range(len(self.items)): self.reveal(out, fig, i)


def style(ax, xl=None, yl=None):
    ax.tick_params(length=0, pad=6)
    for s in ['left', 'bottom']: ax.spines[s].set_color(LN)
    if xl: ax.set_xlabel(xl, labelpad=8)
    if yl: ax.set_ylabel(yl, labelpad=8)
    ax.set_axisbelow(True)


def legend_items(ax, items, loc='upper left', ncol=1, **kw):
    hs = [plt.Line2D([], [], **st) for _, st in items]
    ax.legend(hs, [l for l, _ in items], loc=loc, ncol=ncol, handlelength=2.2, **kw)


# ------------------------------------------------------------------ scenes
def s_title(D, out, idx, N):
    fig = plt.figure(figsize=(W / 100, H / 100), dpi=100)
    a = fig.text(120 / W, 1 - 330 / H, 'Il bosco e l\'acqua nel suolo', fontsize=ff(76), fontweight='bold', color=FG, va='baseline', alpha=0)
    b = fig.text(120 / W, 1 - 420 / H, textwrap.fill('Suzione e contenuto d\'acqua a 15, 30/35 e 60 cm in una parcella disboscata e in una a leccio, sullo stesso versante piroclastico (Salerno), febbraio 2025 – luglio 2026', 70),
                 fontsize=ff(30), color=MU, va='top', linespacing=1.4, alpha=0)
    qs = [f'{i + 1}   {c}' for i, c in enumerate(CHAPTERS)]
    q = [fig.text(120 / W, 1 - (590 + 50 * i) / H, s, fontsize=ff(27), color=FG, va='top', alpha=0) for i, s in enumerate(qs)]
    c = fig.text(120 / W, 70 / H, 'Analisi dei dati di monitoraggio TEROS 10/21 · dashboard e codice: github.com/angelounisa/swcc-salerno (v2)', fontsize=ff(17), color=MU, alpha=0)
    progress(fig, idx, N)
    out.tween(fig, lambda p: (a.set_alpha(p), b.set_alpha(p)), 1.0); out.hold(1.5)
    for t in q: out.tween(fig, lambda p, t=t: t.set_alpha(p), 0.4); out.hold(0.6)
    out.tween(fig, lambda p: c.set_alpha(p), 0.5); out.hold(3.0)


def s_method(D, out, idx, N):
    fig = base_fig(idx, N, 'dati e procedura', 'Due parcelle, la stessa pioggia')
    ax = ax_at(fig, 110, 170, 1080, 830); ax.set_xlim(0, 10); ax.set_ylim(-9, 5.6); ax.axis('off')
    arts = []
    for x0, lab, col, deps, tree in [(1.3, 'Senza vegetazione (disboscata)', NV, ['15', '30', '60'], False), (6.0, 'Vegetata (leccio)', VV, ['15', '35', '60'], True)]:
        g = []
        g.append(ax.add_patch(plt.Rectangle((x0, -7.6), 2.6, 7.6, color='#e9e3d6', lw=0)))
        g.append(ax.plot([x0 - 0.3, x0 + 2.9], [0, 0], color='#8a7f6a', lw=3)[0])
        if tree:
            g.append(ax.add_patch(plt.Rectangle((x0 + 1.22, 0), 0.16, 1.7, color='#6d5a44', lw=0)))
            g.append(ax.add_patch(matplotlib.patches.Ellipse((x0 + 1.3, 2.55), 2.9, 1.9, color=VV, alpha=0.85, lw=0)))
            g.append(ax.text(x0 + 2.95, 2.55, 'chioma e lettiera\ntrattengono parte\ndella pioggia', ha='left', va='center', fontsize=ff(16), color=VV, linespacing=1.4))
        else:
            g.append(ax.text(x0 + 1.3, 0.45, 'erba e arbusti bassi', ha='center', fontsize=ff(16), color=MU))
        for d in deps:
            z = -float(d) / 10
            g.append(ax.plot([x0 + 0.3, x0 + 2.3], [z, z], color=col, lw=1, ls=':')[0])
            g.append(ax.scatter([x0 + 1.3], [z], s=140, color=col, zorder=5, edgecolor='white', linewidth=1.5))
            g.append(ax.text(x0 + 2.45, z, f'{d} cm', va='center', fontsize=ff(17), color=FG))
        g.append(ax.text(x0 + 1.3, -8.4, lab, ha='center', fontsize=ff(20), color=col, fontweight='bold'))
        arts.append(g)
    g = []
    for i, xx in enumerate(np.linspace(0.6, 9.2, 18)):
        g.append(ax.plot([xx, xx - 0.12], [4.9, 4.3] if i % 2 else [4.7, 4.1], color=RAIN, lw=2)[0])
    g.append(ax.text(5.0, 5.2, 'pioggia misurata in campo aperto: uguale per le due parcelle', ha='center', fontsize=ff(16), color=RAIN))
    arts.append(g)
    def setA(group, p):
        for a in group: a.set_alpha(p * (0.85 if isinstance(a, matplotlib.patches.Ellipse) else 1))
    for gg in arts: setA(gg, 0)
    out.frame(fig)
    for gg in arts: out.tween(fig, lambda p, gg=gg: setA(gg, p), 0.6)
    C = Comments(fig, [('METODO', 'θ orario calibrato (TEROS 10) a 15, 30/35 e 60 cm; pioggia oraria in campo aperto. Periodo con pioggia disponibile: 31/1/2025 – 30/7/2026.'),
                       ('METODO', '42 eventi di almeno 7,5 mm separati da 24 ore asciutte; finestra da 6 ore prima della pioggia a 48 ore dopo la fine.'),
                       ('METODO', 'Invaso 0–75 cm = Σ θ × spessore (22,5 · 22,5 · 30 cm). La suzione serve solo a fissare soglie, non entra nei calcoli.'),
                       ('METODO', 'Confronto sempre appaiato: stesso evento, stessa pioggia, due parcelle. Dove si confrontano valori di θ, ognuno è riferito alle soglie del proprio sensore.')])
    C.all(out, fig)


def s_density(D, out, idx, N):
    S = D['states']['sensors']
    fig = base_fig(idx, N, 'effetto della vegetazione · ' + 'stati del suolo', 'Stato secco e stato umido: una soglia per ogni sensore')
    axs = [ax_at(fig, 150 + j * 580, 215, 500, 420) for j in range(3)]
    pairs, labs = [('15', '15'), ('30', '35'), ('60', '60')], ['15 cm', '30 / 35 cm', '60 cm']
    H_ = []
    for j, (ax, (kN, kV)) in enumerate(zip(axs, pairs)):
        style(ax, 'θ [m³/m³]', 'densità (massimo = 1)' if j == 0 else None)
        ax.set_title(labs[j], loc='left', fontsize=ff(19), color=FG, fontweight='semibold', pad=12)
        ax.set_ylim(0, 1.18); xs = S['NV' + kN]['density']['theta'] + S['V' + kV]['density']['theta']; ax.set_xlim(min(xs), max(xs))
        for s, k, col in [('NV', kN, NV), ('V', kV, VV)]:
            c = S[s + k]; x = np.array(c['density']['theta']); y = np.array(c['density']['dens'])
            ln, = ax.plot(x, y * 0, color=col, lw=2.4)
            vl = ax.axvline(c['theta_s'], color=col, lw=2, ls='--', alpha=0)
            tx = ax.text(c['theta_s'], 1.1 if s == 'NV' else 1.02, f" θs {it(c['theta_s'], 3)}", color=col, fontsize=ff(15), alpha=0, va='center')
            H_.append((ax, x, y, ln, col, vl, tx, c))
    legend_items(axs[2], [('senza vegetazione', dict(color=NV, lw=2.4)), ('vegetata', dict(color=VV, lw=2.4))], loc='upper left', bbox_to_anchor=(0.62, 1.0))
    fills = []
    def grow(p):
        while fills: fills.pop().remove()
        for ax, x, y, ln, col, *_ in H_:
            ln.set_ydata(y * p); fills.append(ax.fill_between(x, 0, y * p, color=col, alpha=0.13, lw=0))
    out.tween(fig, grow, 2.5)
    def thr(p):
        for ax, x, y, ln, col, vl, tx, c in H_: vl.set_alpha(p); tx.set_alpha(p)
    C = Comments(fig, [('METODO', 'Per ogni sensore: densità di θ orario su tutto il periodo, con lo stesso nucleo gaussiano (0,008 m³/m³). I massimi sono i livelli su cui θ si ferma.'),
                       ('METODO', 'Il livello più basso è lo stato secco estivo. La soglia θs è il minimo della densità fra questo e il primo livello umido: secco se θ < θs, umido se θ ≥ θs.'),
                       ('RISULTATO', f"Disboscato: un livello umido dominante ({it(S['NV30']['main_wet'], 3)} a 30 cm, {it(S['NV60']['main_wet'], 3)} a 60 cm), dove il suolo torna dopo ogni evento. Bosco: più livelli intermedi, nessuno dominante: sale a gradini, uno per evento grande.")],
                 x=150, y=745, width=1700, wrap=150, size=20, gap=10)
    C.reveal(out, fig, 0); C.reveal(out, fig, 1, read=1.0)
    out.tween(fig, thr, 0.8); out.hold(5.0); C.reveal(out, fig, 2)


def s_series(D, out, idx, N):
    ST = D['states']; S = ST['sensors']; step = ST['config']['series_step_h']
    t0 = dt.datetime.fromisoformat(ST['series_t0']); n = len(ST['series_rain'])
    t = np.array([t0 + dt.timedelta(hours=step * i) for i in range(n)])
    tn = matplotlib.dates.date2num(t)
    fig = base_fig(idx, N, 'effetto della vegetazione · ' + 'stati nel tempo', 'Quando il suolo passa da secco a umido, e viceversa')
    axr = ax_at(fig, 130, 175, 1100, 110); axs = [ax_at(fig, 130, 305 + j * 215, 1100, 185) for j in range(3)]
    style(axr, None, 'pioggia\n[mm/6 h]'); axr.set_ylim(80, 0); axr.set_xlim(tn[0], tn[-1]); axr.set_xticklabels([])
    rain = np.array(ST['series_rain']); segs = [[(tn[i], 0), (tn[i], rain[i])] for i in range(n) if rain[i] > 0]; ri = [i for i in range(n) if rain[i] > 0]
    lc = LineCollection([], colors=RAIN, linewidths=1.6); axr.add_collection(lc)
    pairs, labs = [('15', '15'), ('30', '35'), ('60', '60')], ['15 cm', '30/35 cm', '60 cm']
    L = []
    for j, (ax, (kN, kV)) in enumerate(zip(axs, pairs)):
        style(ax, None, f'{labs[j]}\nθ − θs'); ax.set_xlim(tn[0], tn[-1]); ax.axhline(0, color=FG, lw=1.1)
        ys = []
        for s, k, col in [('NV', kN, NV), ('V', kV, VV)]:
            c = S[s + k]; y = np.array([np.nan if v is None else v - c['theta_s'] for v in c['series']]); ys.append(y)
            ln, = ax.plot([], [], color=col, lw=1.5); L.append((ln, y))
        lo = np.nanmin(np.concatenate(ys)); hi = np.nanmax(np.concatenate(ys)); ax.set_ylim(lo - 0.01, hi + 0.01)
        ax.xaxis.set_major_locator(matplotlib.dates.MonthLocator(bymonth=[1, 3, 5, 7, 9, 11]))
        ax.xaxis.set_major_formatter(matplotlib.dates.DateFormatter('%m/%y'))
        if j < 2: ax.set_xticklabels([])
    legend_items(axs[0], [('senza vegetazione', dict(color=NV, lw=2)), ('vegetata', dict(color=VV, lw=2))], loc='upper left', ncol=2)
    def draw(p):
        m = max(1, int(p * n))
        for ln, y in L: ln.set_data(tn[:m], y[:m])
        lc.set_segments([segs[q] for q, i in enumerate(ri) if i < m])
    out.tween(fig, draw, 7.0)
    # transition markers
    marks = []
    for j, (ax, (kN, kV)) in enumerate(zip(axs, pairs)):
        for s, k, col in [('NV', kN, NV), ('V', kV, VV)]:
            for z in S[s + k]['transitions']:
                x = matplotlib.dates.date2num(dt.datetime.fromisoformat(z['t']))
                marks.append(ax.scatter([x], [0], marker='^' if z['to'] == 'umido' else 'v', s=110, color=col, edgecolor='white', linewidth=1, zorder=6, alpha=0))
    out.tween(fig, lambda p: [m.set_alpha(p) for m in marks], 0.6)
    def rew(s, k):
        z = [x for x in S[s + k]['transitions'] if x['to'] == 'umido' and '2025-09-01' <= x['t'] < '2026-03-01']; return z[-1]
    def dry(s, k, y): return [x for x in S[s + k]['transitions'] if x['to'] == 'secco' and x['t'].startswith(str(y))][0]
    def days(a, b): return round((dt.datetime.fromisoformat(b) - dt.datetime.fromisoformat(a)).total_seconds() / 86400)
    C = Comments(fig, [('METODO', 'Ogni curva è la distanza di θ dalla soglia del proprio sensore: sopra lo zero lo stato è umido. ▲ / ▼ = passaggio di stato che dura almeno 7 giorni.'),
                       ('RISULTATO', f"Autunno 2025, 15 cm: il disboscato diventa umido il {ddm(rew('NV', '15')['t'])} dopo {it(rew('NV', '15')['P_since_rewet_from_mm'])} mm di pioggia dal 1° settembre; il bosco il {ddm(rew('V', '15')['t'])}, dopo {it(rew('V', '15')['P_since_rewet_from_mm'])} mm."),
                       ('RISULTATO', f"Primavera, 60 cm: il bosco torna secco {days(dry('V', '60', 2025)['t'], dry('NV', '60', 2025)['t'])} giorni prima nel 2025 e {days(dry('V', '60', 2026)['t'], dry('NV', '60', 2026)['t'])} nel 2026. A 15 cm le date coincidono."),
                       ('RISULTATO', f"Da maggio a settembre il 60 cm del bosco è secco il {pc(S['V60']['dry_share']['mag–set'])} del tempo, quello del disboscato il {pc(S['NV60']['dry_share']['mag–set'])}.")],
                 size=20, wrap=45, gap=24)
    C.all(out, fig)


def s_storage(D, out, idx, N):
    SG = D['storage_gain']; ev = [e for e in D['events'] if e['dS_NV'] is not None and e['dS_V'] is not None]
    ev = sorted(ev, key=lambda e: e['d'])
    fig = base_fig(idx, N, 'effetto della vegetazione · ' + 'domanda 1', 'Entra meno acqua nel suolo del bosco?')
    ax = ax_at(fig, 130, 190, 1060, 760); style(ax, 'pioggia dell\'evento [mm]', 'aumento d\'invaso 0–75 cm [mm]')
    xmax = 10 * np.ceil(max(e['P'] for e in ev) / 10); ax.set_xlim(0, xmax); ax.set_ylim(-5, xmax)
    ax.plot([0, xmax], [0, xmax], color=MU, lw=1, ls=':'); ax.text(xmax * 0.6, xmax * 0.69, 'accumulata = pioggia', color=MU, fontsize=ff(14), ha='right')
    scN = ax.scatter([], [], s=90, color=NV, edgecolor='white', linewidth=1, zorder=4); scV = ax.scatter([], [], s=90, color=VV, edgecolor='white', linewidth=1, zorder=4)
    legend_items(ax, [('senza vegetazione', dict(color=NV, marker='o', ls='', ms=10)), ('vegetata', dict(color=VV, marker='o', ls='', ms=10))])
    def pts(p):
        m = int(round(p * len(ev)))
        scN.set_offsets(np.array([[e['P'], e['dS_NV']] for e in ev[:m]]).reshape(-1, 2)); scV.set_offsets(np.array([[e['P'], e['dS_V']] for e in ev[:m]]).reshape(-1, 2))
    out.tween(fig, pts, 4.0)
    fl = []
    for s, col in [('NV', NV), ('V', VV)]:
        f = SG['tutti']['fit'][s]; x0 = max(0, f['P0_mm'])
        l, = ax.plot([x0, x0], [0, 0], color=col, lw=2.6, ls='--'); fl.append((l, f, x0))
        ax.text(xmax * 0.98, f['intercept'] + f['slope'] * xmax * 0.98, f"  {it(f['slope'], 2)} · (P − {it(f['P0_mm'])})", color=col, fontsize=ff(16), ha='right', va='bottom')
    for l, f, x0 in fl: l.set_alpha(1)
    def fit(p):
        for l, f, x0 in fl: x1 = x0 + (xmax - x0) * p; l.set_data([x0, x1], [f['intercept'] + f['slope'] * x0, f['intercept'] + f['slope'] * x1])
    for t in ax.texts[1:]: t.set_alpha(0)
    C = Comments(fig, [('METODO', 'Per ogni evento: aumento massimo dell\'invaso 0–75 cm dall\'inizio della pioggia a 24 ore dopo la fine, contro la pioggia dell\'evento.'),
                       ('RISULTATO', f"L'invaso cresce del {pc(SG['tutti']['frac_NV'])} della pioggia senza vegetazione e del {pc(SG['tutti']['frac_V'])} nel bosco (ottobre–marzo {pc(SG['ott–mar']['frac_NV'])} contro {pc(SG['ott–mar']['frac_V'])})."),
                       ('RISULTATO', f"Retta sugli eventi: il bosco non accumula sotto circa {it(SG['tutti']['fit']['V']['P0_mm'])} mm per evento (disboscato {it(SG['tutti']['fit']['NV']['P0_mm'])} mm) e oltre trattiene circa metà ({it(SG['tutti']['fit']['V']['slope'], 2)} contro {it(SG['tutti']['fit']['NV']['slope'], 2)})."),
                       ('RISULTATO', f"La soglia è la firma di un serbatoio da riempire prima che l'acqua arrivi al suolo: chioma e lettiera. In {SG['tutti']['n_V_gain_lt_2mm']} eventi su {SG['tutti']['n']} il bosco guadagna meno di 2 mm.")])
    C.reveal(out, fig, 0); C.reveal(out, fig, 1)
    out.tween(fig, lambda p: (fit(p), [t.set_alpha(p) for t in ax.texts[1:]]), 1.5)
    C.reveal(out, fig, 2); C.reveal(out, fig, 3)


def s_onset(D, out, idx, N):
    pairs = [('15', '15'), ('30', '35'), ('60', '60')]; labs = ['15 cm', '30 / 35 cm', '60 cm']
    PR = {p['pair']: p for p in D['pairs'] if p['subset'] == 'tutti'}
    fig = base_fig(idx, N, 'effetto della vegetazione · ' + 'domanda 2', 'L\'acqua entra più tardi?')
    ax = ax_at(fig, 130, 200, 1060, 740); style(ax, None, 'pioggia dall\'inizio dell\'evento alla prima risposta [mm]')
    ax.set_xlim(-0.6, 2.6); ax.set_xticks([0, 1, 2]); ax.set_xticklabels(labs, fontsize=ff(18)); ax.grid(axis='x', visible=False)
    segs, ptsN, ptsV = [], [], []
    for j, (kN, kV) in enumerate(pairs):
        E = [e for e in D['events'] if e.get('NV' + kN) and e.get('V' + kV) and e['NV' + kN]['on_P'] is not None and e['V' + kV]['on_P'] is not None]
        for i, e in enumerate(E):
            dx = ((i % 5) - 2) * 0.03; a = (j - 0.2 + dx, e['NV' + kN]['on_P']); b = (j + 0.2 + dx, e['V' + kV]['on_P'])
            segs.append([a, b]); ptsN.append(a); ptsV.append(b)
        st = PR[f'{kN}/{kV}']
        ax.text(j, -0.06, f"rispondono {st['n_both'] + st['only_NV']} · {st['n_both'] + st['only_V']} su {st['n_events']}", transform=ax.get_xaxis_transform(), ha='center', va='top', fontsize=ff(15), color=MU)
    ymax = max(max(p[1] for p in ptsN), max(p[1] for p in ptsV)); ax.set_ylim(0, ymax * 1.08)
    lc = LineCollection([], colors=MU, linewidths=0.9, alpha=0.6); ax.add_collection(lc)
    sN = ax.scatter([], [], s=80, color=NV, edgecolor='white', linewidth=1, zorder=4); sV = ax.scatter([], [], s=80, color=VV, edgecolor='white', linewidth=1, zorder=4)
    legend_items(ax, [('senza vegetazione', dict(color=NV, marker='o', ls='', ms=10)), ('vegetata', dict(color=VV, marker='o', ls='', ms=10))])
    def draw(p):
        m = int(round(p * len(segs))); lc.set_segments(segs[:m])
        sN.set_offsets(np.array(ptsN[:m]).reshape(-1, 2)); sV.set_offsets(np.array(ptsV[:m]).reshape(-1, 2))
    out.tween(fig, draw, 3.5)
    meds = []
    for j, (kN, kV) in enumerate(pairs):
        st = PR[f'{kN}/{kV}']
        for v, off, col in [(st['Pon_NV_med'], -0.2, NV), (st['Pon_V_med'], 0.2, VV)]:
            meds.append(ax.plot([j + off - 0.13, j + off + 0.13], [v, v], color=col, lw=5, alpha=0, solid_capstyle='round')[0])
    p15 = PR['15/15']; p30 = PR['30/35']; p60 = PR['60/60']
    C = Comments(fig, [('METODO', 'Prima risposta = θ sale di almeno 0,005 m³/m³ sopra il valore prima della pioggia. Si conta la pioggia caduta fino a quel momento; linee = stesso evento.'),
                       ('RISULTATO', f"A 15 cm rispondono {p15['n_both'] + p15['only_NV']} eventi su {p15['n_events']} senza vegetazione, {p15['n_both']} nel bosco. Mai il bosco senza il disboscato."),
                       ('RISULTATO', f"Quando rispondono entrambi, il bosco ha bisogno di {it(p15['dPon_med'])} mm di pioggia in più a 15 cm (IC 95% {it(p15['dPon_ci'][0])}–{it(p15['dPon_ci'][1])}) e di {it(p15['dlag_h_med'])} ore in più; {it(p30['dPon_med'])} mm a 30/35 cm, {it(p60['dPon_med'])} mm a 60 cm."),
                       ('CAUTELA', 'Il ritardo è misurato sugli eventi in cui risponde anche il bosco, i più grandi: il ritardo medio reale è maggiore.')])
    C.reveal(out, fig, 0); out.tween(fig, lambda p: [m.set_alpha(p) for m in meds], 0.6)
    C.reveal(out, fig, 1); C.reveal(out, fig, 2); C.reveal(out, fig, 3)


def s_budget(D, out, idx, N):
    B = {b['season']: b for b in D['budget']}
    fig = base_fig(idx, N, 'effetto della vegetazione · domanda 3', 'Intercettazione o evapotraspirazione?')
    ax = ax_at(fig, 130, 200, 1060, 740); style(ax, None, 'variazione d\'invaso 0–75 cm [mm]')
    cats = [('giorni di pioggia\nott–mar', 'ott–mar', 'wet'), ('giorni asciutti\nott–mar', 'ott–mar', 'dry'), ('giorni di pioggia\napr–set', 'apr–set', 'wet'), ('giorni asciutti\napr–set', 'apr–set', 'dry')]
    vals = {s: [B[k]['gain' + s + '_wet_mm'] if w == 'wet' else -B[k]['loss' + s + '_dry_mm'] for _, k, w in cats] for s in ['NV', 'V']}
    x = np.arange(4); ym = max(abs(v) for s in vals for v in vals[s]) * 1.2; ax.set_ylim(-ym, ym); ax.axhline(0, color=FG, lw=1)
    ax.set_xticks(x); ax.set_xticklabels([c[0] for c in cats], fontsize=ff(16)); ax.grid(axis='x', visible=False)
    bars = {s: ax.bar(x + (-0.19 if s == 'NV' else 0.19), [0] * 4, width=0.36, color=NV if s == 'NV' else VV, edgecolor=BG, linewidth=2) for s in ['NV', 'V']}
    lab = {s: [ax.text(xx + (-0.19 if s == 'NV' else 0.19), 0, '', ha='center', fontsize=ff(16), color=FG) for xx in x] for s in ['NV', 'V']}
    legend_items(ax, [('senza vegetazione', dict(color=NV, lw=10)), ('vegetata', dict(color=VV, lw=10))], loc='upper right')
    def grow(p):
        for s in bars:
            for b, v, tl in zip(bars[s], vals[s], lab[s]):
                b.set_height(v * p); tl.set_position((tl.get_position()[0], v * p + (12 if v >= 0 else -12))); tl.set_va('bottom' if v >= 0 else 'top'); tl.set_text(f"{'+' if v > 0 else ''}{round(v * p)}")
    out.tween(fig, grow, 2.5)
    T = B['tutto']
    C = Comments(fig, [('METODO', f"Variazione giornaliera dell'invaso medio, separata in giorni di pioggia (≥ 1 mm) e giorni asciutti: {T['wet_days'] + T['dry_days']} giorni, {it(T['rain_mm'])} mm di pioggia."),
                       ('RISULTATO', f"Nei giorni di pioggia il suolo del bosco guadagna {it(T['gainNV_wet_mm'] - T['gainV_wet_mm'])} mm meno del disboscato ({it(T['gainV_wet_mm'])} contro {it(T['gainNV_wet_mm'])} mm)."),
                       ('RISULTATO', f"Nei giorni asciutti il bosco perde {it(T['lossV_dry_mm'])} mm, il disboscato {it(T['lossNV_dry_mm'])}: il suolo del bosco non perde di più, perde meno, perché ha meno acqua da perdere."),
                       ('RISULTATO', f"L'acqua che non entra nel bosco ({it(T['gainNV_wet_mm'] - T['gainV_wet_mm'])} mm) supera tutta quella che il suolo del bosco perde nei giorni asciutti ({it(T['lossV_dry_mm'])} mm).")])
    C.all(out, fig)


def s_loss(D, out, idx, N):
    fig = base_fig(idx, N, 'effetto della vegetazione · domanda 3', 'A parità di invaso, i due suoli si asciugano allo stesso modo')
    axs = [ax_at(fig, 130, 220, 500, 620), ax_at(fig, 720, 220, 500, 620)]
    style(axs[0], 'invaso 0–75 cm [mm]', 'perdita d\'invaso [mm/g]'); style(axs[1], 'invaso relativo (1°–99° percentile della parcella)', None)
    axs[0].set_title('a parità di invaso assoluto', loc='left', fontsize=ff(19), color=FG, fontweight='semibold', pad=12)
    axs[1].set_title('a parità di invaso relativo', loc='left', fontsize=ff(19), color=FG, fontweight='semibold', pad=12)
    L = []
    for ax, arr, key in [(axs[0], D['loss_abs'], 'S_mid'), (axs[1], D['loss_rel'], 'rel_mid')]:
        allx = [r[key] for r in arr]; ally = [r['loss_mm_d'] for r in arr]
        ax.set_xlim(min(allx) - (max(allx) - min(allx)) * 0.05, max(allx) * 1.03); ax.set_ylim(0, max(ally) * 1.12)
        for s, col in [('NV', NV), ('V', VV)]:
            for sea, ls in [('ott–mar', '-'), ('apr–set', '--')]:
                r = sorted([x for x in arr if x['site'] == s and x['season'] == sea], key=lambda z: z[key])
                l, = ax.plot([], [], color=col, ls=ls, lw=2.4, marker='o', ms=7, mec='white'); L.append((l, [z[key] for z in r], [z['loss_mm_d'] for z in r]))
    legend_items(axs[0], [('senza veg. ott–mar', dict(color=NV, lw=2.4)), ('senza veg. apr–set', dict(color=NV, lw=2.4, ls='--')),
                          ('vegetata ott–mar', dict(color=VV, lw=2.4)), ('vegetata apr–set', dict(color=VV, lw=2.4, ls='--'))], fontsize=ff(15))
    def draw(p):
        for l, x, y in L:
            m = max(1, int(np.ceil(p * len(x)))); l.set_data(x[:m], y[:m])
    out.tween(fig, draw, 3.0)
    la = lambda sea, s, v: [r for r in D['loss_abs'] if r['season'] == sea and r['site'] == s and abs(r['S_mid'] - v) < 1e-6][0]['loss_mm_d']
    lr = lambda sea, s, v: [r for r in D['loss_rel'] if r['season'] == sea and r['site'] == s and abs(r['rel_mid'] - v) < 1e-3]
    rr = [r for r in D['loss_rel'] if r['season'] == 'apr–set']; xs = sorted(set(round(r['rel_mid'], 4) for r in rr)); x44 = min(xs, key=lambda v: abs(v - 0.44))
    C = Comments(fig, [('METODO', 'Perdita giornaliera nei giorni asciutti e calmi, per classi di invaso: in mm (a sinistra) e come frazione dell\'escursione della propria parcella (a destra).'),
                       ('RISULTATO', f"A parità di invaso assoluto le velocità sono simili: a 130 mm {it(la('ott–mar', 'NV', 130), 2)} contro {it(la('ott–mar', 'V', 130), 2)} mm/g d'inverno, {it(la('apr–set', 'NV', 130), 2)} contro {it(la('apr–set', 'V', 130), 2)} d'estate."),
                       ('RISULTATO', f"A parità di invaso relativo il disboscato sembra perdere 2–3 volte di più ({it(lr('apr–set', 'NV', x44)[0]['loss_mm_d'], 2)} contro {it(lr('apr–set', 'V', x44)[0]['loss_mm_d'], 2)} mm/g d'estate a {it(x44, 2)}): a pari frazione ha più acqua."),
                       ('RISULTATO', 'Il bosco è più secco perché riceve meno acqua, non perché ne estrae di più dallo strato 0–75 cm.')], x=1290, wrap=44)
    C.all(out, fig)


def s_spring(D, out, idx, N):
    ST = D['states']; S = ST['sensors']; step = ST['config']['series_step_h']
    t0 = dt.datetime.fromisoformat(ST['series_t0']); n = len(ST['series_rain']); t = np.array([t0 + dt.timedelta(hours=step * i) for i in range(n)])
    fig = base_fig(idx, N, 'effetto della vegetazione · domanda 3', 'Dove si vede l\'evapotraspirazione del bosco')
    axu = ax_at(fig, 130, 215, 540, 650); style(axu, 'mese', 'prelievo diurno [mm/g], media ± e.s.')
    axu.set_title('prelievo diurno, 30/35 e 60 cm', loc='left', fontsize=ff(19), color=FG, fontweight='semibold', pad=12)
    months = [3, 4, 5, 6, 7, 8, 9, 10]; MON = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']
    axu.set_xticks(range(len(months))); axu.set_xticklabels([MON[m - 1] for m in months]); axu.set_xlim(-0.6, len(months) - 0.4); axu.axhline(0, color=FG, lw=1)
    ser = [('NV', '30', -0.27, 'o', True), ('NV', '60', -0.09, 'o', False), ('V', '35', 0.09, 'D', True), ('V', '60', 0.27, 'D', False)]
    E = []
    for s, k, off, mk, fill in ser:
        r = sorted([u for u in D['uptake'] if u['site'] == s and u['depth'] == k and u['month'] in months], key=lambda u: u['month'])
        col = NV if s == 'NV' else VV
        e = axu.errorbar([months.index(u['month']) + off for u in r], [u['mm_d'] for u in r], yerr=[u['sd'] / np.sqrt(u['n']) for u in r], fmt=mk, ms=9,
                         color=col, mfc=col if fill else BG, mec=col, mew=2, elinewidth=1.3, capsize=0, alpha=0)
        E.append(e)
    legend_items(axu, [('senza veg. 30 cm', dict(color=NV, marker='o', ls='', ms=9)), ('senza veg. 60 cm', dict(color=NV, marker='o', mfc=BG, mew=2, ls='', ms=9)),
                       ('vegetata 35 cm', dict(color=VV, marker='D', ls='', ms=9)), ('vegetata 60 cm', dict(color=VV, marker='D', mfc=BG, mew=2, ls='', ms=9))], fontsize=ff(14), loc='upper right')
    axs = [ax_at(fig, 830, 215 + j * 370, 400, 280) for j in range(2)]
    L = []
    for j, y in enumerate([2025, 2026]):
        ax = axs[j]; style(ax, None, '60 cm: θ − θs'); a = dt.datetime(y, 3, 1); b = dt.datetime(y, 7, 20)
        m = (t >= a) & (t <= b); tn = matplotlib.dates.date2num(t[m]); ax.set_xlim(tn[0], tn[-1]); ax.axhline(0, color=FG, lw=1.1)
        ax.set_title(f'primavera {y}', loc='left', fontsize=ff(17), color=FG, fontweight='semibold', pad=8)
        ax.xaxis.set_major_locator(matplotlib.dates.MonthLocator()); ax.xaxis.set_major_formatter(matplotlib.ticker.FuncFormatter(lambda v, pos: MON[matplotlib.dates.num2date(v).month - 1]))
        ax.set_xticklabels([]) if False else None
        ys = []
        for s, col in [('NV', NV), ('V', VV)]:
            c = S[s + '60']; yy = np.array([np.nan if v is None else v - c['theta_s'] for v in np.array(c['series'], dtype=object)[m]], float); ys.append(yy)
            l, = ax.plot([], [], color=col, lw=2); L.append((l, tn, yy))
            z = [x for x in c['transitions'] if x['to'] == 'secco' and x['t'].startswith(str(y))][0]
            ax.scatter([matplotlib.dates.date2num(dt.datetime.fromisoformat(z['t']))], [0], marker='v', s=140, color=col, edgecolor='white', zorder=6)
            ax.annotate(ddm(z['t']), (matplotlib.dates.date2num(dt.datetime.fromisoformat(z['t'])), 0), xytext=(0, 14) if s == 'V' else (10, 8), textcoords='offset points', ha='center' if s == 'V' else 'left', color=col, fontsize=ff(15), fontweight='semibold')
        lo, hi = np.nanmin(np.concatenate(ys)), np.nanmax(np.concatenate(ys)); ax.set_ylim(lo - 0.015, hi + 0.015)
    for ax in axs:
        for c_ in ax.collections: c_.set_alpha(0)
        for tx in ax.texts: tx.set_alpha(0)
    def draw(p):
        for l, tn, yy in L: m = max(1, int(p * len(tn))); l.set_data(tn[:m], yy[:m])
    def show_e(p):
        for e in E:
            for a in [e.lines[0]] + list(e.lines[2]): a.set_alpha(p)
    out.tween(fig, show_e, 1.2)
    up = lambda s, k, mo: [u for u in D['uptake'] if u['site'] == s and u['depth'] == k and u['month'] == mo][0]['mm_d']
    C = Comments(fig, [('METODO', 'Prelievo diurno = perdita fra le 9 e le 19 meno quella attesa dal tasso notturno, corretta per la temperatura. 15 cm escluso (artefatto termico).'),
                       ('RISULTATO', f"Nel bosco il prelievo si vede a marzo–aprile ({it(up('V', '35', 3), 2)} mm/g a 35 cm a marzo) e poi si spegne: il suolo è già secco. Nel disboscato è anche maggiore ({it(up('NV', '30', 4), 2)} mm/g ad aprile a 30 cm)."),
                       ('RISULTATO', 'Il segnale netto è a 60 cm: il bosco entra nello stato secco settimane prima del disboscato, in tutti e due gli anni. È il prelievo delle radici profonde.')], x=1290, wrap=44)
    C.reveal(out, fig, 0); C.reveal(out, fig, 1)
    out.tween(fig, draw, 3.0)
    out.tween(fig, lambda p: [c_.set_alpha(p) for ax in axs for c_ in ax.collections] + [tx.set_alpha(p) for ax in axs for tx in ax.texts], 0.6)
    C.reveal(out, fig, 2)


def s_range(D, out, idx, N):
    R = D['ranges']; pairs = ['15/15', '30/35', '60/60']; labs = ['15 cm', '30 / 35 cm', '60 cm']
    fig = base_fig(idx, N, 'effetto della vegetazione · ' + 'domanda 4', 'Senza vegetazione l\'escursione di θ è maggiore?')
    ax = ax_at(fig, 130, 200, 1060, 740); style(ax, None, 'θ [m³/m³]'); ax.set_xlim(-0.6, 2.6); ax.set_xticks([0, 1, 2]); ax.set_xticklabels(labs, fontsize=ff(18)); ax.grid(axis='x', visible=False)
    q = {(r['pair'], r['site']): r for r in R}
    ax.set_ylim(min(r['q'][0] for r in R if r['pair'] in pairs) - 0.02, max(r['q'][6] for r in R if r['pair'] in pairs) + 0.02)
    G = []
    for j, pr in enumerate(pairs):
        for s, off, col in [('NV', -0.19, NV), ('V', 0.19, VV)]:
            r = q[(pr, s)]['q']; G.append((j + off, r, col,
                ax.plot([], [], color=col, lw=2)[0], ax.add_patch(plt.Rectangle((j + off - 0.13, r[3]), 0.26, 0, color=col, alpha=0.25, lw=0)),
                ax.plot([j + off - 0.13, j + off + 0.13], [r[3], r[3]], color=col, lw=3.5)[0]))
    legend_items(ax, [('senza vegetazione', dict(color=NV, lw=8, alpha=0.6)), ('vegetata', dict(color=VV, lw=8, alpha=0.6))], loc='upper left')
    def grow(p):
        for x, r, col, wl, box, med in G:
            lo = r[3] - (r[3] - r[0]) * p; hi = r[3] + (r[6] - r[3]) * p; wl.set_data([x, x], [lo, hi])
            b0 = r[3] - (r[3] - r[2]) * p; b1 = r[3] + (r[4] - r[3]) * p; box.set_y(b0); box.set_height(b1 - b0)
    out.tween(fig, grow, 2.5)
    g = lambda pr, s: q[(pr, s)]
    sN, sV = q[('invaso 0–75 cm', 'NV')], q[('invaso 0–75 cm', 'V')]
    C = Comments(fig, [('METODO', 'θ orario sulle ore in cui entrambi i sensori della coppia hanno dati. Scatola: 25°–75° percentile; linea: dal 1° al 99°.'),
                       ('RISULTATO', f"Escursione 1°–99°: {it(g('15/15', 'NV')['range_99_01'], 3)} contro {it(g('15/15', 'V')['range_99_01'], 3)} a 15 cm, {it(g('30/35', 'NV')['range_99_01'], 3)} contro {it(g('30/35', 'V')['range_99_01'], 3)} a 30/35 cm; invaso {it(sN['range_99_01'])} contro {it(sV['range_99_01'])} mm."),
                       ('RISULTATO', f"Il minimo estivo coincide a 15 e 30/35 cm ({it(g('15/15', 'NV')['q'][0], 3)} e {it(g('15/15', 'V')['q'][0], 3)}): la differenza è sul lato umido, cioè nell'acqua che entra."),
                       ('CAUTELA', f"A 60 cm il bosco è più secco anche al minimo ({it(g('60/60', 'V')['q'][0], 3)} contro {it(g('60/60', 'NV')['q'][0], 3)}): prelievo profondo, ma in parte anche un terreno diverso.")])
    C.all(out, fig)


def s_state_resp(D, out, idx, N):
    ST = D['states']; S = ST['sensors']; pairs = [('15', '15'), ('30', '35'), ('60', '60')]; labs = ['15 cm', '30 / 35 cm', '60 cm']
    fig = base_fig(idx, N, 'effetto della vegetazione · ' + 'risposta e stato iniziale', 'Partendo secco o umido: quanti eventi rispondono, con quanta pioggia')
    axs = [ax_at(fig, 130, 220, 520, 600), ax_at(fig, 730, 220, 520, 600)]
    cell = lambda s, k, st, tg: [c for c in [r for r in S[s + k]['matrix'] if r['state'] == st][0]['cells'] if c['target'] == tg][0]
    BARS = []
    for ax, st in zip(axs, ['secco', 'umido']):
        style(ax, None, '% di eventi con prima risposta' if st == 'secco' else None); ax.set_ylim(0, 118); ax.set_xticks([0, 1, 2]); ax.set_xticklabels(labs, fontsize=ff(16)); ax.grid(axis='x', visible=False)
        ax.set_title(f'parte {st}', loc='left', fontsize=ff(20), color=FG, fontweight='semibold', pad=12)
        for j, (kN, kV) in enumerate(pairs):
            for s, k, off, col in [('NV', kN, -0.19, NV), ('V', kV, 0.19, VV)]:
                c = cell(s, k, st, 'prima risposta'); v = 100 * c['frac'] if c['frac'] is not None else 0
                b = ax.bar([j + off], [0], width=0.36, color=col, edgecolor=BG, linewidth=2)[0]
                tl = ax.text(j + off, 0, '', ha='center', va='bottom', fontsize=ff(14), color=FG)
                pl = ax.text(j + off, 0, '', ha='center', va='bottom', fontsize=ff(13), color=MU)
                BARS.append((b, v, tl, pl, c))
    legend_items(axs[1], [('senza vegetazione', dict(color=NV, lw=10)), ('vegetata', dict(color=VV, lw=10))], loc='upper right')
    def grow(p):
        for b, v, tl, pl, c in BARS:
            b.set_height(v * p); tl.set_position((b.get_x() + b.get_width() / 2, v * p + 2)); tl.set_text(f"{c['n_hit']}/{c['n_cand']}" if p > 0.95 else '')
    out.tween(fig, grow, 2.5)
    def mm(p):
        for b, v, tl, pl, c in BARS:
            pl.set_position((b.get_x() + b.get_width() / 2, v + 7)); pl.set_text(f"{it(c['P_med'])} mm" if c['P_med'] is not None else ''); pl.set_alpha(p)
    PU = [p['paired']['umido/umido'] for p in ST['pairs']]; PS = [p['paired']['secco/secco'] for p in ST['pairs']]
    J = [p['joint'] for p in ST['pairs']]
    same = [J[j].get('secco/secco', 0) + J[j].get('umido/umido', 0) for j in range(3)]; ns = [p['n'] for p in ST['pairs']]
    C = Comments(fig, [('METODO', f"Stato all'inizio dell'evento: secco se θ < θs del sensore. Le due parcelle partono nello stesso stato in {same[0]}, {same[1]} e {same[2]} eventi su {ns[0]}, {ns[1]}, {ns[2]}: il confronto è appaiato."),
                       ('RISULTATO', f"Partendo umidi, a 15 cm rispondono {PU[0]['resp_NV']} eventi su {PU[0]['n']} senza vegetazione e {PU[0]['resp_V']} nel bosco, che ha bisogno di {it(PU[0]['dP_med'])} mm in più (in {PU[0]['n_V_more']} su {PU[0]['n_both']}); {it(PU[1]['dP_med'])} mm a 30/35 cm."),
                       ('RISULTATO', f"Partendo secchi, a 15 cm il disboscato risponde in {PS[0]['resp_NV']} eventi su {PS[0]['n']}, il bosco in {PS[0]['resp_V']}. In profondità arriva poco in entrambe: lo stato secco si supera solo con piogge grandi."),
                       ('CAUTELA', 'Sopra le barre: eventi che rispondono / eventi; in grigio la pioggia mediana alla risposta. Con 1–3 eventi la mediana è solo indicativa.')], x=1310, wrap=42)
    C.reveal(out, fig, 0); C.reveal(out, fig, 1); C.reveal(out, fig, 2)
    out.tween(fig, mm, 0.6); C.reveal(out, fig, 3)


def s_model(D, out, idx, N):
    M = D['model']; summ = M['summary']; mo = M['obs']
    fig = base_fig(idx, N, 'effetto della vegetazione · esperimento numerico', 'Solo intercettazione: stesso suolo, stessa pioggia, con e senza chioma')
    axs = [ax_at(fig, 130, 220, 510, 600), ax_at(fig, 730, 220, 510, 600)]
    style(axs[0], 'capacità del serbatoio di chioma C [mm]', 'acqua accumulata [% di quella con C = 0]'); style(axs[1], 'capacità del serbatoio di chioma C [mm]', 'pioggia in più per la risposta a 15 cm [mm]')
    xs = [r['C'] for r in summ]; xm = max(xs)
    for ax in axs: ax.set_xlim(-1, xm + 1)
    axs[0].set_ylim(0, 105); axs[1].set_ylim(0, max(mo['dPon15']['ci'][1], max(r['dPg_on15_med'] or 0 for r in summ)) * 1.15)
    axs[0].plot([0, xm], [100 * mo['ratio']] * 2, color=FG, ls='--', lw=1.6); axs[0].text(xm, 100 * mo['ratio'] + 2, 'misurato: bosco / disboscato', ha='right', color=FG, fontsize=ff(15))
    axs[1].fill_between([0, xm], mo['dPon15']['ci'][0], mo['dPon15']['ci'][1], color=MU, alpha=0.16, lw=0)
    axs[1].plot([0, xm], [mo['dPon15']['med']] * 2, color=FG, ls='--', lw=1.6); axs[1].text(xm, mo['dPon15']['med'] + 0.8, 'misurato (con IC 95%)', ha='right', color=FG, fontsize=ff(15))
    l1, = axs[0].plot([], [], color=VV, lw=3, marker='o', ms=9, mec='white'); l2, = axs[1].plot([], [], color=VV, lw=3, marker='o', ms=9, mec='white')
    y1 = [100 * r['ratio'] for r in summ]; y2 = [0 if r['C'] == 0 else r['dPg_on15_med'] for r in summ]
    def draw(p):
        m = max(1, int(np.ceil(p * len(xs)))); l1.set_data(xs[:m], y1[:m]); l2.set_data(xs[:m], y2[:m])
    m15 = [r for r in summ if r['C'] == 15][0]; m20 = [r for r in summ if r['C'] == 20][0]
    C = Comments(fig, [('METODO', f"Modello di Richards 1D con il terreno del disboscato calibrato sugli eventi (J {it(M['M7']['Jcal'], 2)} in calibrazione, {it(M['M7']['Jval'], 2)} in validazione). Stesso stato iniziale; pioggia lorda oppure pioggia dopo un serbatoio di chioma di capacità C."),
                       ('RISULTATO', f"C = 15–20 mm riproduce il ritardo a 15 cm ({it(m15['dPg_on15_med'])}–{it(m20['dPg_on15_med'])} mm contro {it(mo['dPon15']['med'])} misurati) e il numero di eventi con risposta a 30 e 60 cm ({m15['resp']['30']} e {m15['resp']['60']} contro {mo['resp']['V35']} e {mo['resp']['V60']})."),
                       ('RISULTATO', f"Spiega il {round(100 * (1 - m15['ratio']) / (1 - mo['ratio']))}–{pc((1 - m20['ratio']) / (1 - mo['ratio']))} della differenza di acqua accumulata. Il resto: terreno diverso, prelievo delle radici, acqua che scende lungo tronchi e radici lontano dai sensori.")], x=1310, wrap=42)
    C.reveal(out, fig, 0); out.tween(fig, draw, 2.5); C.reveal(out, fig, 1); C.reveal(out, fig, 2)


def s_syn(D, out, idx, N):
    M = D['model']; syn = M['synthetic']; Cex = M['C_example']; states = list(dict.fromkeys(r['state'] for r in syn)); sw = [s for s in states if s.startswith('umido')][0]; sd = [s for s in states if s.startswith('secco')][0]
    fig = base_fig(idx, N, 'effetto della vegetazione · esperimento numerico', 'Pioggia intensa: quanto conta la chioma')
    ax = ax_at(fig, 130, 210, 1000, 720); style(ax, 'intensità della pioggia [mm/h]', 'ore per arrivare vicino alla saturazione (θ*)')
    Is = sorted(set(r['I'] for r in syn)); ax.set_xscale('log'); ax.set_yscale('log'); ax.set_xticks(Is); ax.set_xticklabels([str(i) for i in Is]); ax.minorticks_off()
    ax.set_yticks([1, 2, 5, 10, 20, 50, 100]); ax.set_yticklabels(['1', '2', '5', '10', '20', '50', '100']); ax.set_xlim(0.85, 12); ax.set_ylim(0.8, 150)
    L = []
    for j, k in enumerate(['15', '30', '60']):
        for C_, ls, mf in [(0, '-', None), (Cex, '--', BG)]:
            y = [[r for r in syn if r['state'] == sw and r['I'] == I and r['C'] == C_][0][k]['sat_h'] for I in Is]
            l, = ax.plot([], [], color=DR[j], ls=ls, lw=2.6, marker='o', ms=9, mfc=mf or DR[j], mec=DR[j], mew=2); L.append((l, Is, y))
    legend_items(ax, [('15 cm', dict(color=DR[0], lw=2.6)), ('30 cm', dict(color=DR[1], lw=2.6)), ('60 cm', dict(color=DR[2], lw=2.6)),
                      ('senza chioma', dict(color=MU, lw=2.4)), (f'con chioma {Cex} mm', dict(color=MU, lw=2.4, ls='--'))], loc='upper right', fontsize=ff(15))
    def draw(p):
        for l, x, y in L: m = max(1, int(np.ceil(p * len(x)))); l.set_data(x[:m], y[:m])
    g = lambda st, I, C_, k: [r for r in syn if r['state'] == st and r['I'] == I and r['C'] == C_][0][k]['sat_h']
    d2 = [g(sw, 2, Cex, k) - g(sw, 2, 0, k) for k in ['15', '30', '60']]; d10 = [g(sw, 10, Cex, k) - g(sw, 10, 0, k) for k in ['15', '30', '60']]
    C = Comments(fig, [('METODO', f"Stesso modello, pioggia costante da 1 a 10 mm/h, partendo dallo stato umido misurato il {sw.split(', ')[1]}. Si contano le ore per arrivare a θ*, la soglia di quasi saturazione del sensore."),
                       ('RISULTATO', f"Con 2 mm/h la chioma ritarda di {min(d2)}–{max(d2)} ore; con 10 mm/h solo di {min(d10)}–{max(d10)} ore: il serbatoio si riempie presto."),
                       ('RISULTATO', f"Partendo dallo stato secco ({sd.split(', ')[1]}) con 2 mm/h servono {g(sd, 2, 0, '15')}, {g(sd, 2, 0, '30')} e {g(sd, 2, 0, '60')} ore invece di {g(sw, 2, 0, '15')}, {g(sw, 2, 0, '30')} e {g(sw, 2, 0, '60')}: con le piogge intense conta lo stato iniziale, che nel bosco è più secco per l'intercettazione accumulata.")], x=1250, wrap=46)
    C.reveal(out, fig, 0); out.tween(fig, draw, 2.5); C.reveal(out, fig, 1); C.reveal(out, fig, 2)


def s_end(D, out, idx, N):
    SG = D['storage_gain']; S = D['states']['sensors']; PR = {p['pair']: p for p in D['pairs'] if p['subset'] == 'tutti'}
    def rew(s, k):
        z = [x for x in S[s + k]['transitions'] if x['to'] == 'umido' and '2025-09-01' <= x['t'] < '2026-03-01']; return z[-1]
    fig = base_fig(idx, N, 'sintesi', 'Cosa cambia il bosco nel contenuto d\'acqua del suolo')
    items = [('Stesso terreno, stato idrico diverso', 'in saturazione efficace gli stessi strati seguono la stessa curva principale di drying nelle due parcelle: le differenze stanno nei flussi d\'acqua, non nella ritenzione.'),
             ('Entra meno acqua', f"l'invaso cresce del {pc(SG['tutti']['frac_V'])} della pioggia nel bosco contro l'{pc(SG['tutti']['frac_NV'])} senza vegetazione; sotto circa {it(SG['tutti']['fit']['V']['P0_mm'])} mm per evento il bosco non accumula."),
             ('Entra più tardi', f"a 15 cm servono {it(PR['15/15']['dPon_med'])} mm di pioggia in più per la prima risposta: è l'acqua trattenuta da chioma e lettiera."),
             ('L\'intercettazione domina', 'a parità di invaso il suolo del bosco perde acqua alla stessa velocità del disboscato; il modello con la sola chioma (15–20 mm) spiega il ritardo e circa due terzi della differenza.'),
             ('L\'evapotraspirazione si vede in profondità', 'a 60 cm il bosco torna secco 4–5 settimane prima, in primavera: prelievo delle radici profonde.'),
             ('Stati e soglie', f"in autunno il bosco esce dallo stato secco con {it(rew('V', '15')['P_since_rewet_from_mm'])} mm contro {it(rew('NV', '15')['P_since_rewet_from_mm'])} a 15 cm; con le piogge intense la chioma ritarda poco: conta lo stato iniziale."),
             ('Stabilità', 'la suzione si annulla spesso a 30 e 60 cm senza vegetazione e quasi mai nel bosco: l\'effetto del bosco sulla stabilità è in profondità, non in superficie.')]
    arts = []
    for i, (h, txt) in enumerate(items):
        y = 180 + i * 112
        a = fig.text(110 / W, 1 - y / H, f'{i + 1}', fontsize=ff(44), color=LN, fontweight='bold', va='top', alpha=0)
        b = fig.text(190 / W, 1 - (y + 2) / H, h, fontsize=ff(24), color=FG, fontweight='bold', va='top', alpha=0)
        c = fig.text(190 / W, 1 - (y + 38) / H, textwrap.fill(txt, 135), fontsize=ff(19), color=FG, va='top', linespacing=1.35, alpha=0)
        arts.append((a, b, c))
    f2 = fig.text(110 / W, 62 / H, 'Dashboard, dati e codice: angelounisa.github.io/swcc-salerno/v2  ·  scheda «Effetto della vegetazione»', fontsize=ff(19), color=MU, alpha=0)
    out.frame(fig)
    for a, b, c in arts:
        out.tween(fig, lambda p, a=a, b=b, c=c: (a.set_alpha(p), b.set_alpha(p), c.set_alpha(p)), 0.5)
        out.hold(max(4.0, len(c.get_text().split()) / 3.0 + 1.5))
    out.tween(fig, lambda p: f2.set_alpha(p), 0.5); out.hold(4.0)


SHOTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shots')
CHAPTERS = ['Dati e procedura', 'Curve di ritenzione', 'Confronto dalle misure', 'Modello numerico', 'Effetto della vegetazione', 'Sintesi']


def compose(names, direction):
    ims = [Image.open(os.path.join(SHOTS, n + '.png')).convert('RGB') for n in names]
    if len(ims) == 1: return ims[0]
    gap = 36
    if direction == 'h':
        h = max(i.height for i in ims); ims = [i if i.height == h else i.resize((round(i.width * h / i.height), h), Image.LANCZOS) for i in ims]
        c = Image.new('RGB', (sum(i.width for i in ims) + gap * (len(ims) - 1), h), BG); x = 0
        for i in ims: c.paste(i, (x, 0)); x += i.width + gap
    else:
        w = max(i.width for i in ims); ims = [i if i.width == w else i.resize((w, round(i.height * w / i.width)), Image.LANCZOS) for i in ims]
        c = Image.new('RGB', (w, sum(i.height for i in ims) + gap * (len(ims) - 1)), BG); y = 0
        for i in ims: c.paste(i, (0, y)); y += i.height + gap
    return c


def s_image(D, out, idx, N, chapter=None, title=None, names=None, items=None, direction='h'):
    """a dashboard chart (screenshot of its card) revealed left to right, with comments"""
    fig = base_fig(idx, N, chapter, title)
    img = compose(names, direction); wide = img.width / img.height > 2.1
    bx, by, bw, bh = (80, 172, 1760, 540) if wide else (80, 172, 1170, 830)
    sc = min(bw / img.width, bh / img.height); w, h = int(img.width * sc), int(img.height * sc)
    arr = np.asarray(img.resize((w, h), Image.LANCZOS))
    x0 = bx + (bw - w) // 2 if wide else bx
    fi = fig.figimage(arr, xo=x0, yo=H - by - h, origin='upper', zorder=1)
    clip = matplotlib.patches.Rectangle((x0, H - by - h), 0, h, transform=matplotlib.transforms.IdentityTransform())
    def wipe(p): clip.set_width(max(1, w * p)); fi.set_clip_path(clip)
    wipe(0); out.frame(fig); out.tween(fig, wipe, 1.6)
    if wide: C = Comments(fig, items, y=by + h + 34, size=20, gap=18, cols=[(80, 78), (990, 78)])
    else:
        cx = min(1300, x0 + w + 70); C = Comments(fig, items, x=cx, wrap=int((W - 80 - cx) / 12.3))
    C.all(out, fig)


def s_chapter(D, out, idx, N, num=None):
    fig = plt.figure(figsize=(W / 100, H / 100), dpi=100)
    a = fig.text(120 / W, 1 - 420 / H, f'{num + 1}', fontsize=ff(150), color=LN, fontweight='bold', va='baseline', alpha=0)
    b = fig.text(120 / W, 1 - 540 / H, CHAPTERS[num], fontsize=ff(64), color=FG, fontweight='bold', va='baseline', alpha=0)
    c = fig.text(120 / W, 1 - 610 / H, CHAPTER_SUB[num], fontsize=ff(26), color=MU, va='baseline', alpha=0)
    progress(fig, idx, N)
    out.tween(fig, lambda p: (a.set_alpha(p), b.set_alpha(p), c.set_alpha(p)), 0.8); out.hold(2.6)


CHAPTER_SUB = ['', 'schede delle due parcelle: rami di essiccamento e imbibizione, isteresi, curve principali', 'suzione, θ, eventi, perdite, temperatura, meccanismi e stabilità calcolati dai dati',
               'Richards 1D su pendio indefinito: calibrazione, verifica, analisi a eventi', 'intercettazione, evapotraspirazione, stati secco e umido, esperimento numerico', '']

M_ = 'METODO'; R_ = 'RISULTATO'; K_ = 'CAUTELA'
DASH = {
 'ret1': dict(chapter='curve di ritenzione', title='Rami di essiccamento e di imbibizione · senza vegetazione, 30 cm', names=['nv_dry30', 'nv_wet30'], items=[
    (M_, 'Medie orarie. Un\'ora è di drying se in 24 ore θ cala e la suzione cresce, di wetting se succede il contrario; le altre sono escluse dal fit.'),
    (M_, 'Curva di van Genuchten sulle mediane per classi di 0,1 decadi di suzione; intervalli da bootstrap a blocchi mensili. Le ore fuori equilibrio (sensore di suzione in ritardo) sono escluse dal wetting.'),
    (R_, 'Drying: 1/α = 13,8 kPa, n = 1,80. Wetting: 1/α = 11,1 kPa, n = 1,52. Il wetting si basa su 921 ore contro 7949 del drying: è meno affidabile.')]),
 'ret2': dict(chapter='curve di ritenzione', title='Isteresi: piccola, e a tratti non fisica', names=['nv_cmp30', 'v_cmp35'], items=[
    (M_, 'Differenza fra le curve medie dei due rami nel campo di suzione comune (fascia grigia); a sinistra senza vegetazione 30 cm, a destra vegetata 35 cm.'),
    (R_, 'A 15 cm l\'isteresi è sotto 0,01 m³/m³. A 30 cm, fra 30 e 100 kPa, il wetting sta sopra il drying: isteresi inversa, impossibile all\'equilibrio, quindi un artefatto.'),
    (K_, 'Ogni ciclo parte da uno stato diverso: i fit dei rami sono curve medie, non curve di stato. Come proprietà del terreno si usa la curva principale di drying.')]),
 'ret3': dict(chapter='curve di ritenzione', title='La serie di θ classificata per rami', names=['nv_ts30'], items=[
    (M_, 'Ogni ora di θ a 30 cm senza vegetazione è colorata secondo il ramo: essiccamento, imbibizione o indeterminata.'),
    (R_, 'L\'essiccamento occupa la maggior parte del periodo; l\'imbibizione è concentrata in fronti di poche ore all\'inizio degli eventi: da qui la minore affidabilità delle curve di wetting.')]),
 'ret4': dict(chapter='curve di ritenzione', title='Stesso terreno, stato idrico diverso', names=['seA1', 'seA2'], items=[
    (M_, 'Inviluppo superiore dei punti di essiccamento di ogni sensore in saturazione efficace; una curva di van Genuchten comune per ogni strato.'),
    (R_, 'Gli stessi strati seguono la stessa curva nelle due parcelle: A1 con 1/α = 7,5 kPa e n = 1,43; A2 con 1/α = 11,4 kPa e n = 1,55.'),
    (R_, 'Le differenze fra le parcelle non stanno nella ritenzione del terreno ma nei flussi: quanta acqua entra, quanta esce e da dove.'),
    (K_, 'Il 60 cm senza vegetazione ha una forma diversa dalla curva comune di A2 (scarto in Se 0,064 contro 0,007 con il fit proprio).')]),
 'ret5': dict(chapter='curve di ritenzione', title='Conducibilità dal drenaggio notturno', names=['k'], items=[
    (M_, 'Perdita d\'invaso nelle notti senza pioggia divisa per il gradiente misurato, pendio indefinito a 28°; vale solo vicino alla saturazione.'),
    (R_, 'K a 10–40 kPa: 0,0012 e 0,0045 cm/h senza vegetazione (piani a 22,5 e 45 cm), 0,0006 e 0,0047 cm/h nel bosco (25 e 47,5 cm).'),
    (R_, 'In campo K cala con la suzione molto meno di quanto prevede Mualem: pendenze 0,05–0,62 invece di 1.'),
    (K_, 'Flusso laterale o in macropori e gradiente da tre sole profondità: è un ordine di grandezza, non una curva K(s).')]),
 'cmp1': dict(chapter='confronto dalle misure', title='Diciotto mesi appaiati: pioggia, θ e suzione', names=['pair'], items=[
    (M_, 'Sensori confrontati a coppie (15/15, 30/35, 60/60 cm); pioggia giornaliera in campo aperto, uguale per le due parcelle.'),
    (R_, 'Da ottobre ad aprile la vegetata ha suzione più alta a tutte le profondità: a 60 cm in ogni ora, a 30/35 cm nell\'86% delle ore, a 15 cm nel 62%.'),
    (R_, 'D\'estate in superficie si inverte: suzione mediana a 15 cm 665 kPa senza vegetazione, 522 nel bosco ombreggiato. In profondità resta più secco il bosco: 589 contro 321 kPa a 60 cm.')]),
 'cmp2': dict(chapter='confronto dalle misure', title='Quanto tempo a quale suzione', names=['dur'], items=[
    (M_, 'Curve di durata: percentuale del tempo in cui ogni valore di suzione è superato, sulle ore con dati in entrambi i sensori della coppia.'),
    (R_, 'Da ottobre ad aprile il tempo sotto 10 kPa, la condizione più vicina alla saturazione, è 36% contro 18% a 15 cm, 22% contro 9,4% a 30/35 cm, 20% contro 7,4% a 60 cm.')]),
 'cmp3': dict(chapter='confronto dalle misure', title='La risposta di θ a ogni evento di pioggia', names=['ev'], items=[
    (M_, '42 eventi da almeno 7,5 mm: aumento di θ entro 24 ore dalla fine dell\'evento contro la pioggia cumulata.'),
    (R_, 'A 15 cm rispondono 39 eventi su 42 senza vegetazione e 15 su 38 nel bosco; pioggia più piccola con risposta 8 contro 18 mm, ritardo mediano 8 contro 18 ore. A 60 cm 16 contro 12 eventi, stessa soglia di 33 mm.')]),
 'cmp4': dict(chapter='confronto dalle misure', title='Suzione minima e acqua accumulata negli eventi', names=['smin', 'inf'], items=[
    (R_, 'La suzione minima raggiunta nell\'evento è più alta nel bosco in 41 eventi su 41 a 60 cm, in 40 su 41 a 30/35 cm, in 27 su 38 a 15 cm.'),
    (R_, 'Nei primi 75 cm resta il 78% della pioggia senza vegetazione e il 24% nel bosco; da maggio a settembre il 55% contro il 7%.'),
    (K_, 'L\'accumulo è un limite inferiore dell\'infiltrazione: non conta l\'acqua che supera i 75 cm.')]),
 'cmp5': dict(chapter='confronto dalle misure', title='Invaso e perdite nei periodi senza pioggia', names=['sto', 'loss'], items=[
    (M_, 'Invaso 0–75 cm; perdita nei periodi di almeno 120 ore senza pioggia, escluse le prime 48: evapotraspirazione più drenaggio, non separabili dai soli dati.'),
    (R_, 'Invaso minimo · medio · massimo: 100 · 152 · 285 mm senza vegetazione, 82 · 114 · 216 mm nel bosco.'),
    (R_, 'Nei 27 periodi asciutti il disboscato perde 211 mm, il bosco 115: parte da un invaso più alto, quindi ha più acqua da perdere.')]),
 'cmp6': dict(chapter='confronto dalle misure', title='Direzione del flusso verticale', names=['gr'], items=[
    (M_, 'Segno del gradiente di carico totale fra due sensori: dice se la componente verticale del flusso è verso il basso o verso l\'alto.'),
    (R_, 'Ore con flusso verso il basso: 56% e 43% senza vegetazione (15–30 e 30–60 cm), 64% e 49% nel bosco.'),
    (K_, 'Con suzioni molto alte e tre sole profondità il valore del gradiente è incerto; conta solo il segno.')]),
 'cmp7': dict(chapter='confronto dalle misure', title='Temperatura del suolo e dell\'aria', names=['temp'], items=[
    (R_, 'A luglio 2025 a 15 cm il suolo del bosco è in media 22,6 °C contro 32,2 °C, con escursione giornaliera 0,9 contro 8,7 °C: la chioma quasi annulla il ciclo termico.'),
    (R_, 'L\'aria a 40 cm dal suolo è in media 2,0 °C più fresca sotto chioma (marzo–settembre 2025). In estate il bosco protegge la superficie dall\'evaporazione.')]),
 'cmp8': dict(chapter='confronto dalle misure', title='Come si secca il suolo in estate', names=['ratio', 'dry'], items=[
    (M_, 'Differenza mensile di suzione e di Se fra le parcelle; date in cui ogni profondità supera 100 e 1000 kPa.'),
    (R_, 'I 100 kPa sono superati quasi negli stessi giorni nelle due parcelle: l\'inizio dell\'essiccamento è comandato dal clima.'),
    (R_, 'Verso i 1000 kPa senza vegetazione il fronte secco scende dalla superficie (50–81 giorni fra 15 e 60 cm); nel bosco le profondità arrivano quasi insieme e nel 2026 prima la 35 cm, dove le radici sono di più.')]),
 'stab1': dict(chapter='confronto dalle misure · stabilità', title='Fattore di sicurezza con i valori misurati', names=['fs'], items=[
    (M_, 'Pendio indefinito, β = 28°, φ′ = 38,5°, c′ = 0; superficie alla profondità di ogni sensore; contributo della suzione χ·s con χ = Se misurata.'),
    (R_, 'Senza suzione FS = tan φ′ / tan β = 1,50 in entrambe le parcelle: cambia quanto spesso, e fino a che profondità, la suzione si annulla.')]),
 'stab2': dict(chapter='confronto dalle misure · stabilità', title='Quanto spesso FS si avvicina al limite', names=['fsd'], items=[
    (R_, 'Da ottobre ad aprile χ·s è sotto 0,5 kPa nel 9,4%, 12% e 2,2% del tempo senza vegetazione (15, 30, 60 cm) e nell\'11%, 0,6% e 0% nel bosco.'),
    (R_, 'Tempo con FS sotto 1,75: 1,7%, 12%, 5,2% senza vegetazione; 7,7%, 0,6%, 0% nel bosco. In superficie le parcelle si equivalgono, in profondità no.')]),
 'stab3': dict(chapter='confronto dalle misure · stabilità', title='FS minimo in ogni evento di pioggia', names=['fsev'], items=[
    (R_, 'FS minimo sotto 1,75 in 14 eventi su 40 a 30 cm senza vegetazione contro 2 a 35 cm nel bosco; in 7 contro 0 a 60 cm.'),
    (R_, 'L\'effetto del bosco sulla stabilità è in profondità, non in superficie.'),
    (K_, 'Vicino alla saturazione ±2 kPa di suzione spostano FS di 0,5–2,4: il confronto solido è sulla frequenza. Superfici sotto i 60 cm, pressioni positive e rinforzo radicale non sono valutati.')]),
 'mod1': dict(chapter='modello numerico', title='Il modello: pendio indefinito a 28°', names=['col'], items=[
    (M_, 'Richards 1D in forma mista, differenze finite implicite: 150 cm di copertura piroclastica (A1, A2) su dolomia fratturata, drenaggio libero alla base.'),
    (M_, 'Curve principali di drying degli strati, conducibilità di matrice più macropori, assorbimento radicale di Feddes con le radici misurate; nel bosco la pioggia passa da un serbatoio di intercettazione.')]),
 'mod2': dict(chapter='modello numerico', title='Calibrazione sui periodi di drying', names=['jmNV', 'jmV'], items=[
    (M_, 'Due fattori liberi, evapotraspirazione potenziale e K di matrice; J = errore medio in Se e in log suzione nel drying 2025, più scuro = migliore.'),
    (R_, 'Fattore di ETP 1,40 senza vegetazione e 0,35 nel bosco, K × 3,16; J 1,68 e 1,39 nel 2025, 2,92 e 1,92 nel 2026 usato come verifica.')]),
 'mod3': dict(chapter='modello numerico', title='Se e suzione misurate e simulate nei due drying', names=['dwNV', 'dwV'], items=[
    (R_, 'Il modello segue l\'essiccamento a 30 e 35 cm (RMSE Se 0,03–0,05 nel 2025); a 15 e 60 cm senza vegetazione l\'errore è maggiore (0,10–0,11).'),
    (K_, 'Con le curve di drying il modello non riproduce l\'imbibizione: la riumidificazione dell\'autunno 2025 simulata si scosta molto dalle misure e non è mostrata.')]),
 'mod4': dict(chapter='modello numerico', title='Verifica con un secondo codice indipendente', names=['ver'], items=[
    (M_, 'Tre casi risolti anche con un codice indipendente (forma in carico, griglia di 0,25 cm, integrazione BDF): linee = riferimento, cerchi = solutore del modello.'),
    (R_, 'Con la griglia del modello lo scarto massimo sul profilo è 0,05–0,15 in log₁₀ del carico; l\'errore di bilancio resta sotto 0,002 mm.')]),
 'mod5': dict(chapter='modello numerico · eventi', title='Terreno in imbibizione calibrato sugli eventi', names=['ejmap'], items=[
    (M_, 'Sui 42 eventi del disboscato: θs di imbibizione = θr + g (θs,d − θr) e K di matrice moltiplicata rispetto al drying.'),
    (R_, 'g = 2 e K × 10: J 0,135 contro 0,196 della persistenza; l\'errore scende a 15 e 30 cm, non a 60 cm.')]),
 'mod6': dict(chapter='modello numerico · eventi', title='Acqua entrata nel suolo, ricavata per inversione', names=['enet', 'esize'], items=[
    (M_, 'Per ogni evento si cerca quanta pioggia deve arrivare al suolo per riprodurre i sensori: serbatoio di capacità C e ritardo τ; il disboscato fa da controllo.'),
    (R_, 'Sui 25 eventi validi entra nel suolo l\'8% della pioggia nel bosco contro il 63% nel disboscato (Ceff ≈ 33 mm); su 35 eventi il 23% contro il 78%.'),
    (K_, 'Ceff (33–46 mm) supera chioma, arbusti e lettiera: comprende strato organico, stemflow ed evaporazione durante l\'evento. Il modello M7 della sezione successiva dà 15–20 mm.')]),
}


def chapter(n): return partial(s_chapter, num=n)
def dash(k): return partial(s_image, **DASH[k])

SCENES = ([s_title, s_method, chapter(1)] + [dash(k) for k in ['ret1', 'ret2', 'ret3', 'ret4', 'ret5']] + [chapter(2)]
          + [dash(k) for k in ['cmp1', 'cmp2', 'cmp3', 'cmp4', 'cmp5', 'cmp6', 'cmp7', 'cmp8', 'stab1', 'stab2', 'stab3']] + [chapter(3)]
          + [dash(k) for k in ['mod1', 'mod2', 'mod3', 'mod4', 'mod5', 'mod6']] + [chapter(4)]
          + [s_density, s_series, s_storage, s_onset, s_budget, s_loss, s_spring, s_range, s_state_resp, s_model, s_syn, s_end])


def run(args):
    i, fD, outdir, preview = args
    D = json.load(open(fD))
    out = Out(os.path.join(outdir, f'scene_{i:02d}.mp4'), preview)
    SCENES[i](D, out, i, len(SCENES)); out.close()
    return i


if __name__ == '__main__':
    fD, outdir, mode = sys.argv[1:4]
    os.makedirs(outdir, exist_ok=True)
    sel = [int(x) for x in sys.argv[4:]] or list(range(len(SCENES)))
    with Pool(2) as pool:
        for i in pool.imap_unordered(run, [(i, fD, outdir, mode == 'preview') for i in sel]): print('scene', i, 'done', flush=True)
    if mode == 'render' and sel == list(range(len(SCENES))):
        lst = os.path.join(outdir, 'list.txt')
        with open(lst, 'w') as f:
            for i in range(len(SCENES)): f.write(f"file 'scene_{i:02d}.mp4'\n")
        tmp = os.path.join(outdir, 'video_vegetazione.part.mp4')
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', '-movflags', '+faststart', tmp], check=True)
        os.replace(tmp, os.path.join(outdir, 'video_vegetazione.mp4'))
        print('joined')
