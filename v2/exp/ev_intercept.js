// Numerical experiment that isolates interception: the clear-cut soil calibrated on the events (M7, evt_joint.json) is
// forced (i) with the gross rain and (ii) with the rain left after a canopy store of capacity C (forestInput, tau = 0:
// the store fills first, evaporates at the potential rate of the hour, the overflow reaches the soil at once).
// Same soil, same initial profile (the measured clear-cut profile at the window start), same evaporative demand:
// every difference between (i) and (ii) is due to the canopy store alone.
// Part A: the measured events (windows of ev_common.js). Part B: constant-intensity rain from two measured initial states.
// Metrics on the simulated theta mapped to each sensor's scale (as in the event calibration): onset (first hour with
// theta - theta0 >= ONSET), storage gain 0-75 cm (max within 24 h after the end of the rain), first hour at theta >= theta*
// (near-saturation threshold of each NV sensor, from veg/interception.json).
// usage: node ev_intercept.js evt_joint.json ../veg/interception.json out.json
const fs = require('fs'), { F, windows, soil, run, forestInput, L, S } = require('./ev_common.js');
const [JOINT, ICP, OUT] = process.argv.slice(2);
const CFG = { C_mm: [0, 5, 10, 15, 20, 30], tau_h: 0, ONSET: 0.005, AFTER_END_H: 24, LAYERS_CM: { 15: 22.5, 30: 22.5, 60: 30 },
  SUMMER: [6, 7, 8], SYN: { I_mm_h: [1, 2, 5, 10], H: 120, C_mm: [0, 15],
    // measured clear-cut profiles after >= 48 h without rain (all sensors below theta*)
    states: { 'fine estate (asciutto)': '2025-09-08 15:00:00', 'autunno (intermedio)': '2025-11-17 15:00:00', 'inverno (umido)': '2025-12-22 15:00:00' } } };
