// Dual-porosity (bimodal) soil for the event analysis, compared with the single-porosity alternatives, on the clear-cut
// plot (input = measured rain). Split-sample test: calibration on the 2025 events, validation on the 2026 events.
//
// Models (all start from the measured profile at each event start, same forcing, same solver):
//   M0 'stretched' : unimodal, theta_s of the wetting = theta_r + g (theta_s,d - theta_r) (dashboard v2: g = 2, fA = 2, K x10^1)
//   M1 'drying'    : unimodal main drying curve as it is (g = 1), alpha_w = fA alpha_d; free: K multiplier
//   M2 'dual'      : matrix = main drying curve (g = 1, alpha_w = fA alpha_d) + structural/macropore domain (Durner, 1994)
//                    of capacity dts per layer FIXED FROM THE DATA (90th percentile of event theta at s < 0.25 kPa minus the
//                    drying theta_s, in drying-Se units, A1 from NV 15 cm, A2 from NV 30 cm), air entry 1/alpha2, n2 = 3;
//                    macropore conductivity Kmac(h) = Kmac exp(h / hmac) with hmac = 1/alpha2 (same pore domain).
//                    free: K multiplier of the matrix, alpha2, Kmac A1, Kmac A2.
// Objective per event (dimensionless, like the drying calibration): mean over sensors of
//   RMSE(theta) / SIG_THETA  +  RMSE_c(log10 s) / SIG_LOGS
// where theta is compared on each sensor's own scale (simulated layer Se mapped to the sensor's theta_r, theta_s) and
// suction is CENSORED below S_CENS (TEROS 21 specified range starts at 5 kPa): an observed s < S_CENS only says
// "wetter than S_CENS", so the residual is max(0, log10 s_sim - log10 S_CENS) there.
// usage: node ev_dual.js out.json <model> <maxEval> '<fixed json>'
const fs = require('fs'), { F, windows, soil, run, seObs, L, S } = require('./ev_common.js');
const CFG = { SIG_THETA: 0.02, SIG_LOGS: 0.3, S_CENS: 5, SPLIT: '2026-01-01', CAP_S: 0.25, CAP_Q: 0.90, n2: 3 };
const MODEL = process.argv[3], MAXE = +process.argv[4], FIX = Object.assign({ fA: 2 }, JSON.parse(process.argv[5] || '{}'));
// FIX.noSummer: events starting in June-August left out of calibration and validation (the summer regime is not the target)
const SUMMER = w => [6, 7, 8].includes(+w.e.start.slice(5, 7));
const W = windows().filter(w => !(FIX.noSummer && SUMMER(w))), CAL = W.filter(w => w.e.start < CFG.SPLIT), VAL = W.filter(w => w.e.start >= CFG.SPLIT);

// macropore capacity from the data (drying-Se units of the layer)
function capacity(k) {
  const v = []; for (const w of W) for (let i = w.i0; i < w.i1; i++) { const x = F.NV.obs[k][i], s = F.NV.obs_s[k][i]; if (x != null && s != null && s < CFG.CAP_S) v.push(seObs('NV', k, x)); }
  if (v.length < 100) throw new Error('too few near-saturated hours at ' + k);
  v.sort((a, b) => a - b); return Math.max(0, v[Math.floor(CFG.CAP_Q * (v.length - 1))] - 1);
}
const GM = { A1: capacity(15), A2: capacity(30) };

