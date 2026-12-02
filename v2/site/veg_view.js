<script>
/* Tab 'Effetto della vegetazione' (ids prefixed g-). Data: window.VEG = veg/veg_dashboard.json
   (veg/interception.py: events, onset, ranges, near-saturation; veg/veg_analyses.py: budget, loss functions, uptake;
    exp/ev_intercept.js: interception-only numerical experiment). */
(function(){
'use strict';
const D = window.VEG; if (!D) return;
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const $ = id => document.getElementById('g-'+id);
const fx = (x,k) => (x==null||!isFinite(x)) ? '–' : Number(x).toFixed(k).replace('.',',');
const pc = x => (x==null||!isFinite(x)) ? '–' : Math.round(100*x)+'%';
const dIt = s => s.slice(8,10)+'/'+s.slice(5,7)+'/'+s.slice(0,4);
const isDark = () => document.documentElement.dataset.theme==='dark' || (document.documentElement.dataset.theme!=='light' && matchMedia('(prefers-color-scheme: dark)').matches);
const DRAMP = () => isDark() ? ['#9ec5f4','#3987e5','#184f95'] : ['#86b6ef','#2a78d6','#104281'];   // ordinal blue ramp: 15, 30/35, 60 cm
const LABEL = {NV:'Senza vegetazione', V:'Vegetata'}, COL = {NV:'--nv', V:'--veg'};
const PAIRS = [['15','15'],['30','35'],['60','60']], PLAB = ['15 cm','30 / 35 cm','60 cm'];
const MON = ['gen','feb','mar','apr','mag','giu','lug','ago','set','ott','nov','dic'];
const cfgP = {displaylogo:false,responsive:true,modeBarButtonsToRemove:['lasso2d','select2d']};
const pill = s => `<span class="pill" style="color:var(${COL[s]})">${LABEL[s]}</span>`;
function base(xt,yt){ const fg=css('--fg'), mu=css('--muted'), gr=css('--grid'), ln=css('--line');
  return { paper_bgcolor:'rgba(0,0,0,0)', plot_bgcolor:'rgba(0,0,0,0)', font:{family:css('--f-body'),size:12,color:fg},
    margin:{l:58,r:12,t:34,b:46}, hovermode:'closest', showlegend:true, legend:{orientation:'h',x:0,y:1.02,yanchor:'bottom',font:{size:11,color:mu}},
    xaxis:{title:{text:xt,font:{color:mu}},gridcolor:gr,linecolor:ln,zeroline:false,tickfont:{color:mu}},
    yaxis:{title:{text:yt,font:{color:mu}},gridcolor:gr,linecolor:ln,zeroline:false,tickfont:{color:mu}} }; }

const IC = D.config.interception, SG = D.storage_gain, PR = D.pairs, TS = D.theta_star, M = D.model;
const pairStat = (j,sub) => PR.find(p => p.pair===`${PAIRS[j][0]}/${PAIRS[j][1]}` && p.subset===sub);
const bud = k => D.budget.find(b => b.season===k);
const lossAt = (arr,season,site,key,val) => { const r = arr.find(x => x.season===season && x.site===site && Math.abs(x[key]-val)<1e-6); return r ? r.loss_mm_d : null; };
const upt = (site,depth,month) => { const r = D.uptake.find(x => x.site===site && x.depth===depth && x.month===month); return r ? r.mm_d : null; };
const rng = (site,pair) => D.ranges.find(r => r.site===site && r.pair===pair);
const WC = D.clusters, SEN = (s,k) => WC.sensors[s+k];
const ICLS = ['secco','intermedio','umido'], IDASH = ['dot','dash','solid'];
const cellOf = (s,k,c,target) => SEN(s,k).matrix[c].cells.find(x => x.target===target);
const metric = () => (document.querySelector('input[name=gmet]:checked')||{value:'frac'}).value;
const msum = M.summary, mC = c => msum.find(r => r.C===c), Cex = M.C_example;
const synStates = [...new Set(M.synthetic.map(r => r.state))];
const hoursSat = (s,k) => TS[s][k].hours_s_le / TS[s][k].hours_valid;

let filled = false;
function texts(){
  const A = SG.tutti, W = SG['ott–mar'], S = SG['apr–set'];
  const p15 = pairStat(0,'tutti'), p30 = pairStat(1,'tutti'), p60 = pairStat(2,'tutti');
  const B = bud('tutto'), Bw = bud('ott–mar'), Bs = bud('apr–set');
  const r15N = rng('NV','15/15'), r15V = rng('V','15/15'), r30N = rng('NV','30/35'), r30V = rng('V','30/35'), r60N = rng('NV','60/60'), r60V = rng('V','60/60');
  const sN = rng('NV','invaso 0–75 cm'), sV = rng('V','invaso 0–75 cm');
  const m15 = mC(15), m20 = mC(20);
  $('intro').innerHTML = `Le domande sono quattro: se nel bosco entra meno acqua, se entra più tardi, quanto pesano le perdite per evapotraspirazione e se senza vegetazione l'escursione di θ è maggiore. Si aggiunge il tempo per arrivare vicino alla saturazione a ogni profondità. Si usano solo i θ calibrati e la pioggia misurata in campo aperto (${D.events.length} eventi da almeno 7,5 mm con finestre da 6 ore prima a 48 ore dopo, come nell'analisi a eventi). La sezione 6 separa l'intercettazione dal resto con il modello.`;
  $('key').innerHTML = [
    `<b>Entra meno acqua.</b> Negli eventi l'invaso 0–75 cm cresce del ${pc(A.frac_NV)} della pioggia senza vegetazione e del ${pc(A.frac_V)} nel bosco (ottobre–marzo ${pc(W.frac_NV)} contro ${pc(W.frac_V)}). Il bosco non accumula nulla sotto circa ${fx(A.fit.V.P0_mm,0)} mm di pioggia per evento; il disboscato già da circa ${fx(A.fit.NV.P0_mm,0)} mm.`,
    `<b>L'ingresso è ritardato.</b> A 15 cm il bosco risponde in ${p15.n_both} eventi su ${p15.n_events}, il disboscato in ${p15.n_both+p15.only_NV}. Quando rispondono entrambi, al bosco servono ${fx(p15.dPon_med,0)} mm di pioggia in più (intervallo al 95% ${fx(p15.dPon_ci[0],0)}–${fx(p15.dPon_ci[1],0)}) e ${fx(p15.dlag_h_med,0)} ore in più. Non c'è nessun evento in cui il bosco risponde e il disboscato no.`,
    `<b>L'intercettazione pesa più dell'evapotraspirazione del suolo.</b> Nei giorni di pioggia il suolo del bosco guadagna ${fx(B.gainNV_wet_mm-B.gainV_wet_mm,0)} mm meno del disboscato. È più di tutta l'acqua che il suolo del bosco perde nei giorni asciutti (${fx(B.lossV_dry_mm,0)} mm, evapotraspirazione più drenaggio). A parità di invaso assoluto i due suoli perdono acqua alla stessa velocità: il bosco è più secco perché riceve meno, non perché estrae di più.`,
    `<b>Senza vegetazione l'escursione è maggiore.</b> Fra 1° e 99° percentile θ varia di ${fx(r15N.range_99_01,3)} contro ${fx(r15V.range_99_01,3)} a 15 cm e di ${fx(r30N.range_99_01,3)} contro ${fx(r30V.range_99_01,3)} a 30/35 cm; l'invaso varia di ${fx(sN.range_99_01,0)} contro ${fx(sV.range_99_01,0)} mm. A 15 e 30/35 cm il minimo estivo è lo stesso: la differenza sta tutta sul lato umido.`,
    `<b>Nelle fasi umide θ si ferma su livelli diversi.</b> Il disboscato ha un livello umido dominante (${fx(SEN('NV','30').clusters.modes[1],2)} a 30 cm, ${pc(SEN('NV','30').clusters.share[1])} delle ore da ottobre ad aprile; ${fx(SEN('NV','60').clusters.modes[1],2)} a 60 cm, ${pc(SEN('NV','60').clusters.share[1])}) e da lì sale al livello quasi saturo (${fx(SEN('NV','30').clusters.modes[2],2)} a 30 cm). Il bosco sale a gradini fra più livelli intermedi e passa la maggior parte del tempo su quelli bassi. Le ore con suzione sotto ${fx(IC.near_sat_s_kPa,0)} kPa sono il ${pc(hoursSat('NV','15'))}, ${pc(hoursSat('NV','30'))}, ${pc(hoursSat('NV','60'))} senza vegetazione e il ${pc(hoursSat('V','15'))}, ${pc(hoursSat('V','35'))}, ${pc(hoursSat('V','60'))} nel bosco (15, 30/35, 60 cm).`,
    `<b>Lo stato iniziale conta, ma il bosco resta indietro a parità di stato.</b> Partendo umido rispondono a 15 cm tutti gli eventi del disboscato con ${fx(cellOf('NV','15',2,'prima risposta').P_med,0)} mm di pioggia, e il ${pc(cellOf('V','15',2,'prima risposta').frac)} di quelli del bosco con ${fx(cellOf('V','15',2,'prima risposta').P_med,0)} mm. Partendo secco il bosco risponde in ${cellOf('V','15',0,'prima risposta').n_hit} eventi su ${cellOf('V','15',0,'prima risposta').n_cand} a 15 cm e in ${cellOf('V','35',0,'prima risposta').n_hit} su ${cellOf('V','35',0,'prima risposta').n_cand} a 35 cm.`,
    `<b>Il modello conferma il ruolo dell'intercettazione.</b> Sullo stesso terreno, un serbatoio di chioma di ${fx(15,0)}–${fx(20,0)} mm riproduce il ritardo a 15 cm (${fx(m15.dPg_on15_med,0)}–${fx(m20.dPg_on15_med,0)} mm contro ${fx(M.obs.dPon15.med,0)} misurati) e circa ${pc((1-m15.ratio)/(1-M.obs.ratio))}–${pc((1-m20.ratio)/(1-M.obs.ratio))} della differenza di acqua accumulata. Con piogge intense il serbatoio si riempie in poche ore: il ritardo che dà è breve.`
  ].map(x => '<li>'+x+'</li>').join('');
  $('stoTxt').innerHTML = `Il disboscato trattiene in 0–75 cm quasi tutta la pioggia dell'evento (pendenza ${fx(A.fit.NV.slope,2)}), il bosco circa metà (${fx(A.fit.V.slope,2)}) e solo oltre una soglia di ${fx(A.fit.V.P0_mm,0)} mm. In ${A.n_V_gain_lt_2mm} eventi su ${A.n} il bosco guadagna meno di 2 mm (disboscato ${A.n_NV_gain_lt_2mm}). La soglia è la firma di un serbatoio da riempire prima che l'acqua arrivi al suolo (chioma e lettiera). La pendenza minore dice che anche oltre la soglia una parte della pioggia non arriva ai sensori.`;
  $('onTxt').innerHTML = `Il bosco risponde sempre dopo il disboscato: in ${p15.n_V_later} eventi su ${p15.n_both} a 15 cm, ${p30.n_V_later} su ${p30.n_both} a 30/35 cm, ${p60.n_V_later} su ${p60.n_both} a 60 cm. Il ritardo in pioggia a 15 cm (${fx(p15.dPon_med,0)} mm) è una stima diretta, dai soli dati, dell'acqua trattenuta sopra il suolo prima che l'infiltrazione cominci. Il risultato non dipende dalla soglia di risposta: con 0,003 o 0,01 m³/m³ il ritardo a 15 cm resta fra ${fx(Math.min(...D.onset_sensitivity.filter(x=>x.pair==='15/15').map(x=>x.dPon_med)),0)} e ${fx(Math.max(...D.onset_sensitivity.filter(x=>x.pair==='15/15').map(x=>x.dPon_med)),0)} mm.`;
  $('etTxt').innerHTML = `<b>Come leggere i quattro grafici.</b> Nei giorni di pioggia la differenza fra le parcelle è grande (${fx(Bw.gainNV_wet_mm,0)} contro ${fx(Bw.gainV_wet_mm,0)} mm da ottobre a marzo). Nei giorni asciutti il bosco perde meno del disboscato (${fx(B.lossV_dry_mm,0)} contro ${fx(B.lossNV_dry_mm,0)} mm), non di più. A parità di invaso assoluto le velocità di perdita sono simili (${fx(lossAt(D.loss_abs,'ott–mar','NV','S_mid',130),2)} contro ${fx(lossAt(D.loss_abs,'ott–mar','V','S_mid',130),2)} mm/g a 130 mm d'inverno, ${fx(lossAt(D.loss_abs,'apr–set','NV','S_mid',130),2)} contro ${fx(lossAt(D.loss_abs,'apr–set','V','S_mid',130),2)} d'estate). A parità di invaso relativo il disboscato perde di più, perché a pari frazione del proprio campo ha più acqua. Il prelievo diurno del bosco si vede a marzo–aprile (${fx(upt('V','35',3),2)} mm/g a 35 cm) e poi si spegne da maggio: il suolo è già secco perché d'inverno ha ricevuto meno. <b>L'evapotraspirazione del bosco che si vede nel suolo non è più forte di quella del disboscato; quello che cambia lo stato del suolo è l'acqua che non entra.</b> L'intercettazione è anch'essa evaporazione, ma dalla chioma, prima che l'acqua arrivi a terra.`;
  $('rangeTxt').innerHTML = `A 15 e a 30/35 cm il 1° percentile è quasi lo stesso nelle due parcelle (${fx(r15N.q[0],3)} e ${fx(r15V.q[0],3)}; ${fx(r30N.q[0],3)} e ${fx(r30V.q[0],3)}): d'estate entrambi i suoli si seccano fino allo stesso limite. Il bosco non arriva ai valori alti (99° percentile ${fx(r15N.q[6],3)} contro ${fx(r15V.q[6],3)} a 15 cm). A 60 cm il bosco è più secco anche al minimo (${fx(r60V.q[0],3)} contro ${fx(r60N.q[0],3)}): è l'unico segnale di un prelievo radicale più profondo. Una parte di questa differenza può dipendere dal terreno, perché il sensore a 60 cm del bosco ha un θ vicino alla saturazione più basso (${fx(TS.V['60'].theta_star,3)} contro ${fx(TS.NV['60'].theta_star,3)}).`;
  const syn = (st,I,C,k) => { const r = M.synthetic.find(x => x.state===st && x.I===I && x.C===C); return r ? r[k].sat_h : null; };
  const st2 = synStates[1];
  $('satTxt').innerHTML = `θ* = soglia di quasi saturazione di ogni sensore del disboscato: ${Math.round(IC.near_sat_q*100)}° percentile di θ nelle ore con suzione sotto ${fx(IC.near_sat_s_kPa,0)} kPa (${fx(TS.NV['15'].theta_star,3)} · ${fx(TS.NV['30'].theta_star,3)} · ${fx(TS.NV['60'].theta_star,3)} a 15 · 30 · 60 cm). Con lo stato iniziale «${st2}» e 2 mm/h il terreno senza chioma arriva a θ* in ${syn(st2,2,0,15)}, ${syn(st2,2,0,30)} e ${syn(st2,2,0,60)} ore; con la chioma in ${syn(st2,2,Cex,15)}, ${syn(st2,2,Cex,30)} e ${syn(st2,2,Cex,60)} ore. Partendo dallo stato secco di fine estate servono ${syn(synStates[0],2,0,15)}, ${syn(synStates[0],2,0,30)} e ${syn(synStates[0],2,0,60)} ore; partendo dallo stato umido d'inverno ${syn(synStates[2],2,0,15)}, ${syn(synStates[2],2,0,30)} e ${syn(synStates[2],2,0,60)}. Con 10 mm/h il ritardo dovuto alla chioma scende a ${Math.min(...['15','30','60'].map(k=>syn(st2,10,Cex,k)-syn(st2,10,0,k)))}–${Math.max(...['15','30','60'].map(k=>syn(st2,10,Cex,k)-syn(st2,10,0,k)))} ore: <b>con le piogge intense l'intercettazione ritarda poco la saturazione</b>; conta di più lo stato iniziale.`;
  const cN30 = SEN('NV','30'), cN60 = SEN('NV','60'), cV35 = SEN('V','35'), cV60 = SEN('V','60'), cN15 = SEN('NV','15'), cV15 = SEN('V','15');
  $('clDef').innerHTML = `livelli = massimi della densità di θ orario da ottobre ad aprile (nucleo gaussiano di larghezza ${fx(WC.config.bw,3)} m³/m³, stessa per tutti i sensori); i confini fra livelli sono i minimi della densità`;
  $('clTxt').innerHTML = `<b>Disboscato:</b> a 30 cm tre livelli, secco di fine estate (${fx(cN30.clusters.modes[0],3)}), umido (${fx(cN30.clusters.modes[1],3)}, ${pc(cN30.clusters.share[1])} delle ore) e quasi saturo (${fx(cN30.clusters.modes[2],3)}, ${pc(cN30.clusters.share[2])}); a 60 cm il livello umido ${fx(cN60.clusters.modes[1],3)} raccoglie il ${pc(cN60.clusters.share[1])} delle ore. Dopo ogni evento il suolo drena e torna lì: è uno stato di equilibrio (capacità di campo) che si raggiunge a inizio stagione e si tiene tutto l'inverno. A 15 cm c'è un solo livello (${fx(cN15.clusters.modes[0],3)}): i valori alti sono picchi di poche ore, non uno stato. <b>Bosco:</b> a 35 e 60 cm θ si distribuisce su quattro livelli (35 cm: ${cV35.clusters.modes.map(v=>fx(v,3)).join(', ')}; 60 cm: ${cV60.clusters.modes.map(v=>fx(v,3)).join(', ')}) senza uno dominante: ogni evento grande alza il suolo di un gradino, poi il suolo ridiscende. A 60 cm il bosco passa il ${pc(cV60.clusters.share[1])} delle ore sul livello ${fx(cV60.clusters.modes[1],3)} e solo l'${pc(cV60.clusters.share[3])} sul più alto. I livelli sono stabili cambiando la larghezza del nucleo (${WC.config.bw_sens.map(v=>fx(v,3)).join(' e ')}), salvo un livello in più o in meno a 30/35 cm.`;
  const R = (s,k,c) => cellOf(s,k,c,'prima risposta');
  $('rspTxt').innerHTML = `<b>Stato iniziale.</b> Più il suolo è umido all'inizio, più eventi rispondono e meno pioggia serve. A 15 cm, dal terzile secco a quello umido, la pioggia per la prima risposta scende da ${fx(R('NV','15',0).P_med,0)} a ${fx(R('NV','15',2).P_med,0)} mm senza vegetazione e da ${fx(R('V','15',0).P_med,0)} a ${fx(R('V','15',2).P_med,0)} mm nel bosco; gli eventi con risposta passano dal ${pc(R('NV','15',0).frac)} al ${pc(R('NV','15',2).frac)} e dal ${pc(R('V','15',0).frac)} al ${pc(R('V','15',2).frac)}. A pari terzile il bosco ha bisogno di 2–4 volte la pioggia del disboscato. <b>Livelli.</b> A 30 cm il disboscato, partendo dal terzile intermedio, arriva al livello umido in ${cellOf('NV','30',1,'livello 2').n_hit} eventi su ${cellOf('NV','30',1,'livello 2').n_cand} (${fx(cellOf('NV','30',1,'livello 2').h_med,0)} ore, ${fx(cellOf('NV','30',1,'livello 2').P_med,0)} mm); partendo da lì arriva al livello quasi saturo in ${cellOf('NV','30',2,'livello 3').n_hit} su ${cellOf('NV','30',2,'livello 3').n_cand} (${fx(cellOf('NV','30',2,'livello 3').h_med,0)} ore, ${fx(cellOf('NV','30',2,'livello 3').P_med,0)} mm). Il bosco a 35 cm, partendo dal terzile intermedio, arriva al livello ${fx(cV35.clusters.modes[3],3)} in ${cellOf('V','35',1,'livello 4').n_hit} eventi su ${cellOf('V','35',1,'livello 4').n_cand} (${fx(cellOf('V','35',1,'livello 4').h_med,0)} ore, ${fx(cellOf('V','35',1,'livello 4').P_med,0)} mm); partendo dal terzile secco non va oltre il primo gradino. A 60 cm il bosco non arriva mai al livello più alto se non parte già umido. I tempi in ore dipendono anche da come è distribuita la pioggia nell'evento: la pioggia necessaria è l'indicatore più stabile. Ogni casella si basa su 3–16 eventi.`;
  const mo = M.obs;
  $('mTxt').innerHTML = `Con il serbatoio di chioma, sullo stesso terreno, il numero di eventi con risposta a 30 e 60 cm scende da ${mC(0).resp['30']} e ${mC(0).resp['60']} a ${m15.resp['30']} e ${m15.resp['60']} (C = 15 mm), come nel bosco misurato (${mo.resp.V35} e ${mo.resp.V60}). Il ritardo in pioggia a 15 cm (${fx(m15.dPg_on15_med,0)}–${fx(m20.dPg_on15_med,0)} mm) è nell'intervallo misurato. L'acqua accumulata scende al ${pc(m15.ratio)} (C = 15 mm) e al ${pc(m20.ratio)} (C = 20 mm) di quella con pioggia lorda; nel bosco misurato è il ${pc(mo.ratio)} di quella del disboscato. Il serbatoio spiega quindi il ritardo e la maggior parte della differenza, non tutta. Per il resto restano: terreno diverso nelle due parcelle (curve di ritenzione e θ* diversi), prelievo radicale durante le 24 ore dopo l'evento, acqua che scende lungo i tronchi e le radici fuori dalla verticale dei sensori. Per arrivare al ${pc(mo.ratio)} con il solo serbatoio servirebbe C ≈ 30 mm, troppo per chioma e lettiera.`;
  $('notes').innerHTML = [
    `<b>Invaso.</b> 0–75 cm con spessori ${Object.values(IC.layers_cm.NV).join(', ')} cm in entrambe le parcelle (stesso schema della sezione 5 della scheda di confronto), quindi i valori in mm differiscono un poco da quelli della sezione 4 di quella scheda, che usa spessori diversi per il bosco.`,
    `<b>Soglia di quasi saturazione.</b> Con il 50° percentile invece del ${Math.round(IC.near_sat_q*100)}° le soglie salgono (per esempio ${fx(TS.NV['15'].theta_star,3)} → 0,167 a 15 cm senza vegetazione) e le frequenze calano, ma l'ordine resta: il bosco arriva a θ* a 35 e 60 cm solo negli eventi da oltre 80 mm, con 76–84 mm di pioggia contro 29–69 mm del disboscato.`,
    `<b>Livelli di θ.</b> Raggruppamento per massimi della densità (nucleo gaussiano di ${fx(WC.config.bw,3)} m³/m³ sulle ore da ottobre ad aprile, una ora su ${WC.config.kde_stride_h}); un massimo conta se la densità vi supera il ${Math.round(WC.config.min_rel*100)}% del massimo assoluto. Obiettivi: i livelli umidi (tutti tranne il più basso, che è lo stato secco di fine estate), il 90° percentile dove c'è un solo livello (15 cm) e il 99° percentile (picco). Stato iniziale: terzili di θ all'ora prima della pioggia, sugli eventi del sensore. Un evento che parte già sopra l'obiettivo è segnato «già» e non entra nella percentuale.`,
    `<b>Ritardo e selezione.</b> Il ritardo in pioggia si calcola sugli eventi in cui rispondono entrambi i sensori: sono gli eventi più grandi. Negli eventi piccoli il bosco spesso non risponde affatto, quindi il ritardo medio reale è maggiore di quello in tabella.`,
    `<b>Modello.</b> Il terreno è quello del disboscato (M7: matrice, A2 diviso a 45 cm, superficie più secca all'inizio, flusso preferenziale che dipende dallo stato; J ${fx(M.M7.Jcal,2)} in calibrazione, ${fx(M.M7.Jval,2)} in validazione, eventi estivi esclusi). Il serbatoio di chioma parte vuoto all'inizio della finestra, evapora alla evaporazione potenziale dell'ora e rilascia subito l'eccedenza (nessun ritardo di gocciolamento). C raccoglie chioma e lettiera. Gli eventi estivi sono esclusi dal confronto.`,
    `<b>Prelievo diurno.</b> Differenza fra la perdita di giorno (9–19) e quella attesa dal tasso notturno (21–7), con la correzione per la temperatura; 15 cm escluso per l'artefatto termico. I punti sono medie mensili con errore standard, da marzo a ottobre: d'inverno il drenaggio domina la perdita notturna e il metodo non è affidabile.`
  ].map(x => '<li>'+x+'</li>').join('');
}

function tables(){
  // storage
  let h = `<thead><tr><th>Eventi</th><th>Parcella</th><th>Accumulata / pioggia</th><th>Pendenza b <span class="muted">(95%)</span></th><th>Soglia [mm]</th></tr></thead><tbody>`;
  for (const k of ['tutti','ott–mar','apr–set']) { const s = SG[k];
    ['NV','V'].forEach((q,i) => { const f = s.fit[q];
      h += `<tr><td>${i===0?`${k} <span class="muted">(${s.n} eventi, ${fx(s.P_mm,0)} mm)</span>`:''}</td><td>${pill(q)}</td><td class="num">${pc(s['frac_'+q])}</td><td class="num">${fx(f.slope,2)} <span class="muted">(${fx(f.slope_ci[0],2)}–${fx(f.slope_ci[1],2)})</span></td><td class="num">${fx(f.P0_mm,0)}</td></tr>`; }); }
  $('stoTable').innerHTML = h + `</tbody><tfoot><tr><td colspan="5" class="muted" style="white-space:normal;text-align:left">accumulata = Σ aumento d'invaso / Σ pioggia; retta ΔS = a + b·P sugli eventi, intervallo da bootstrap sugli eventi; soglia = −a/b, pioggia sotto la quale l'invaso non cresce</td></tr></tfoot>`;
  // onset
  h = `<thead><tr><th>Profondità</th><th>Eventi con risposta <span class="muted">senza veg. · vegetata</span></th><th>Pioggia alla risposta [mm] <span class="muted">senza veg. · vegetata</span></th><th>Ore alla risposta <span class="muted">senza veg. · vegetata</span></th><th>Ritardo del bosco [mm di pioggia]</th><th>Ritardo del bosco [ore]</th></tr></thead><tbody>`;
  PAIRS.forEach((p,j) => { const s = pairStat(j,'tutti');
    h += `<tr><td>${PLAB[j]}</td><td class="num">${s.n_both+s.only_NV} · ${s.n_both+s.only_V} <span class="muted">su ${s.n_events}</span></td><td class="num">${fx(s.Pon_NV_med,0)} · ${fx(s.Pon_V_med,0)}</td><td class="num">${fx(s.lag_NV_h_med,0)} · ${fx(s.lag_V_h_med,0)}</td><td class="num">${fx(s.dPon_med,0)} <span class="muted">(${fx(s.dPon_ci&&s.dPon_ci[0],0)}–${fx(s.dPon_ci&&s.dPon_ci[1],0)})</span></td><td class="num">${fx(s.dlag_h_med,0)} <span class="muted">(${fx(s.dlag_h_ci&&s.dlag_h_ci[0],0)}–${fx(s.dlag_h_ci&&s.dlag_h_ci[1],0)})</span></td></tr>`; });
  $('onTable').innerHTML = h + `</tbody><tfoot><tr><td colspan="6" class="muted" style="white-space:normal;text-align:left">mediane sugli eventi in cui rispondono entrambi; ritardo = mediana delle differenze evento per evento (bosco − disboscato), fra parentesi l'intervallo al 95% da bootstrap sugli eventi</td></tr></tfoot>`;
  // ranges
  h = `<thead><tr><th>Profondità</th><th>Parcella</th><th>1° · 50° · 99° percentile</th><th>Escursione 1°–99° · 5°–95°</th><th>Ore con s ≤ ${fx(IC.near_sat_s_kPa,0)} kPa</th></tr></thead><tbody>`;
  PAIRS.forEach((p,j) => ['NV','V'].forEach((s,q) => { const r = rng(s,`${p[0]}/${p[1]}`), k = p[q];
    h += `<tr><td>${q===0?PLAB[j]:''}</td><td>${pill(s)}</td><td class="num">${fx(r.q[0],3)} · ${fx(r.q[3],3)} · ${fx(r.q[6],3)}</td><td class="num">${fx(r.range_99_01,3)} · ${fx(r.range_95_05,3)}</td><td class="num">${pc(hoursSat(s,k))}</td></tr>`; }));
  ['NV','V'].forEach((s,q) => { const r = rng(s,'invaso 0–75 cm');
    h += `<tr><td>${q===0?'invaso 0–75 cm [mm]':''}</td><td>${pill(s)}</td><td class="num">${fx(r.q[0],0)} · ${fx(r.q[3],0)} · ${fx(r.q[6],0)}</td><td class="num">${fx(r.range_99_01,0)} · ${fx(r.range_95_05,0)}</td><td class="num">–</td></tr>`; });
  $('rangeTable').innerHTML = h + '</tbody>';
  // clusters
  h = `<thead><tr><th>Profondità</th><th>Parcella</th><th>Livelli di θ <span class="muted">(quota delle ore)</span></th><th>Confini</th><th>Picco (99° perc.)</th><th>Terzili di θ all'inizio degli eventi</th></tr></thead><tbody>`;
  PAIRS.forEach((p,j) => ['NV','V'].forEach((s,q) => { const c = SEN(s,p[q]);
    h += `<tr><td>${q===0?PLAB[j]:''}</td><td>${pill(s)}</td><td class="num">${c.clusters.modes.map((m,i)=>`${fx(m,3)} <span class="muted">(${pc(c.clusters.share[i])})</span>`).join(' · ')}</td><td class="num">${c.clusters.cuts.length?c.clusters.cuts.map(v=>fx(v,3)).join(' · '):'–'}</td><td class="num">${fx(c.peak,3)}</td><td class="num">${c.init_bounds.map(v=>fx(v,3)).join(' · ')}</td></tr>`; }));
  $('clTable').innerHTML = h + '</tbody>';
  // model table
  const mo = M.obs;
  h = `<thead><tr><th>Ingresso al suolo</th><th>Pioggia che arriva al suolo</th><th>Acqua accumulata (rispetto a C = 0)</th><th>Eventi con risposta 15 · 30 · 60 cm</th><th>Eventi a θ* 15 · 30 · 60 cm</th><th>Pioggia in più per la risposta a 15 cm [mm]</th></tr></thead><tbody>`;
  for (const r of msum) h += `<tr${r.C===Cex?' style="font-weight:600"':''}><td>${r.C===0?'pioggia lorda (C = 0)':`chioma C = ${fx(r.C,0)} mm`}</td><td class="num">${pc(r.input_frac)}</td><td class="num">${pc(r.ratio)}</td><td class="num">${r.resp['15']} · ${r.resp['30']} · ${r.resp['60']}</td><td class="num">${r.sat['15']} · ${r.sat['30']} · ${r.sat['60']}</td><td class="num">${fx(r.dPg_on15_med,0)}</td></tr>`;
  h += `<tr><td>misurato: bosco rispetto al disboscato</td><td class="num">–</td><td class="num">${pc(mo.ratio)}</td><td class="num">${mo.resp.V15}/${mo.valid.V15} · ${mo.resp.V35} · ${mo.resp.V60}</td><td class="num">–</td><td class="num">${fx(mo.dPon15.med,0)} <span class="muted">(${fx(mo.dPon15.ci[0],0)}–${fx(mo.dPon15.ci[1],0)})</span></td></tr>`;
  h += `<tr><td>misurato: disboscato</td><td class="num">–</td><td class="num">–</td><td class="num">${mo.resp.NV15} · ${mo.resp.NV30} · ${mo.resp.NV60}</td><td class="num">–</td><td class="num">–</td></tr>`;
  $('mTable').innerHTML = h + `</tbody><tfoot><tr><td colspan="6" class="muted" style="white-space:normal;text-align:left">${mo.n} eventi da ottobre a maggio (estivi esclusi); stessa definizione di risposta (θ + ${fx(IC.onset_dtheta,3)}) e di θ* dei dati, sul θ simulato riportato alla scala di ogni sensore del disboscato</td></tr></tfoot>`;
  // synthetic table
  $('synSel').innerHTML = synStates.map((s,i) => `<option value="${i}"${i===1?' selected':''}>${s}</option>`).join('');
}

function synTable(){
  const st = synStates[+$('synSel').value], rows = M.synthetic.filter(r => r.state===st);
  const Is = [...new Set(rows.map(r => r.I))], r0 = rows[0];
  let h = `<thead><tr><th>Intensità [mm/h]</th>${['15','30','60'].map(k=>`<th>${k} cm: senza · con chioma [h]</th>`).join('')}</tr></thead><tbody>`;
  for (const I of Is) { const a = rows.find(r=>r.I===I && r.C===0), b = rows.find(r=>r.I===I && r.C===Cex);
    h += `<tr><td class="num">${fx(I,0)}</td>${['15','30','60'].map(k => `<td class="num">${a[k].sat_h==null?'oltre 120':a[k].sat_h} · ${b[k].sat_h==null?'oltre 120':b[k].sat_h}</td>`).join('')}</tr>`; }
  $('synTable').innerHTML = h + `</tbody><tfoot><tr><td colspan="4" class="muted" style="white-space:normal;text-align:left">stato iniziale misurato il ${dIt(r0.t0)}: θ = ${fx(r0.th0['15'],3)} · ${fx(r0.th0['30'],3)} · ${fx(r0.th0['60'],3)} a 15 · 30 · 60 cm; chioma C = ${Cex} mm; ore dall'inizio della pioggia</td></tr></tfoot>`;
}

function plots(){
  const fg=css('--fg'), mu=css('--muted'), pn=css('--panel'), cc={NV:css('--nv'),V:css('--veg')}, rain=css('--wet'), DR=DRAMP();
  // 1 storage vs rain
  { const tr=[], ev=D.events.filter(e=>e.dS_NV!=null && e.dS_V!=null), xmax=Math.ceil(Math.max(...ev.map(e=>e.P))/10)*10;
    for (const s of ['NV','V']) for (const [lab,f,open] of [['ott–mar',e=>e.season==='ott–mar',false],['apr–set',e=>e.season!=='ott–mar',true]]) { const E=ev.filter(f);
      tr.push({type:'scatter',mode:'markers',x:E.map(e=>e.P),y:E.map(e=>e['dS_'+s]),text:E.map(e=>dIt(e.d)),name:`${LABEL[s]} · ${lab}`,legendgroup:s,
        marker:{size:9,symbol:open?'circle-open':'circle',color:cc[s],line:{width:open?1.8:1,color:open?cc[s]:pn}},hovertemplate:'%{text}<br>pioggia %{x:.0f} mm<br>accumulata %{y:.0f} mm<extra>'+LABEL[s]+'</extra>'}); }
    for (const s of ['NV','V']) { const f=SG.tutti.fit[s], x0=Math.max(0,f.P0_mm);
      tr.push({type:'scatter',mode:'lines',x:[x0,xmax],y:[f.intercept+f.slope*x0,f.intercept+f.slope*xmax],name:`retta ${s==='NV'?'senza veg.':'vegetata'}: ${fx(f.slope,2)}·(P − ${fx(f.P0_mm,0)})`,line:{color:cc[s],width:2,dash:'dash'},hoverinfo:'skip'}); }
    tr.push({type:'scatter',mode:'lines',x:[0,xmax],y:[0,xmax],name:'accumulata = pioggia',line:{color:mu,width:1,dash:'dot'},hoverinfo:'skip'});
    const L=base('pioggia dell\'evento [mm]','aumento d\'invaso 0–75 cm [mm]'); L.legend.font.size=10; L.margin.t=80; L.xaxis.range=[0,xmax]; L.yaxis.range=[-5,xmax];
    Plotly.react($('stoPlot'),tr,L,cfgP); }
  // 2 onset dumbbell
  { const tr=[], ann=[];
    PAIRS.forEach((p,j) => { const ev=D.events.filter(e=>e['NV'+p[0]] && e['V'+p[1]] && e['NV'+p[0]].on_P!=null && e['V'+p[1]].on_P!=null);
      const xs=[], ys=[]; ev.forEach((e,i) => { const dx=((i%5)-2)*0.025; xs.push(j-0.18+dx, j+0.18+dx, null); ys.push(e['NV'+p[0]].on_P, e['V'+p[1]].on_P, null); });
      tr.push({type:'scatter',mode:'lines',x:xs,y:ys,line:{color:mu,width:0.8},opacity:0.5,showlegend:false,hoverinfo:'skip'});
      for (const [s,k,off] of [['NV',p[0],-0.18],['V',p[1],0.18]])
        tr.push({type:'scatter',mode:'markers',x:ev.map((e,i)=>j+off+((i%5)-2)*0.025),y:ev.map(e=>e[s+k].on_P),text:ev.map(e=>`${dIt(e.d)} · ${fx(e.P,0)} mm · ${e[s+k].on_h} h`),name:LABEL[s],legendgroup:s,showlegend:j===0,
          marker:{size:8,color:cc[s],line:{width:1,color:pn}},hovertemplate:'%{text}<br>pioggia alla risposta %{y:.1f} mm<extra>'+LABEL[s]+' '+k+' cm</extra>'});
      const st=pairStat(j,'tutti');
      for (const [s,v,off] of [['NV',st.Pon_NV_med,-0.18],['V',st.Pon_V_med,0.18]])
        tr.push({type:'scatter',mode:'lines',x:[j+off-0.11,j+off+0.11],y:[v,v],line:{color:cc[s],width:4},showlegend:false,hovertemplate:`mediana ${fx(v,1)} mm<extra>${LABEL[s]}</extra>`});
      ann.push({x:j,y:1,yref:'paper',yanchor:'bottom',showarrow:false,text:`rispondono ${st.n_both+st.only_NV} · ${st.n_both+st.only_V} su ${st.n_events}`,font:{size:10,color:mu}}); });
    const L=base('','pioggia dall\'inizio dell\'evento alla prima risposta [mm]'); L.xaxis.tickvals=[0,1,2]; L.xaxis.ticktext=PLAB; L.xaxis.range=[-0.6,2.6]; L.annotations=ann; L.margin.t=56; L.legend.y=1.09;
    L.yaxis.rangemode='tozero';
    Plotly.react($('onPlot'),tr,L,cfgP); }
  // 3 budget
  { const cats=['ott–mar','apr–set'], xl=[], yN=[], yV=[];
    for (const k of cats) { const b=bud(k); xl.push(`giorni di pioggia<br>${k}`,`giorni asciutti<br>${k}`); yN.push(b.gainNV_wet_mm,-b.lossNV_dry_mm); yV.push(b.gainV_wet_mm,-b.lossV_dry_mm); }
    const tr=[['NV',yN],['V',yV]].map(([s,y]) => ({type:'bar',x:xl,y,name:LABEL[s],marker:{color:cc[s],cornerradius:4,line:{width:2,color:pn}},text:y.map(v=>(v>0?'+':'')+Math.round(v)),textposition:'outside',textfont:{size:11,color:fg},cliponaxis:false,hovertemplate:'%{x}<br>%{y:.0f} mm<extra>'+LABEL[s]+'</extra>'}));
    const L=base('','variazione d\'invaso 0–75 cm [mm]'); L.barmode='group'; L.bargap=0.3; L.bargroupgap=0.08; L.yaxis.zeroline=true; L.yaxis.zerolinecolor=mu; L.margin.t=40;
    const ym=Math.max(...yN.map(Math.abs),...yV.map(Math.abs))*1.15; L.yaxis.range=[-ym,ym];
    Plotly.react($('budPlot'),tr,L,cfgP); }
  // uptake by month: dot plot, mean +- standard error, March-October (winter unreliable)
  { const tr=[], months=[3,4,5,6,7,8,9,10]; const series=[['NV','30',-0.27,'circle'],['NV','60',-0.09,'circle-open'],['V','35',0.09,'diamond'],['V','60',0.27,'diamond-open']];
    for (const [s,k,off,sym] of series) { const rows=D.uptake.filter(r=>r.site===s && r.depth===k && months.includes(r.month)).sort((a,b)=>a.month-b.month);
      tr.push({type:'scatter',mode:'markers',x:rows.map(r=>months.indexOf(r.month)+off),y:rows.map(r=>r.mm_d),name:`${LABEL[s]} · ${k} cm`,
        marker:{size:10,symbol:sym,color:cc[s],line:{width:sym.endsWith('open')?2:1,color:sym.endsWith('open')?cc[s]:pn}},
        error_y:{type:'data',array:rows.map(r=>r.sd/Math.sqrt(r.n)),color:cc[s],thickness:1.3,width:0},customdata:rows.map(r=>[MON[r.month-1],r.n]),
        hovertemplate:'%{customdata[0]}: %{y:.2f} mm/g<br>%{customdata[1]} giorni<extra>'+LABEL[s]+' '+k+' cm</extra>'}); }
    const L=base('mese','prelievo diurno [mm/g], media ± errore standard'); L.xaxis.tickvals=months.map((_,i)=>i); L.xaxis.ticktext=months.map(m=>MON[m-1]); L.xaxis.range=[-0.6,months.length-0.4];
    L.legend.font.size=10; L.margin.t=56; L.yaxis.zeroline=true; L.yaxis.zerolinecolor=mu;
    Plotly.react($('upPlot'),tr,L,cfgP); }
  // loss functions
  for (const [id,arr,key,xt] of [['lossAbs',D.loss_abs,'S_mid','invaso 0–75 cm [mm]'],['lossRel',D.loss_rel,'rel_mid','invaso relativo (fra 1° e 99° percentile della parcella)']]) {
    const tr=[]; for (const s of ['NV','V']) for (const [sea,dash] of [['ott–mar','solid'],['apr–set','dash']]) { const r=arr.filter(x=>x.site===s && x.season===sea).sort((a,b)=>a[key]-b[key]);
      tr.push({type:'scatter',mode:'lines+markers',x:r.map(x=>x[key]),y:r.map(x=>x.loss_mm_d),name:`${LABEL[s]} · ${sea}`,line:{color:cc[s],width:2,dash},marker:{size:8,color:cc[s],line:{width:1,color:pn}},
        customdata:r.map(x=>x.n),hovertemplate:`${key==='S_mid'?'%{x:.0f} mm':'%{x:.2f}'}<br>perdita %{y:.2f} mm/g<br>%{customdata} giorni<extra>${LABEL[s]} ${sea}</extra>`}); }
    const L=base(xt,'perdita d\'invaso [mm/g]'); L.legend.font.size=10; L.margin.t=56; L.yaxis.rangemode='tozero';
    Plotly.react($(id),tr,L,cfgP); }
  // 4 ranges (box from precomputed quantiles)
  { const tr=['NV','V'].map((s,q) => { const R=PAIRS.map(p=>rng(s,`${p[0]}/${p[1]}`));
      return {type:'box',x:PLAB,q1:R.map(r=>r.q[2]),median:R.map(r=>r.q[3]),q3:R.map(r=>r.q[4]),lowerfence:R.map(r=>r.q[0]),upperfence:R.map(r=>r.q[6]),name:LABEL[s],offsetgroup:s,
        marker:{color:cc[s]},line:{color:cc[s],width:1.5},fillcolor:cc[s]+'40',boxpoints:false,hoverinfo:'y'}; });
    PAIRS.forEach((p,j) => ['NV','V'].forEach((s,q) => tr.push({type:'scatter',mode:'markers',x:[PLAB[j]],y:[TS[s][p[q]].theta_star],xaxis:'x',offsetgroup:s,name:'θ*',legendgroup:'ts',showlegend:j===0&&q===0,
      marker:{symbol:'line-ew-open',size:22,color:fg,line:{width:2.5,color:fg}},hovertemplate:`θ* = %{y:.3f}<extra>${LABEL[s]} ${p[q]} cm</extra>`})));
    const L=base('','θ [m³/m³]'); L.boxmode='group'; L.scattermode='group'; L.boxgap=0.35; L.boxgroupgap=0.15; L.margin.t=40;
    Plotly.react($('rangePlot'),tr,L,cfgP); }
  clPlots();
  synPlot(); exPlot();
  // 6 model vs C
  { const xs=msum.map(r=>r.C), mo=M.obs;
    const tr=[{type:'scatter',mode:'lines+markers',x:xs,y:msum.map(r=>100*r.ratio),name:'modello, stesso terreno',line:{color:cc.V,width:2.5},marker:{size:9,color:cc.V,line:{width:1,color:pn}},hovertemplate:'C = %{x} mm<br>%{y:.0f}% dell\'acqua con pioggia lorda<extra></extra>'},
      {type:'scatter',mode:'lines',x:[0,Math.max(...xs)],y:[100*mo.ratio,100*mo.ratio],name:'misurato: bosco / disboscato',line:{color:fg,width:1.5,dash:'dash'},hoverinfo:'skip'}];
    const L=base('capacità del serbatoio di chioma C [mm]','acqua accumulata [% di C = 0]'); L.yaxis.range=[0,105];
    Plotly.react($('mC'),tr,L,cfgP);
    const ok=msum.filter(r=>r.C>0), ci=mo.dPon15.ci;
    const tr2=[{type:'scatter',mode:'lines',x:[0,Math.max(...xs),Math.max(...xs),0],y:[ci[0],ci[0],ci[1],ci[1]],fill:'toself',fillcolor:'rgba(128,128,128,0.18)',line:{width:0},name:'misurato, intervallo al 95%',hoverinfo:'skip'},
      {type:'scatter',mode:'lines',x:[0,Math.max(...xs)],y:[mo.dPon15.med,mo.dPon15.med],name:`misurato: ${fx(mo.dPon15.med,1)} mm`,line:{color:fg,width:1.5,dash:'dash'},hoverinfo:'skip'},
      {type:'scatter',mode:'lines+markers',x:[0].concat(ok.map(r=>r.C)),y:[0].concat(ok.map(r=>r.dPg_on15_med)),name:'modello, stesso terreno',line:{color:cc.V,width:2.5},marker:{size:9,color:cc.V,line:{width:1,color:pn}},hovertemplate:'C = %{x} mm<br>%{y:.1f} mm in più<extra></extra>'}];
    const L2=base('capacità del serbatoio di chioma C [mm]','pioggia lorda in più per la risposta a 15 cm [mm]'); L2.yaxis.rangemode='tozero';
    Plotly.react($('mOn'),tr2,L2,cfgP); }
}

const MLAB = {frac:'% di eventi in cui θ ci arriva', h:'ore dall\'inizio della pioggia (mediana)', P:'pioggia caduta [mm] (mediana)'};
const mval = (c,m) => c==null ? null : m==='frac' ? (c.frac==null?null:100*c.frac) : m==='h' ? c.h_med : c.P_med;
const mtxt = (c,m) => { if(!c.n_cand) return 'già'; const v=mval(c,m); return (v==null?'–':m==='frac'?Math.round(v)+'%':m==='h'?Math.round(v)+' h':Math.round(v)+' mm')+`<br>${c.n_hit}/${c.n_cand}`; };
function clPlots(){
  const fg=css('--fg'), mu=css('--muted'), pn=css('--panel'), gr=css('--grid'), ln=css('--line'), cc={NV:css('--nv'),V:css('--veg')}, m=metric(), DR=DRAMP();
  PAIRS.forEach((p,j) => {
    // densities
    const tr=[], shapes=[];
    ['NV','V'].forEach((s,q) => { const c=SEN(s,p[q]);
      tr.push({type:'scatter',mode:'lines',x:c.density.theta,y:c.density.dens,name:`${LABEL[s]} · ${p[q]} cm`,line:{color:cc[s],width:2.2},fill:'tozeroy',fillcolor:cc[s]+'22',hovertemplate:'θ %{x:.3f}<extra>'+LABEL[s]+'</extra>'});
      tr.push({type:'scatter',mode:'markers+text',x:c.clusters.modes,y:c.clusters.rel,text:c.clusters.modes.map(v=>fx(v,3)),textposition:'top center',textfont:{size:10,color:cc[s]},cliponaxis:false,
        marker:{size:9,color:cc[s],line:{width:1,color:pn}},showlegend:false,customdata:c.clusters.share.map(v=>Math.round(100*v)),hovertemplate:'livello %{x:.3f}<br>%{customdata}% delle ore<extra>'+LABEL[s]+'</extra>'});
      c.clusters.cuts.forEach(v => shapes.push({type:'line',x0:v,x1:v,y0:0,y1:1,yref:'paper',line:{color:cc[s],width:1,dash:'dot'}})); });
    const L=base('θ [m³/m³]','densità (massimo = 1)'); L.shapes=shapes; L.yaxis.range=[0,1.22]; L.legend.font.size=10; L.margin.t=40;
    Plotly.react($('cl-'+j),tr,L,cfgP);
    // first response by initial class
    const tb=['NV','V'].map((s,q) => { const c=SEN(s,p[q]), cells=[0,1,2].map(k=>cellOf(s,p[q],k,'prima risposta'));
      return {type:'bar',x:ICLS,y:cells.map(x=>mval(x,m)),name:`${LABEL[s]} · ${p[q]} cm`,marker:{color:cc[s],cornerradius:4,line:{width:2,color:pn}},
        text:cells.map(x=>`${x.n_hit}/${x.n_cand}`),textposition:'outside',textfont:{size:10,color:fg},cliponaxis:false,
        customdata:[0,1,2].map(k=>`θ0 ${fx(c.init_bounds[k],3)}–${fx(c.init_bounds[k+1],3)}`),hovertemplate:'%{x} (%{customdata})<br>%{y:.0f}<extra>'+LABEL[s]+'</extra>'}; });
    const Lb=base('stato iniziale (terzile di θ0 del sensore)',MLAB[m]); Lb.barmode='group'; Lb.bargap=0.3; Lb.bargroupgap=0.08; Lb.legend.font.size=10; Lb.margin.t=46;
    if(m==='frac') Lb.yaxis.range=[0,118]; else Lb.yaxis.rangemode='tozero';
    Plotly.react($('rsp-'+j),tb,Lb,cfgP);
    // matrices: initial class x target, NV left, V right
    const th=[], ann=[];
    const zall=['NV','V'].flatMap((s,q)=>SEN(s,p[q]).matrix.flatMap(r=>r.cells.map(x=>x.n_cand?mval(x,m):null))).filter(v=>v!=null), zmx=m==='frac'?100:Math.max(...zall);   // one colour scale for both plots
    ['NV','V'].forEach((s,q) => { const c=SEN(s,p[q]), tg=c.matrix[0].cells.map(x=>x.target), xl=c.matrix[0].cells.map(x=>x.theta==null?'risposta':`${x.target==='picco'?'picco':x.target==='umido'?'umido':'liv.'} ${fx(x.theta,3)}`);
      const z=c.matrix.map(r=>r.cells.map(x=>x.n_cand?mval(x,m):null)), txt=c.matrix.map(r=>r.cells.map(x=>mtxt(x,m)));
      const rng0=c.matrix.map(r=>r.cells.map(()=>`θ0 ${fx(r.theta0_range[0],3)}–${fx(r.theta0_range[1],3)}`));
      th.push({type:'heatmap',x:xl,y:ICLS,z,text:txt,customdata:rng0,texttemplate:'%{text}',textfont:{size:xl.length>4?9:10},xaxis:q?'x2':'x',yaxis:q?'y2':'y',xgap:2,ygap:2,
        colorscale:[[0,isDark()?'#1c2633':'#eaf2fc'],[1,isDark()?DR[0]:DR[2]]],zmin:0,zmax:zmx,showscale:false,hoverongaps:false,
        hovertemplate:'%{y} (%{customdata})<br>%{x}<br>%{text}<extra>'+LABEL[s]+'</extra>'});
      ann.push({text:`<b>${LABEL[s]}</b> · ${p[q]} cm`,x:q?0.76:0.24,xref:'paper',xanchor:'center',y:1.01,yref:'paper',yanchor:'bottom',showarrow:false,font:{size:11,color:cc[s]}}); });
    const ax=(dom)=>({domain:dom,gridcolor:gr,linecolor:ln,tickfont:{color:mu,size:9},tickangle:-35,showgrid:false});
    const Lm={paper_bgcolor:'rgba(0,0,0,0)',plot_bgcolor:'rgba(0,0,0,0)',font:{family:css('--f-body'),size:11,color:fg},margin:{l:70,r:6,t:30,b:78},annotations:ann,
      xaxis:Object.assign(ax([0,0.48]),{anchor:'y'}),xaxis2:Object.assign(ax([0.52,1]),{anchor:'y2'}),
      yaxis:{title:{text:'stato iniziale',font:{size:10,color:mu}},tickfont:{color:mu,size:10},showgrid:false,anchor:'x'},yaxis2:{tickfont:{color:mu,size:10},showgrid:false,showticklabels:false,anchor:'x2'}};
    Plotly.react($('mx-'+j),th,Lm,cfgP);
    // curves over target theta
    const tc=[];
    ['NV','V'].forEach((s,q) => { const c=SEN(s,p[q]); [0,1,2].forEach(k => { const cv=c.curves[String(k)];
      const y=m==='frac'?cv.frac.map(v=>v==null?null:100*v):m==='h'?cv.h_med:cv.P_med;
      tc.push({type:'scatter',mode:'lines',x:c.curve_grid,y,name:`${s==='NV'?'senza veg.':'vegetata'} · ${ICLS[k]}`,legendgroup:s,line:{color:cc[s],width:k===2?2.4:1.8,dash:IDASH[k]},connectgaps:false,
        customdata:cv.n_cand,hovertemplate:'θ ≥ %{x:.3f}: %{y:.0f}<br>eventi partiti sotto: %{customdata}<extra>'+LABEL[s]+' · '+ICLS[k]+'</extra>'}); });
      // (frac includes the events that start above the target: share of events whose theta reaches at least x)
      tc.push({type:'scatter',mode:'markers',x:c.clusters.modes,y:c.clusters.modes.map(()=>m==='frac'?104:null),marker:{symbol:'triangle-down',size:9,color:cc[s]},showlegend:false,hovertemplate:'livello %{x:.3f}<extra>'+LABEL[s]+'</extra>'}); });
    const Lc=base('θ obiettivo [m³/m³]',MLAB[m]); Lc.legend.font.size=9; Lc.margin.t=64; if(m==='frac') Lc.yaxis.range=[0,110]; else Lc.yaxis.rangemode='tozero';
    Plotly.react($('cv-'+j),tc,Lc,cfgP);
  });
}
function synPlot(){
  const st=synStates[+$('synSel').value], rows=M.synthetic.filter(r=>r.state===st), Is=[...new Set(rows.map(r=>r.I))], DR=DRAMP(), mu=css('--muted'), pn=css('--panel');
  const tr=[]; ['15','30','60'].forEach((k,j) => [[0,'solid','senza chioma'],[Cex,'dash',`con chioma ${Cex} mm`]].forEach(([C,dash,lab]) => {
    const y=Is.map(I=>{ const r=rows.find(x=>x.I===I && x.C===C); return r[k].sat_h; });
    tr.push({type:'scatter',mode:'lines+markers',x:Is,y,name:`${k} cm · ${lab}`,line:{color:DR[j],width:2.2,dash},marker:{size:8,symbol:C?'circle-open':'circle',color:DR[j],line:{width:C?2:1,color:C?DR[j]:pn}},
      connectgaps:false,hovertemplate:`%{x} mm/h → %{y} h<extra>${k} cm · ${lab}</extra>`}); }));
  const L=base('intensità della pioggia [mm/h]','ore per arrivare a θ*'); L.xaxis.type='log'; L.xaxis.tickvals=Is; L.yaxis.type='log'; L.yaxis.tickvals=[1,2,5,10,20,50,100]; L.yaxis.ticktext=['1','2','5','10','20','50','100']; L.legend.font.size=10; L.margin.t=74;
  Plotly.react($('synPlot'),tr,L,cfgP); synTable();
}
function exPlot(){
  const ex=M.examples[+$('exSel').value], n=ex.Pg.length, x=[...Array(n).keys()].map(i=>i-5), cc={NV:css('--nv'),V:css('--veg')}, mu=css('--muted'), fg=css('--fg'), gr=css('--grid'), ln=css('--line');
  const tr=[{type:'bar',x,y:ex.Pg,name:'pioggia lorda',marker:{color:css('--wet')},yaxis:'y',hovertemplate:'%{x} h: %{y:.1f} mm<extra></extra>'}];
  PAIRS.forEach((p,j) => { const ya='y'+(j+2);
    tr.push({type:'scatter',mode:'lines',x,y:ex.obs.NV[p[0]],name:'misurato senza vegetazione',legendgroup:'oN',showlegend:j===0,line:{color:cc.NV,width:2},yaxis:ya,hovertemplate:'%{y:.3f}<extra>NV '+p[0]+' cm</extra>'});
    tr.push({type:'scatter',mode:'lines',x,y:ex.obs.V[p[1]],name:'misurato vegetata',legendgroup:'oV',showlegend:j===0,line:{color:cc.V,width:2},yaxis:ya,hovertemplate:'%{y:.3f}<extra>V '+p[1]+' cm</extra>'});
    tr.push({type:'scatter',mode:'lines',x,y:ex.gross[p[0]],name:'modello, pioggia lorda',legendgroup:'mg',showlegend:j===0,line:{color:cc.NV,width:1.6,dash:'dot'},yaxis:ya,hovertemplate:'%{y:.3f}<extra>modello lorda '+p[0]+' cm</extra>'});
    tr.push({type:'scatter',mode:'lines',x,y:ex.canopy[p[0]],name:`modello, chioma ${Cex} mm`,legendgroup:'mc',showlegend:j===0,line:{color:cc.V,width:1.6,dash:'dot'},yaxis:ya,hovertemplate:'%{y:.3f}<extra>modello chioma '+p[0]+' cm</extra>'}); });
  const axis=(t,dom)=>({title:{text:t,font:{size:11,color:mu}},domain:dom,gridcolor:gr,linecolor:ln,zeroline:false,tickfont:{color:mu}});
  const L={paper_bgcolor:'rgba(0,0,0,0)',plot_bgcolor:'rgba(0,0,0,0)',font:{family:css('--f-body'),size:12,color:fg},margin:{l:62,r:12,t:40,b:44},hovermode:'x unified',bargap:0,
    legend:{orientation:'h',x:0,y:1.02,yanchor:'bottom',font:{size:11,color:mu}},xaxis:{title:{text:'ore dall\'inizio della pioggia',font:{color:mu}},gridcolor:gr,linecolor:ln,tickfont:{color:mu},anchor:'y4'},
    yaxis:Object.assign(axis('pioggia [mm/h]',[0.86,1]),{autorange:'reversed'}),yaxis2:axis('θ 15 cm',[0.58,0.83]),yaxis3:axis('θ 30 / 35 cm',[0.29,0.54]),yaxis4:axis('θ 60 cm',[0,0.25])};
  Plotly.react($('exPlot'),tr,L,cfgP);
}

function fill(){
  $('onD').textContent = fx(D.config.interception.onset_dtheta,3);
  $('exSel').innerHTML = M.examples.map((e,i) => `<option value="${i}"${e.d.startsWith('2025-02-14')?' selected':''}>${dIt(e.d)} · ${fx(e.P,0)} mm</option>`).join('');
  texts(); tables();
  $('synSel').addEventListener('change', synPlot);
  $('exSel').addEventListener('change', exPlot);
  document.querySelectorAll('input[name=gmet]').forEach(r => r.addEventListener('change', clPlots));
}
function activate(){ if(!filled){ filled=true; fill(); } plots(); }
function redraw(){ if(filled) plots(); }
window.VegView = { activate, redraw };
})();
</script>