const M7 = JSON.parse(fs.readFileSync(JOINT)), TH = JSON.parse(fs.readFileSync(ICP)).theta_star.NV;
if (M7.MODEL !== 'joint') throw new Error('expected the joint (M7) calibration');
const x = M7.x, FIX = M7.FIX, L4 = FIX.layered;
function setup(th15) {   // M7 configuration for an event whose measured theta at 15 cm at the start is th15 (state-dependent bypass)
  const f = x[4] * Math.min(1, Math.max(0, (FIX.theta_c - th15) / 0.03));
  return { sl: soil(FIX.fA, x[0], { A1: L4[1], A2: x[1] }), extra: { splitA2: { z_cm: 45, gB: L4[3], KfacA: Math.pow(10, x[2]), KfacB: Math.pow(10, x[3]) }, icTop: { b: FIX.b }, bypass: { f, zTop_cm: 25, zBot_cm: 70 } } };
}
const sensorScale = (sl, k, th) => { const sen = L.NV.fits.sensors[k], q = sl.dry[sen.layer]; const se = (th - q.theta_r) / (q.theta_s - q.theta_r); return sen.theta_r + se * (sen.theta_s - sen.theta_r); };
function metrics(sl, o, Pin, iS, iRainEnd, th0meas) {   // o: solver output (series index 0 = hour i0 + 1); Pin: input to the soil (same length)
  // iS: series index of the first rain hour; theta0 = simulated theta the hour before (or the measured initial state if iS = 0)
  const r = {}, n = o.theta[15].length; const th = {}; for (const k of [15, 30, 60]) th[k] = Array.from(o.theta[k], v => sensorScale(sl, k, v));
  const th0 = {}; for (const k of [15, 30, 60]) th0[k] = iS > 0 ? th[k][iS - 1] : th0meas[k];
  const cum = []; let c = 0; for (let i = iS; i < n; i++) { c += Pin[i]; cum.push(c); }
  const Sto = th[15].map((_, i) => [15, 30, 60].reduce((a, k) => a + th[k][i] * CFG.LAYERS_CM[k] * 10, 0));
  const S0 = [15, 30, 60].reduce((a, k) => a + th0[k] * CFG.LAYERS_CM[k] * 10, 0);
  r.dS = Math.max(...Sto.slice(iS, Math.min(n, iRainEnd + CFG.AFTER_END_H))) - S0;
  for (const k of [15, 30, 60]) {
    const seg = th[k].slice(iS), on = seg.findIndex(v => v - th0[k] >= CFG.ONSET), sat0 = th0[k] >= TH[k].theta_star, st = sat0 ? -1 : seg.findIndex(v => v >= TH[k].theta_star);
    r[k] = { th0: th0[k], on_h: on < 0 ? null : on, on_Pin: on < 0 ? null : cum[on], dth_peak: Math.max(...seg) - th0[k], sat0, sat_h: st < 0 ? null : st, sat_Pin: st < 0 ? null : cum[st] }; }
  r.theta = th; r.drain = o.massBalance.drainage_mm; r.runoff = o.massBalance.runoff_mm; r.massErr = o.massBalance.error_mm;
  return r;
}
// ---- Part A: events
const W = windows(), A = [];
for (const w of W) {
  if (F.NV.P_gross_mm.slice(w.i0 + 1, w.i0 + 6).some(v => v > 0) || !(F.NV.P_gross_mm[w.i0 + 6] > 0)) throw new Error('window does not start 6 h before the first rain hour ' + w.e.start);
  const th15 = F.NV.obs[15][w.i0]; if (th15 == null) continue;
  const { sl, extra } = setup(th15);
  const th0 = {}; for (const k of [15, 30, 60]) th0[k] = F.NV.obs[k][w.i0]; if ([15, 30, 60].some(k => th0[k] == null)) continue;
  const Pg = F.NV.P_gross_mm.slice(w.i0 + 1, w.i1), PE = F.NV.PE_mm.slice(w.i0 + 1, w.i1);
  const row = { d: w.e.start, P: w.e.P_mm, month: +w.e.start.slice(5, 7), summer: CFG.SUMMER.includes(+w.e.start.slice(5, 7)), runs: {} };
  for (const C of CFG.C_mm) {
    const Pin = C === 0 ? Pg.slice() : forestInput(Pg, PE, C, CFG.tau_h);
    const o = run('NV', sl, w, Pin, extra); if (!o) throw new Error('no initial state ' + w.e.start);
    if (Math.abs(o.massBalance.error_mm) > 0.5) throw new Error('mass balance ' + w.e.start + ' C ' + C + ' ' + o.massBalance.error_mm);
    // theta0 on the sensor scale = measured theta at i0 (initial() reproduces the measured Se); metrics relative to it
    const m = metrics(sl, o, Pin, 5, w.iEnd - (w.i0 + 1), th0);   // first rain hour = i0 + 6 = series index 5; hours counted from it
    m.Pin_tot = Pin.reduce((a, b) => a + b, 0); m.Pg_tot = Pg.reduce((a, b) => a + b, 0);
    if (C !== 0 && C !== 15) delete m.theta; else m.theta = Object.fromEntries([15, 30, 60].map(k => [k, m.theta[k].map(v => +v.toFixed(4))]));
    row.runs[C] = m; }
  row.obs = Object.fromEntries(['NV', 'V'].map(s => [s, Object.fromEntries(Object.keys(F[s].obs).map(k => [k, F[s].obs[k].slice(w.i0 + 1, w.i1)]))]));
  row.Pg = Pg; A.push(row); console.log(w.e.start, w.e.P_mm, CFG.C_mm.map(C => C + ':' + row.runs[C].dS.toFixed(1)).join(' '));
}
// ---- Part B: constant intensity from two measured initial states
const hixT = t => Math.round((new Date(t.replace(' ', 'T') + 'Z') - new Date(F.NV.t0.replace(' ', 'T') + 'Z')) / 3.6e6);
const B = [];
for (const [lab, t] of Object.entries(CFG.SYN.states)) {
  const i0 = hixT(t), th15 = F.NV.obs[15][i0]; const { sl, extra } = setup(th15);
  const th0 = {}; for (const k of [15, 30, 60]) th0[k] = F.NV.obs[k][i0];
  const w = { i0, i1: i0 + 1 + CFG.SYN.H }, PE = F.NV.PE_mm.slice(i0 + 1, w.i1);
  for (const I of CFG.SYN.I_mm_h) for (const C of CFG.SYN.C_mm) {
    const Pg = Array(CFG.SYN.H).fill(I), Pin = C === 0 ? Pg.slice() : forestInput(Pg, PE, C, CFG.tau_h);
    const o = run('NV', sl, w, Pin, extra);
    if (Math.abs(o.massBalance.error_mm) > 0.5) throw new Error('mass balance syn ' + lab + ' ' + I + ' ' + C);
    const m = metrics(sl, o, Pin, 0, CFG.SYN.H, th0);
    const res = { state: lab, t0: t, th0, I, C, bypass_f: extra.bypass.f };
    for (const k of [15, 30, 60]) res[k] = { sat0: m[k].sat0, sat_h: m[k].sat_h, sat_Pg: m[k].sat_h == null ? null : I * (m[k].sat_h + 1), on_h: m[k].on_h };
    B.push(res); console.log(lab, 'I', I, 'C', C, [15, 30, 60].map(k => k + ':' + (m[k].sat0 ? 'gia' : m[k].sat_h)).join(' '));
  }
}
fs.writeFileSync(OUT, JSON.stringify({ CFG, M7: { names: M7.names, x, FIX, Jcal: M7.Jcal, Jval: M7.Jval }, theta_star: TH, events: A, synthetic: B }));