const SPEC = {
  stretched: { names: [], x0: [], step: [], setup: () => ({ sl: soil(2, 1, 2), extra: {} }) },
  drying: { names: ['log10K'], x0: [0], step: [0.5], setup: x => ({ sl: soil(FIX.fA, x[0], 1), extra: {} }) },
  dual: { names: ['log10K', 'log10_alpha2', 'log10_KmacA1', 'log10_KmacA2'], x0: FIX.x0 || [0, Math.log10(3), Math.log10(3), Math.log10(3)], step: [0.5, 0.4, 0.6, 0.6],
    setup: x => { const a2 = Math.pow(10, x[1]); return { sl: soil(FIX.fA, x[0], 1, { gM: GM, alpha2: a2, n2: CFG.n2 }),
      extra: { kmac: { A1: Math.pow(10, x[2]), A2: Math.pow(10, x[3]) }, hmac_cm: S.CM_PER_KPA / a2 } }; } },
  // M0f 'stretchedFree': M0 recalibrated (theta_s factor g, alpha_w factor fA, K multiplier); g, fA >= 1
  stretchedFree: { names: ['log10K', 'g', 'fA'], x0: [1, 2, 2], step: [0.5, 0.5, 0.5],
    setup: x => { if (x[1] < 1 || x[2] < 1) throw new Error('OUT_OF_BOUNDS'); return { sl: soil(x[2], x[0], x[1]), extra: {} }; } },
  // M4 'layered': M0 structure (unimodal, theta_s of the wetting stretched) with A2 split at 45 cm (vertical):
  // g for A1, A2 (20-45) and A2b (45-150) and a K multiplier for A2b relative to A2; fA fixed (insensitive in M0)
  layered: { names: ['log10K', 'gA1', 'gA2', 'gA2b', 'log10_KfacB'], x0: [1.3, 2, 2, 2, 0], step: [0.4, 0.5, 0.5, 0.5, 0.5],
    setup: x => { if (x[1] < 1 || x[2] < 1 || x[3] < 1) throw new Error('OUT_OF_BOUNDS');
      return { sl: soil(FIX.fA, x[0], { A1: x[1], A2: x[2] }), extra: { splitA2: { z_cm: 45, gB: x[3], KfacB: Math.pow(10, x[4]) } } }; } },
  // M4ic 'layeredIC': M4 (parameters fixed from its calibration, FIX.layered) + drier surface at the event start (icTop.b)
  layeredIC: { names: ['b'], x0: [1.3], step: [0.2],
    setup: x => { if (x[0] < 1) throw new Error('OUT_OF_BOUNDS'); const L4 = FIX.layered; if (!L4) throw new Error('layeredIC needs FIX.layered');
      return { sl: soil(FIX.fA, L4[0], { A1: L4[1], A2: L4[2] }), extra: { splitA2: { z_cm: 45, gB: L4[3], KfacB: Math.pow(10, L4[4]) }, icTop: { b: x[0] } } }; } },
  // M5 'layeredBypass': M4 + drier surface (b = FIX.b) + state-dependent preferential flow: a fraction
  // f = f0 * clip((theta_c - theta15_0) / RAMP, 0, 1) of the rain goes directly to 25-70 cm (vertical), where theta15_0 is
  // the measured water content at 15 cm at the event start (RAMP = 0.03 m3/m3). free: f0, theta_c.
  layeredBypass: { names: ['f0', 'theta_c'], x0: FIX.x0 || [0.3, 0.14], step: [0.15, 0.015], perEvent: true,
    setup: (x, w) => { if (x[0] < 0 || x[0] > 1 || x[1] < 0.10 || x[1] > 0.20) throw new Error('OUT_OF_BOUNDS'); const L4 = FIX.layered;
      const th15 = w ? F.NV.obs[15][w.i0] : null, f = th15 == null ? 0 : x[0] * Math.min(1, Math.max(0, (x[1] - th15) / 0.03));
      return { sl: soil(FIX.fA, L4[0], { A1: L4[1], A2: L4[2] }), extra: { splitA2: { z_cm: 45, gB: L4[3], KfacB: Math.pow(10, L4[4]) }, icTop: { b: FIX.b }, bypass: { f, zTop_cm: 25, zBot_cm: 70 } } }; } },
  // M7 'joint': M5 recalibrated jointly: matrix K, theta_s factor of A2, Ks factor of upper A2 (20-45 cm), Ks factor of A2b,
  // bypass fraction f0. Fixed from M4/M5: gA1, gA2b, theta_c, b (drier surface).
  joint: { names: ['log10K', 'gA2', 'log10_KfacA', 'log10_KfacB', 'f0'], x0: FIX.x0 || [0.779, 2.035, 0, 1.092, 0.45], step: [0.3, 0.3, 0.4, 0.4, 0.15], perEvent: true,
    setup: (x, w) => { if (x[1] < 1 || x[4] < 0 || x[4] > 1) throw new Error('OUT_OF_BOUNDS'); const L4 = FIX.layered;
      const th15 = w ? F.NV.obs[15][w.i0] : null, f = th15 == null ? 0 : x[4] * Math.min(1, Math.max(0, (FIX.theta_c - th15) / 0.03));
      return { sl: soil(FIX.fA, x[0], { A1: L4[1], A2: x[1] }), extra: { splitA2: { z_cm: 45, gB: L4[3], KfacA: Math.pow(10, x[2]), KfacB: Math.pow(10, x[3]) }, icTop: { b: FIX.b }, bypass: { f, zTop_cm: 25, zBot_cm: 70 } } }; } },
  // M6 'bypassI': as M5 but only the rain intensity above iStar bypasses: q_by = f * max(0, P - iStar), f state-dependent as in
  // M5 (theta_c = FIX.theta_c, RAMP 0.03). free: f0, iStar [mm/h]
  bypassI: { names: ['f0', 'iStar'], x0: FIX.x0 || [0.6, 5], step: [0.2, 3], perEvent: true,
    setup: (x, w) => { if (x[0] < 0 || x[0] > 1 || x[1] < 0 || x[1] > 40) throw new Error('OUT_OF_BOUNDS'); const L4 = FIX.layered;
      const th15 = w ? F.NV.obs[15][w.i0] : null, f = th15 == null ? 0 : x[0] * Math.min(1, Math.max(0, (FIX.theta_c - th15) / 0.03));
      return { sl: soil(FIX.fA, L4[0], { A1: L4[1], A2: L4[2] }), extra: { splitA2: { z_cm: 45, gB: L4[3], KfacB: Math.pow(10, L4[4]) }, icTop: { b: FIX.b }, bypass: { f, iStar_mm_h: x[1], zTop_cm: 25, zBot_cm: 70 } } }; } },
  // M2f 'dualFree': M2 with the macropore capacity of each layer calibrated on theta (no suction used anywhere)
  dualFree: { names: ['log10K', 'log10_alpha2', 'log10_KmacA1', 'log10_KmacA2', 'gM_A1', 'gM_A2'], x0: [0, 0.48, 1.08, 0.48, 1.6, 0.24], step: [0.4, 0.3, 0.5, 0.5, 0.6, 0.15],
    setup: x => { if (x[4] < 0 || x[5] < 0) throw new Error('OUT_OF_BOUNDS'); const a2 = Math.pow(10, x[1]);
      return { sl: soil(FIX.fA, x[0], 1, { gM: { A1: x[4] || 1e-9, A2: x[5] || 1e-9 }, alpha2: a2, n2: CFG.n2 }),
        extra: { kmac: { A1: Math.pow(10, x[2]), A2: Math.pow(10, x[3]) }, hmac_cm: S.CM_PER_KPA / a2 } }; } },
  // M3 'dualBase': M2 (parameters fixed from its calibration, FIX.dual) + a low-permeability base 120-148 cm (vertical),
  // C1 / weathered contact with the dolostone (ALERT stratigraphy), with the A2 retention and its own Ks; free: Ks of the base.
  dualBase: { names: ['log10_KsBase'], x0: [FIX.x0 != null ? FIX.x0 : -1], step: [0.7],
    setup: x => { const d = FIX.dual; if (!d) throw new Error('dualBase needs FIX.dual'); const a2 = Math.pow(10, d[1]);
      const sl = soil(FIX.fA, d[0], 1, { gM: GM, alpha2: a2, n2: CFG.n2 });
      return { sl, extra: { kmac: { A1: Math.pow(10, d[2]), A2: Math.pow(10, d[3]) }, hmac_cm: S.CM_PER_KPA / a2,
        barrier: { zTop_cm: FIX.baseTop || 120, zBot_cm: 148, Ks_cm_h: Math.pow(10, x[0]), curve: Object.assign({}, sl.fits.A2) } } }; } },
};
const M = SPEC[MODEL]; if (!M) throw new Error('model ' + MODEL);

