"""Writes the GitHub Pages video page with chapters and clickable scene list (start times from the scene files).
usage: python gen_page.py outdir page.html
"""
import json, subprocess, sys, os
import make_video as mv

FUNC_TITLES = {'s_title': 'Titolo', 's_method': 'Due parcelle, la stessa pioggia', 's_density': 'Stato secco e stato umido: una soglia per ogni sensore',
               's_series': 'Quando il suolo passa da secco a umido, e viceversa', 's_storage': 'Entra meno acqua nel suolo del bosco?', 's_onset': "L'acqua entra più tardi?",
               's_budget': 'Intercettazione o evapotraspirazione?', 's_loss': 'A parità di invaso, i due suoli si asciugano allo stesso modo',
               's_spring': "Dove si vede l'evapotraspirazione del bosco", 's_range': "Senza vegetazione l'escursione di θ è maggiore?",
               's_state_resp': 'Partendo secco o umido: quanti eventi rispondono', 's_model': 'Solo intercettazione: stesso suolo, con e senza chioma',
               's_syn': 'Pioggia intensa: quanto conta la chioma', 's_end': 'Sintesi'}


def dur(f): return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], capture_output=True, text=True, check=True).stdout)


def main(outdir, page):
    t, rows = 0.0, []
    for i, sc in enumerate(mv.SCENES):
        f = os.path.join(outdir, f'scene_{i:02d}.mp4'); d = dur(f)
        if hasattr(sc, 'func'):
            if sc.func is mv.s_chapter: rows.append(('chapter', mv.CHAPTERS[sc.keywords['num']], t))
            else: rows.append(('scene', sc.keywords['title'], t))
        else:
            rows.append(('chapter', mv.CHAPTERS[0], t) if sc is mv.s_method else ('scene', FUNC_TITLES[sc.__name__], t))
            if sc is mv.s_end: rows[-1] = ('chapter', mv.CHAPTERS[5], t)
        t += d
    fmt = lambda s: f'{int(s // 60)}:{int(s % 60):02d}'
    lis = []
    for kind, title, s in rows:
        if kind == 'chapter': lis.append(f'<li class="ch"><a href="#" data-t="{s:.1f}">{fmt(s)}</a> <b>{title}</b></li>')
        else: lis.append(f'<li><a href="#" data-t="{s:.1f}">{fmt(s)}</a> {title}</li>')
    html = f'''<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Video riassuntivo</title>
<style>
:root{{--bg:#f7f5f0;--fg:#1d1d1b;--muted:#6b6b66;--line:#d8d3c8;--link:#2563a8}}
@media (prefers-color-scheme: dark){{:root{{--bg:#161614;--fg:#ecebe6;--muted:#a3a29b;--line:#34332f;--link:#8bb7ef}}}}
html,body{{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}}
main{{max-width:1200px;margin:0 auto;padding:28px 16px 48px}}
h1{{font-size:1.7rem;margin:0 0 6px}}
p{{margin:6px 0 14px;color:var(--muted);max-width:90ch}}
video{{width:100%;height:auto;border:1px solid var(--line);border-radius:8px;background:#000;display:block}}
a{{color:var(--link)}}
ol{{list-style:none;padding:0;margin:14px 0;columns:2 320px;column-gap:32px}}
li{{padding:3px 0;break-inside:avoid;color:var(--fg)}} li.ch{{margin-top:10px}}
li a{{font-variant-numeric:tabular-nums;text-decoration:none;display:inline-block;min-width:3.2em}}
</style>
</head>
<body>
<main>
  <h1>Il bosco e l'acqua nel suolo · video riassuntivo</h1>
  <p>Tutte le schede della <a href="./">dashboard</a>: curve di ritenzione delle due parcelle, confronto dalle misure (suzione, θ, eventi, perdite, temperatura, meccanismi, stabilità), modello numerico ed effetto della vegetazione. Ogni scena riporta il metodo e i risultati; i numeri sono quelli della dashboard. Durata {fmt(t)}.</p>
  <video id="v" controls preload="metadata" playsinline src="video/video_vegetazione.mp4"></video>
  <ol>
{chr(10).join('    ' + x for x in lis)}
  </ol>
  <p>Codice: <code>v2/video/make_video.py</code> (grafici animati della scheda «Effetto della vegetazione» da <code>v2/veg/veg_dashboard.json</code>; per le altre schede immagini dei grafici della dashboard).</p>
</main>
<script>
document.querySelectorAll('a[data-t]').forEach(a => a.addEventListener('click', e => {{ e.preventDefault(); const v = document.getElementById('v'); v.currentTime = +a.dataset.t; v.play(); window.scrollTo({{top: v.offsetTop - 10, behavior: 'smooth'}}); }}));
</script>
</body>
</html>
'''
    open(page, 'w').write(html)
    json.dump([{'kind': k, 'title': ti, 't': round(s, 1)} for k, ti, s in rows], open(os.path.join(outdir, 'chapters.json'), 'w'), ensure_ascii=False, indent=1)
    print('total', fmt(t), len(rows))


if __name__ == '__main__':
    main(*sys.argv[1:3])
