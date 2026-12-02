# v2 — θ con la calibrazione fornita il 19/11/2026

Dashboard: `docs/v2/index.html` (GitHub Pages: /swcc-salerno/v2/).

- θ: file DATI_CAL__COMEGNA.xlsx, colonne sotto CALIBRAZIONE; suzione invariata.
- Orari: il file calibrato è spostato rispetto ai file con la suzione (1 h fino al 30/03/2025; salto il 18/12/2025 di 10 h 40 min NV e 25 h 05 min V).
  È usata la base dei tempi dei file con la suzione, allineata alla pioggia (`inputs/rainlag.py`); righe abbinate tramite il θ grezzo (`inputs/remap.py`).
- Serie tagliata al 30/07/2026 (fine della pioggia), `inputs/make_inputs.py`.
- Stessi script della v1; modifiche: soglia di trend 0,0005 m³/m³ (un passo del sensore con la nuova calibrazione), controllo di estrapolazione non applicato
  (campo di validità non fornito), griglie del terreno in imbibizione estese (g fino a 4, K fino a ×10^1,5), filtro di qualità alternativo sul solo bosco.

## Scheda «Effetto della vegetazione» (02/12/2026)

- `veg/interception.py`: eventi da dati (θ calibrato): acqua accumulata in 0–75 cm contro pioggia, pioggia e ore alla prima risposta
  per profondità, escursione di θ, tempi e pioggia per arrivare a θ* (soglia di quasi saturazione: 10° percentile di θ nelle ore con s ≤ 5 kPa).
- `veg/veg_analyses.py`: bilancio giornaliero (giorni di pioggia / asciutti), perdita a parità di invaso assoluto e relativo, prelievo diurno.
- `exp/ev_intercept.js`: esperimento numerico con il terreno del disboscato calibrato sugli eventi (M7, `exp/evt_joint.json` da `exp/ev_dual.js`):
  pioggia lorda contro pioggia dopo un serbatoio di chioma di capacità C, stesso stato iniziale; pioggia costante da tre stati misurati.
- `veg/veg_dashboard_data.py` raccoglie i risultati in `veg/veg_dashboard.json`, letto da `site/veg_view.js`.
- `sim/solver.js` e `exp/ev_common.js`: opzioni nuove (ritenzione bimodale, drenaggio laterale, sorgente di flusso preferenziale), tutte spente di default;
  con le opzioni spente i risultati sono identici a prima.
- `veg/theta_states.py` (sezione 5 della scheda): due stati espliciti per ogni sensore, secco (θ < θs) e umido (θ ≥ θs); θs = minimo della
  densità di θ orario (tutto il periodo, nucleo di 0,008 m³/m³) fra il livello secco estivo e il primo livello umido. Date e pioggia dei passaggi
  di stato (persistenza 7 giorni), stato delle due parcelle all'inizio degli eventi, % di eventi, pioggia e ore per arrivare a prima risposta,
  uscita dal secco, livello umido principale e picco, partendo secco o umido.
## Video riassuntivo

`docs/v2/video/video_vegetazione.mp4` (1920×1080, 30 fps, circa 20 minuti, 40 scene in 6 capitoli: dati, curve di ritenzione,
confronto dalle misure, modello numerico, effetto della vegetazione, sintesi), pagina con indice cliccabile `docs/v2/video.html`.
- `v2/video/capture_shots.js`: immagini dei grafici della dashboard (Playwright) in `v2/video/shots/`.
- `v2/video/make_video.py`: scene con grafici animati (scheda vegetazione, da `v2/veg/veg_dashboard.json`) e grafici della dashboard
  rivelati con commenti su metodo e risultati. Comando: `python make_video.py ../veg/veg_dashboard.json out render`.
- `v2/video/gen_page.py`: pagina del video con i tempi delle scene (`chapters.json`).