function evScore(sl, w, o) {
  const per = {}; let tot = 0, c = 0;
  for (const k of [15, 30, 60]) {
    const sen = L.NV.fits.sensors[k], q = sl.dry[sen.layer]; let e1 = 0, n1 = 0, e2 = 0, n2 = 0;
    for (let i = 0; i < o.theta[k].length; i++) {
      const x = F.NV.obs[k][w.i0 + 1 + i], s = F.NV.obs_s[k][w.i0 + 1 + i];
      const se = (o.theta[k][i] - q.theta_r) / (q.theta_s - q.theta_r), thS = sen.theta_r + se * (sen.theta_s - sen.theta_r);   // simulated theta on the sensor scale
      if (x != null) { e1 += (x - thS) ** 2; n1++; }
      if (s != null && s > 0) { const ls = Math.log10(Math.max(1e-3, -o.head_cm[k][i] / S.CM_PER_KPA));
        const r = s >= CFG.S_CENS ? ls - Math.log10(s) : Math.max(0, ls - Math.log10(CFG.S_CENS)); e2 += r * r; n2++; }
    }
    if (!n1 || (!n2 && !FIX.thetaOnly)) continue;
    // FIX.thetaOnly: objective on water content only (suction not used; reported for information)
    per[k] = { rmse_theta: Math.sqrt(e1 / n1), rmse_logs_c: n2 ? Math.sqrt(e2 / n2) : null };
    per[k].J = per[k].rmse_theta / CFG.SIG_THETA + (FIX.thetaOnly ? 0 : per[k].rmse_logs_c / CFG.SIG_LOGS); tot += per[k].J; c++;
  }
  return { J: tot / c, per };
}
const NONCONV = [];
function J(x, evs, keep) {
  let st; try { st = M.setup(x); } catch (e) { if (e.message === 'OUT_OF_BOUNDS') return { J: Infinity, n: 0, per: [] }; throw e; }   // parameter outside its physical bounds
  let { sl, extra } = st, s = 0, n = 0; const per = [];
  for (const w of evs) { let o;
    if (M.perEvent) ({ sl, extra } = M.setup(x, w));   // event-dependent configuration (state-dependent bypass)
    try { o = run('NV', sl, w, F.NV.P_gross_mm.slice(w.i0 + 1, w.i1), extra); }
    catch (e) { if (/no convergence/.test(e.message)) { NONCONV.push({ x, d: w.e.start }); return { J: Infinity, per }; } throw e; }
    if (!o) continue;
    if (Math.abs(o.massBalance.error_mm) > 0.5) { NONCONV.push({ x, d: w.e.start, massErr: o.massBalance.error_mm }); return { J: Infinity, n: 0, per: [] }; }   // inaccurate run: parameter set rejected, logged
    const sc = evScore(sl, w, o); s += sc.J; n++;
    if (keep) per.push({ d: w.e.start, P: w.e.P_mm, J: sc.J, per: sc.per, drain: o.massBalance.drainage_mm, runoff: o.massBalance.runoff_mm,
      theta: Object.fromEntries([15, 30, 60].map(k => [k, Array.from(o.theta[k])])), s: Object.fromEntries([15, 30, 60].map(k => [k, Array.from(o.head_cm[k], h => -h / S.CM_PER_KPA)])) }); }
  return { J: s / n, n, per };
}
function nm(f, x0, step, maxe) {   // Nelder-Mead, standard coefficients
  const n = x0.length; if (!n) return { x: [], f: f([]), ne: 1 };
  let Sx = [x0.slice()]; for (let i = 0; i < n; i++) { const y = x0.slice(); y[i] += step[i]; Sx.push(y); }
  let fv = Sx.map(f), ne = Sx.length;
  while (ne < maxe) {
    const o = fv.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]); Sx = o.map(q => Sx[q[1]]); fv = o.map(q => q[0]);
    console.log(ne, fv[0].toFixed(4), Sx[0].map(v => v.toFixed(3)).join(' '));
    if (fv[n] - fv[0] < 2e-3) break;
    const c = Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += Sx[i][j] / n;
    const pt = a => c.map((v, j) => v + a * (Sx[n][j] - v)); const xr = pt(-1), fr = f(xr); ne++;
    if (fr < fv[0]) { const xe = pt(-2), fe = f(xe); ne++; if (fe < fr) { Sx[n] = xe; fv[n] = fe; } else { Sx[n] = xr; fv[n] = fr; } }
    else if (fr < fv[n - 1]) { Sx[n] = xr; fv[n] = fr; }
    else { const xc = fr < fv[n] ? pt(-0.5) : pt(0.5), fc = f(xc); ne++;
      if (fc < Math.min(fr, fv[n])) { Sx[n] = xc; fv[n] = fc; } else { for (let i = 1; i <= n; i++) { Sx[i] = Sx[i].map((v, j) => Sx[0][j] + 0.5 * (v - Sx[0][j])); fv[i] = f(Sx[i]); ne++; } } }
  }
  const ib = fv.indexOf(Math.min(...fv)); return { x: Sx[ib], f: fv[ib], ne };
}
console.log('model', MODEL, 'fixed', JSON.stringify(FIX), 'macropore capacity (drying-Se units)', JSON.stringify(GM), 'cal', CAL.length, 'val', VAL.length);
const best = MAXE === 0 ? { x: M.x0 } : nm(x => J(x, CAL).J, M.x0, M.step, MAXE);   // maxEval 0: evaluate x0 only
// local sensitivity: J on the calibration set at +-0.3 (log10 units) of each parameter
const sens = MAXE === 0 ? [] : M.names.map((nm_, i) => { const xp = best.x.slice(), xm = best.x.slice(); xp[i] += 0.3; xm[i] -= 0.3; return { name: nm_, Jplus: J(xp, CAL).J, Jminus: J(xm, CAL).J }; });
const cal = J(best.x, CAL, true), val = J(best.x, VAL, true);
fs.writeFileSync(process.argv[2], JSON.stringify({ CFG, MODEL, FIX, GM, names: M.names, x: best.x, Jcal: cal.J, Jval: val.J, nCal: cal.n, nVal: val.n, sens, nonconverged: NONCONV, cal: cal.per, val: val.per }));
console.log('RESULT', MODEL, M.names.map((n, i) => n + '=' + best.x[i].toFixed(3)).join(' '), 'Jcal', cal.J.toFixed(3), 'Jval', val.J.toFixed(3), 'sens', JSON.stringify(sens.map(s => [s.name, +(s.Jminus - cal.J).toFixed(3), +(s.Jplus - cal.J).toFixed(3)])));
