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
const STD = D.states, SEN = (s,k) => STD.sensors[s+k];
const STATES = ['secco','umido'], SDASH = {secco:'dot', umido:'solid'};
const TGT = ['prima risposta','stato umido','livello umido principale','picco'], TGL = {'prima risposta':'prima risposta','stato umido':'esce dal secco','livello umido principale':'livello umido<br>principale','picco':'picco'};
const cellOf = (s,k,st,target) => SEN(s,k).matrix.find(r => r.state===st).cells.find(x => x.target===target);
const trans = (s,k) => SEN(s,k).transitions;
const toDry = (s,k,y) => trans(s,k).find(x => x.to==='secco' && x.t.startsWith(String(y)));
const rewet = (s,k) => { const z = trans(s,k).filter(x => x.to==='umido' && x.t >= '2025-09-01' && x.t < '2026-03-01'); return z.length ? z[z.length-1] : null; };
const dS = t => t ? t.slice(8,10)+'/'+t.slice(5,7)+'/'+t.slice(0,4) : '–';
const days = (a,b) => Math.round((new Date(b.replace(' ','T')+'Z') - new Date(a.replace(' ','T')+'Z'))/864e5);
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
  $('intro').innerHTML = `Le domande sono quattro: se nel bosco entra meno acqua, se entra più tardi, quanto pesano le perdite per evapotraspirazione e se senza vegetazione l'escursione di θ è maggiore. Si aggiunge il tempo per arrivare vicino alla saturazione a ogni profondità. Si usano solo i θ calibrati e la pioggia misurata in campo aperto (${D.events.length} eventi da almeno 7,5 mm con finestre da 6 ore prima a 48 ore dopo, come nell'analisi a eventi). La sezione 6 separa l'intercettazione dal resto con il modello. <a href="https://angelounisa.github.io/swcc-salerno/v2/video.html" target="_blank" rel="noopener">Video riassuntivo con metodo e risultati</a>.`;
  $('key').innerHTML = [
    `<b>Entra meno acqua.</b> Negli eventi l'invaso 0–75 cm cresce del ${pc(A.frac_NV)} della pioggia senza vegetazione e del ${pc(A.frac_V)} nel bosco (ottobre–marzo ${pc(W.frac_NV)} contro ${pc(W.frac_V)}). Il bosco non accumula nulla sotto circa ${fx(A.fit.V.P0_mm,0)} mm di pioggia per evento; il disboscato già da circa ${fx(A.fit.NV.P0_mm,0)} mm.`,
    `<b>L'ingresso è ritardato.</b> A 15 cm il bosco risponde in ${p15.n_both} eventi su ${p15.n_events}, il disboscato in ${p15.n_both+p15.only_NV}. Quando rispondono entrambi, al bosco servono ${fx(p15.dPon_med,0)} mm di pioggia in più (intervallo al 95% ${fx(p15.dPon_ci[0],0)}–${fx(p15.dPon_ci[1],0)}) e ${fx(p15.dlag_h_med,0)} ore in più. Non c'è nessun evento in cui il bosco risponde e il disboscato no.`,
    `<b>L'intercettazione pesa più dell'evapotraspirazione del suolo.</b> Nei giorni di pioggia il suolo del bosco guadagna ${fx(B.gainNV_wet_mm-B.gainV_wet_mm,0)} mm meno del disboscato. È più di tutta l'acqua che il suolo del bosco perde nei giorni asciutti (${fx(B.lossV_dry_mm,0)} mm, evapotraspirazione più drenaggio). A parità di invaso assoluto i due suoli perdono acqua alla stessa velocità: il bosco è più secco soprattutto perché riceve meno. L'eccezione è la primavera a 60 cm (punto 6).`,
    `<b>Senza vegetazione l'escursione è maggiore.</b> Fra 1° e 99° percentile θ varia di ${fx(r15N.range_99_01,3)} contro ${fx(r15V.range_99_01,3)} a 15 cm e di ${fx(r30N.range_99_01,3)} contro ${fx(r30V.range_99_01,3)} a 30/35 cm; l'invaso varia di ${fx(sN.range_99_01,0)} contro ${fx(sV.range_99_01,0)} mm. A 15 e 30/35 cm il minimo estivo è lo stesso: la differenza sta tutta sul lato umido.`,
    `<b>Due stati, secco e umido, con una soglia esplicita.</b> In ogni sensore θ si concentra su un livello secco estivo e su uno o più livelli umidi; la soglia θs è il minimo della densità fra i due (senza vegetazione ${['15','30','60'].map(k=>fx(SEN('NV',k).theta_s,3)).join(' · ')}, vegetata ${['15','35','60'].map(k=>fx(SEN('V',k).theta_s,3)).join(' · ')} a 15 · 30/35 · 60 cm). In autunno 2025 a 15 cm il disboscato esce dallo stato secco il ${dS(rewet('NV','15').t)} dopo ${fx(rewet('NV','15').P_since_rewet_from_mm,0)} mm di pioggia dal 1° settembre, il bosco il ${dS(rewet('V','15').t)} dopo ${fx(rewet('V','15').P_since_rewet_from_mm,0)} mm.`,
    `<b>In primavera il bosco a 60 cm torna secco 4–5 settimane prima.</b> Il ${dS(toDry('V','60',2025).t)} contro il ${dS(toDry('NV','60',2025).t)} nel 2025, il ${dS(toDry('V','60',2026).t)} contro il ${dS(toDry('NV','60',2026).t)} nel 2026; a 15 e 30/35 cm le date coincidono entro pochi giorni o non hanno un ordine fisso. È il prelievo radicale profondo: l'unico punto in cui l'evapotraspirazione del bosco si vede più forte.`,
    `<b>A parità di stato iniziale il bosco risponde meno e dopo.</b> Negli eventi che partono umidi in entrambe le parcelle, a 15 cm rispondono ${STD.pairs[0].paired['umido/umido'].resp_NV} eventi su ${STD.pairs[0].paired['umido/umido'].n} senza vegetazione e ${STD.pairs[0].paired['umido/umido'].resp_V} nel bosco, che ha bisogno di ${fx(STD.pairs[0].paired['umido/umido'].dP_med,0)} mm di pioggia in più (in ${STD.pairs[0].paired['umido/umido'].n_V_more} su ${STD.pairs[0].paired['umido/umido'].n_both}). Negli eventi che partono secchi in entrambe, a 15 cm il bosco risponde ${STD.pairs[0].paired['secco/secco'].resp_V} volta su ${STD.pairs[0].paired['secco/secco'].n}, il disboscato ${STD.pairs[0].paired['secco/secco'].resp_NV}.`,
    `<b>Il modello conferma il ruolo dell'intercettazione.</b> Sullo stesso terreno, un serbatoio di chioma di ${fx(15,0)}–${fx(20,0)} mm riproduce il ritardo a 15 cm (${fx(m15.dPg_on15_med,0)}–${fx(m20.dPg_on15_med,0)} mm contro ${fx(M.obs.dPon15.med,0)} misurati) e circa ${pc((1-m15.ratio)/(1-M.obs.ratio))}–${pc((1-m20.ratio)/(1-M.obs.ratio))} della differenza di acqua accumulata. Con piogge intense il serbatoio si riempie in poche ore: il ritardo che dà è breve.`
  ].map(x => '<li>'+x+'</li>').join('');
  $('stoTxt').innerHTML = `Il disboscato trattiene in 0–75 cm quasi tutta la pioggia dell'evento (pendenza ${fx(A.fit.NV.slope,2)}), il bosco circa metà (${fx(A.fit.V.slope,2)}) e solo oltre una soglia di ${fx(A.fit.V.P0_mm,0)} mm. In ${A.n_V_gain_lt_2mm} eventi su ${A.n} il bosco guadagna meno di 2 mm (disboscato ${A.n_NV_gain_lt_2mm}). La soglia è la firma di un serbatoio da riempire prima che l'acqua arrivi al suolo (chioma e lettiera). La pendenza minore dice che anche oltre la soglia una parte della pioggia non arriva ai sensori.`;
  $('onTxt').innerHTML = `Il bosco risponde sempre dopo il disboscato: in ${p15.n_V_later} eventi su ${p15.n_both} a 15 cm, ${p30.n_V_later} su ${p30.n_both} a 30/35 cm, ${p60.n_V_later} su ${p60.n_both} a 60 cm. Il ritardo in pioggia a 15 cm (${fx(p15.dPon_med,0)} mm) è una stima diretta, dai soli dati, dell'acqua trattenuta sopra il suolo prima che l'infiltrazione cominci. Il risultato non dipende dalla soglia di risposta: con 0,003 o 0,01 m³/m³ il ritardo a 15 cm resta fra ${fx(Math.min(...D.onset_sensitivity.filter(x=>x.pair==='15/15').map(x=>x.dPon_med)),0)} e ${fx(Math.max(...D.onset_sensitivity.filter(x=>x.pair==='15/15').map(x=>x.dPon_med)),0)} mm.`;
  $('etTxt').innerHTML = `<b>Come leggere i quattro grafici.</b> Nei giorni di pioggia la differenza fra le parcelle è grande (${fx(Bw.gainNV_wet_mm,0)} contro ${fx(Bw.gainV_wet_mm,0)} mm da ottobre a marzo). Nei giorni asciutti il bosco perde meno del disboscato (${fx(B.lossV_dry_mm,0)} contro ${fx(B.lossNV_dry_mm,0)} mm), non di più. A parità di invaso assoluto le velocità di perdita sono simili (${fx(lossAt(D.loss_abs,'ott–mar','NV','S_mid',130),2)} contro ${fx(lossAt(D.loss_abs,'ott–mar','V','S_mid',130),2)} mm/g a 130 mm d'inverno, ${fx(lossAt(D.loss_abs,'apr–set','NV','S_mid',130),2)} contro ${fx(lossAt(D.loss_abs,'apr–set','V','S_mid',130),2)} d'estate). A parità di invaso relativo il disboscato perde di più, perché a pari frazione del proprio campo ha più acqua. Il prelievo diurno del bosco si vede a marzo–aprile (${fx(upt('V','35',3),2)} mm/g a 35 cm) e poi si spegne da maggio: il suolo è già secco perché d'inverno ha ricevuto meno. <b>L'evapotraspirazione del bosco che si vede nel suolo non è più forte di quella del disboscato; quello che cambia lo stato del suolo è l'acqua che non entra.</b> L'intercettazione è anch'essa evaporazione, ma dalla chioma, prima che l'acqua arrivi a terra. L'eccezione è a 60 cm in primavera: lì il bosco entra nello stato secco settimane prima del disboscato (sezione 5).`;
  $('rangeTxt').innerHTML = `A 15 e a 30/35 cm il 1° percentile è quasi lo stesso nelle due parcelle (${fx(r15N.q[0],3)} e ${fx(r15V.q[0],3)}; ${fx(r30N.q[0],3)} e ${fx(r30V.q[0],3)}): d'estate entrambi i suoli si seccano fino allo stesso limite. Il bosco non arriva ai valori alti (99° percentile ${fx(r15N.q[6],3)} contro ${fx(r15V.q[6],3)} a 15 cm). A 60 cm il bosco è più secco anche al minimo (${fx(r60V.q[0],3)} contro ${fx(r60N.q[0],3)}): è l'unico segnale di un prelievo radicale più profondo. Una parte di questa differenza può dipendere dal terreno, perché il sensore a 60 cm del bosco ha un θ vicino alla saturazione più basso (${fx(TS.V['60'].theta_star,3)} contro ${fx(TS.NV['60'].theta_star,3)}).`;
  const syn = (st,I,C,k) => { const r = M.synthetic.find(x => x.state===st && x.I===I && x.C===C); return r ? r[k].sat_h : null; };
  const sD = synStates[0], sW = synStates[1];
  $('satTxt').innerHTML = `θ* = soglia di quasi saturazione di ogni sensore del disboscato: ${Math.round(IC.near_sat_q*100)}° percentile di θ nelle ore con suzione sotto ${fx(IC.near_sat_s_kPa,0)} kPa (${fx(TS.NV['15'].theta_star,3)} · ${fx(TS.NV['30'].theta_star,3)} · ${fx(TS.NV['60'].theta_star,3)} a 15 · 30 · 60 cm). Con 2 mm/h, partendo dallo stato secco il terreno senza chioma arriva a θ* in ${syn(sD,2,0,15)}, ${syn(sD,2,0,30)} e ${syn(sD,2,0,60)} ore, con la chioma in ${syn(sD,2,Cex,15)}, ${syn(sD,2,Cex,30)} e ${syn(sD,2,Cex,60)}; partendo dallo stato umido in ${syn(sW,2,0,15)}, ${syn(sW,2,0,30)} e ${syn(sW,2,0,60)} ore, con la chioma in ${syn(sW,2,Cex,15)}, ${syn(sW,2,Cex,30)} e ${syn(sW,2,Cex,60)}. Con 10 mm/h la chioma ritarda di ${Math.min(...['15','30','60'].map(k=>syn(sW,10,Cex,k)-syn(sW,10,0,k)))}–${Math.max(...['15','30','60'].map(k=>syn(sW,10,Cex,k)-syn(sW,10,0,k)))} ore: <b>con le piogge intense l'intercettazione ritarda poco la saturazione</b>; conta di più lo stato iniziale.`;
  $('stDef').innerHTML = `stato secco: θ < θs; stato umido: θ ≥ θs. θs = minimo della densità di θ orario (tutto il periodo) fra il livello secco estivo e il primo livello umido`;
  const yr = (s,k,y) => toDry(s,k,y), dd = (k1,k2,y) => days(yr('V',k2,y).t, yr('NV',k1,y).t);
  $('stTxt').innerHTML = `<b>Autunno.</b> Il disboscato esce dallo stato secco prima e con meno pioggia a tutte le profondità: a 15 cm il ${dS(rewet('NV','15').t)} con ${fx(rewet('NV','15').P_since_rewet_from_mm,0)} mm dal 1° settembre contro il ${dS(rewet('V','15').t)} con ${fx(rewet('V','15').P_since_rewet_from_mm,0)} mm nel bosco; a 30/35 cm ${fx(rewet('NV','30').P_since_rewet_from_mm,0)} contro ${fx(rewet('V','35').P_since_rewet_from_mm,0)} mm; a 60 cm ${fx(rewet('NV','60').P_since_rewet_from_mm,0)} contro ${fx(rewet('V','60').P_since_rewet_from_mm,0)} mm. A 15 cm il bosco resta secco ${days(rewet('NV','15').t, rewet('V','15').t)} giorni in più: è l'intercettazione accumulata sulle prime piogge. <b>Primavera.</b> A 60 cm il bosco entra nello stato secco ${dd('60','60',2025)} giorni prima nel 2025 e ${dd('60','60',2026)} nel 2026: prelievo radicale profondo. A 15 cm le date coincidono (${dS(yr('NV','15',2025).t)} e ${dS(yr('V','15',2025).t)}; ${dS(yr('NV','15',2026).t)} e ${dS(yr('V','15',2026).t)}). A maggio 2026 una pioggia riporta a umido 15 e 30 cm del disboscato per due settimane, il bosco no. <b>Quota di tempo nello stato secco</b> da maggio a settembre: ${['15','30','60'].map(k=>pc(SEN('NV',k).dry_share['mag–set'])).join(' · ')} senza vegetazione, ${['15','35','60'].map(k=>pc(SEN('V',k).dry_share['mag–set'])).join(' · ')} nel bosco.`;
  const PU = j => STD.pairs[j].paired['umido/umido'], PS = j => STD.pairs[j].paired['secco/secco'], C = (s,k,st,t) => cellOf(s,k,st,t);
  $('rspTxt').innerHTML = `<b>Partendo secco</b> quasi nessun evento arriva in profondità, in entrambe le parcelle; la differenza è a 15 cm: il disboscato risponde in ${C('NV','15','secco','prima risposta').n_hit} eventi su ${C('NV','15','secco','prima risposta').n_cand} con ${fx(C('NV','15','secco','prima risposta').P_med,0)} mm ed esce dallo stato secco in ${C('NV','15','secco','stato umido').n_hit} con ${fx(C('NV','15','secco','stato umido').P_med,0)} mm; il bosco risponde in ${C('V','15','secco','prima risposta').n_hit} su ${C('V','15','secco','prima risposta').n_cand} con ${fx(C('V','15','secco','prima risposta').P_med,0)} mm ed esce dal secco una volta. <b>Partendo umido</b> rispondono a 15 cm tutti gli eventi del disboscato (${fx(C('NV','15','umido','prima risposta').P_med,0)} mm) e il ${pc(C('V','15','umido','prima risposta').frac)} di quelli del bosco (${fx(C('V','15','umido','prima risposta').P_med,0)} mm); a 30/35 cm il ${pc(C('NV','30','umido','prima risposta').frac)} contro il ${pc(C('V','35','umido','prima risposta').frac)}; il picco si raggiunge in ${C('NV','30','umido','picco').n_hit} eventi su ${C('NV','30','umido','picco').n_cand} senza vegetazione (${fx(C('NV','30','umido','picco').P_med,0)} mm) e in ${C('V','35','umido','picco').n_hit} nel bosco (${fx(C('V','35','umido','picco').P_med,0)} mm). Sugli eventi in cui entrambe partono umide e rispondono, il bosco ha bisogno di ${fx(PU(0).dP_med,0)} · ${fx(PU(1).dP_med,0)} · ${fx(PU(2).dP_med,0)} mm di pioggia in più a 15 · 30/35 · 60 cm. Le ore sono più disperse della pioggia perché dipendono da come la pioggia è distribuita nell'evento. Ogni barra riporta eventi arrivati / eventi partiti sotto l'obiettivo.`;
  const mo = M.obs;
  $('mTxt').innerHTML = `Con il serbatoio di chioma, sullo stesso terreno, il numero di eventi con risposta a 30 e 60 cm scende da ${mC(0).resp['30']} e ${mC(0).resp['60']} a ${m15.resp['30']} e ${m15.resp['60']} (C = 15 mm), come nel bosco misurato (${mo.resp.V35} e ${mo.resp.V60}). Il ritardo in pioggia a 15 cm (${fx(m15.dPg_on15_med,0)}–${fx(m20.dPg_on15_med,0)} mm) è nell'intervallo misurato. L'acqua accumulata scende al ${pc(m15.ratio)} (C = 15 mm) e al ${pc(m20.ratio)} (C = 20 mm) di quella con pioggia lorda; nel bosco misurato è il ${pc(mo.ratio)} di quella del disboscato. Il serbatoio spiega quindi il ritardo e la maggior parte della differenza, non tutta. Per il resto restano: terreno diverso nelle due parcelle (curve di ritenzione e θ* diversi), prelievo radicale durante le 24 ore dopo l'evento, acqua che scende lungo i tronchi e le radici fuori dalla verticale dei sensori. Per arrivare al ${pc(mo.ratio)} con il solo serbatoio servirebbe C ≈ 30 mm, troppo per chioma e lettiera.`;
  $('notes').innerHTML = [
    `<b>Invaso.</b> 0–75 cm con spessori ${Object.values(IC.layers_cm.NV).join(', ')} cm in entrambe le parcelle (stesso schema della sezione 5 della scheda di confronto), quindi i valori in mm differiscono un poco da quelli della sezione 4 di quella scheda, che usa spessori diversi per il bosco.`,
    `<b>Soglia di quasi saturazione.</b> Con il 50° percentile invece del ${Math.round(IC.near_sat_q*100)}° le soglie salgono (per esempio ${fx(TS.NV['15'].theta_star,3)} → 0,167 a 15 cm senza vegetazione) e le frequenze calano, ma l'ordine resta: il bosco arriva a θ* a 35 e 60 cm solo negli eventi da oltre 80 mm, con 76–84 mm di pioggia contro 29–69 mm del disboscato.`,
    `<b>Stati di θ.</b> Densità di θ orario su tutto il periodo (nucleo gaussiano di ${fx(STD.config.bw,3)} m³/m³, uguale per tutti i sensori, una ora su ${STD.config.kde_stride_h}); livelli = massimi con densità oltre il ${Math.round(STD.config.min_rel*100)}% del massimo. θs non cambia con nucleo da ${fx(STD.config.bw_sens[0],3)} (differenza ≤ 0,002) tranne a 60 cm senza vegetazione, dove compare un livello secco in più e θs scende a ${fx(SEN('NV','60').bw_sens['0.006'].theta_s,3)}; con ${fx(STD.config.bw_sens[1],3)} a 15 cm i due livelli si fondono. Transizioni: primo passaggio di θs seguito da almeno ${STD.config.persist_h/24} giorni dalla stessa parte. Obiettivi: prima risposta (θ0 + ${fx(IC.onset_dtheta,3)}), uscita dal secco (θs), livello umido principale (il livello umido più frequente), picco (99° percentile del sensore).`,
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
  // states
  h = `<thead><tr><th>Profondità</th><th>Parcella</th><th>θs</th><th>Livello secco · livelli umidi <span class="muted">(principale in grassetto)</span></th><th>Ore nello stato secco ott–apr · mag–set</th><th>Entra nel secco 2025</th><th>Esce dal secco, autunno 2025 <span class="muted">(pioggia dal 1/9)</span></th><th>Entra nel secco 2026</th></tr></thead><tbody>`;
  PAIRS.forEach((p,j) => ['NV','V'].forEach((s,q) => { const c = SEN(s,p[q]), k = p[q], rw = rewet(s,k);
    const lv = c.levels.map(v => v===c.main_wet ? `<b>${fx(v,3)}</b>` : fx(v,3));
    h += `<tr><td>${q===0?PLAB[j]:''}</td><td>${pill(s)}</td><td class="num">${fx(c.theta_s,3)}</td><td class="num">${lv[0]} · ${lv.slice(1).join(' · ')}</td><td class="num">${pc(c.dry_share['ott–apr'])} · ${pc(c.dry_share['mag–set'])}</td><td class="num">${dS(toDry(s,k,2025)&&toDry(s,k,2025).t)}</td><td class="num">${dS(rw&&rw.t)} <span class="muted">(${fx(rw&&rw.P_since_rewet_from_mm,0)} mm)</span></td><td class="num">${dS(toDry(s,k,2026)&&toDry(s,k,2026).t)}</td></tr>`; }));
  $('stTable').innerHTML = h + '</tbody>';
  h = `<thead><tr><th>Profondità</th><th>Eventi</th><th>Entrambi secchi</th><th>Entrambi umidi</th><th>Disboscato umido, bosco secco</th><th>Disboscato secco, bosco umido</th><th>Partono umidi: rispondono senza veg. · vegetata</th><th>Pioggia in più per il bosco [mm]</th><th>Partono secchi: rispondono senza veg. · vegetata</th></tr></thead><tbody>`;
  STD.pairs.forEach((p,j) => { const J = p.joint, u = p.paired['umido/umido'], sc = p.paired['secco/secco'];
    h += `<tr><td>${PLAB[j]}</td><td class="num">${p.n}</td><td class="num">${J['secco/secco']||0}</td><td class="num">${J['umido/umido']||0}</td><td class="num">${J['umido/secco']||0}</td><td class="num">${J['secco/umido']||0}</td><td class="num">${u.resp_NV} · ${u.resp_V} <span class="muted">su ${u.n}</span></td><td class="num">${fx(u.dP_med,0)} <span class="muted">(in ${u.n_V_more} su ${u.n_both})</span></td><td class="num">${sc.resp_NV} · ${sc.resp_V} <span class="muted">su ${sc.n}</span></td></tr>`; });
  $('jtTable').innerHTML = h + `</tbody><tfoot><tr><td colspan="9" class="muted" style="white-space:normal;text-align:left">stato di ogni sensore all'ora prima della pioggia; pioggia in più = mediana, evento per evento, della pioggia alla prima risposta nel bosco meno quella nel disboscato, sugli eventi in cui rispondono entrambi</td></tr></tfoot>`;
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
  stPlots();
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

const MLAB = {frac:'% di eventi che ci arrivano', h:'ore dall\'inizio della pioggia (mediana)', P:'pioggia caduta [mm] (mediana)'};
const mval = (c,m) => (c==null||!c.n_cand) ? null : m==='frac' ? (c.frac==null?null:100*c.frac) : m==='h' ? c.h_med : c.P_med;
function stPlots(){
  const fg=css('--fg'), mu=css('--muted'), pn=css('--panel'), gr=css('--grid'), ln=css('--line'), cc={NV:css('--nv'),V:css('--veg')}, m=metric();
  PAIRS.forEach((p,j) => {
    // densities over the whole record, levels and threshold
    const tr=[], shapes=[], ann=[];
    ['NV','V'].forEach((s,q) => { const c=SEN(s,p[q]);
      tr.push({type:'scatter',mode:'lines',x:c.density.theta,y:c.density.dens,name:`${LABEL[s]} · ${p[q]} cm`,line:{color:cc[s],width:2.2},fill:'tozeroy',fillcolor:cc[s]+'22',hovertemplate:'θ %{x:.3f}<extra>'+LABEL[s]+'</extra>'});
      tr.push({type:'scatter',mode:'markers',x:c.levels,y:c.rel,marker:{size:8,color:cc[s],line:{width:1,color:pn}},showlegend:false,hovertemplate:'livello %{x:.3f}<extra>'+LABEL[s]+'</extra>'});
      shapes.push({type:'line',x0:c.theta_s,x1:c.theta_s,y0:0,y1:1,yref:'paper',line:{color:cc[s],width:2,dash:'dash'}});
      ann.push({x:c.theta_s,y:q?0.86:0.98,yref:'paper',text:`θs ${fx(c.theta_s,3)}`,showarrow:false,xanchor:'left',xshift:4,font:{size:10,color:cc[s]}}); });
    const L=base('θ [m³/m³]','densità (massimo = 1)'); L.shapes=shapes; L.annotations=ann; L.yaxis.range=[0,1.12]; L.legend.font.size=10; L.margin.t=40;
    Plotly.react($('st-'+j),tr,L,cfgP);
    // response by initial state: two panels (secco, umido), targets on x, NV vs V
    const tb=[], an2=[];
    STATES.forEach((st,r) => { ['NV','V'].forEach((s,q) => { const cells=TGT.map(t=>cellOf(s,p[q],st,t));
      tb.push({type:'bar',x:TGT.map(t=>TGL[t]),y:cells.map(x=>mval(x,m)),name:`${LABEL[s]} · ${p[q]} cm`,legendgroup:s,showlegend:r===0,xaxis:r?'x2':'x',yaxis:r?'y2':'y',
        marker:{color:cc[s],cornerradius:4,line:{width:2,color:pn}},text:cells.map(x=>x.n_cand?`${x.n_hit}/${x.n_cand}`:'già'),textposition:'outside',textfont:{size:9,color:fg},cliponaxis:false,
        customdata:cells.map(x=>[x.already, x.theta==null?'θ0 + '+fx(IC.onset_dtheta,3):fx(x.theta,3)]),hovertemplate:'%{x} (%{customdata[1]})<br>%{y:.0f}<br>%{text} · già sopra: %{customdata[0]}<extra>'+LABEL[s]+' · parte '+st+'</extra>'}); });
      an2.push({text:`<b>parte ${st}</b> <span style="color:${mu}">(${SEN('NV',p[0]).matrix.find(x=>x.state===st).n} · ${SEN('V',p[1]).matrix.find(x=>x.state===st).n} eventi)</span>`,x:0,xref:'paper',xanchor:'left',y:r?0.44:1,yref:'paper',yanchor:'bottom',showarrow:false,font:{size:11,color:fg}}); });
    const ya=(dom)=>({domain:dom,gridcolor:gr,linecolor:ln,zeroline:false,tickfont:{color:mu,size:10},title:{text:m==='frac'?'%':m==='h'?'ore':'mm',font:{size:10,color:mu}},range:m==='frac'?[0,125]:undefined,rangemode:'tozero'});
    const xa=(anchor)=>({anchor,gridcolor:gr,linecolor:ln,tickfont:{color:mu,size:9},categoryorder:'array',categoryarray:TGT.map(t=>TGL[t])});
    const Lb={paper_bgcolor:'rgba(0,0,0,0)',plot_bgcolor:'rgba(0,0,0,0)',font:{family:css('--f-body'),size:11,color:fg},margin:{l:50,r:8,t:52,b:46},barmode:'group',bargap:0.28,bargroupgap:0.08,
      legend:{orientation:'h',x:0,y:1.14,yanchor:'bottom',font:{size:10,color:mu}},annotations:an2,xaxis:xa('y'),yaxis:ya([0.6,0.96]),xaxis2:xa('y2'),yaxis2:ya([0,0.4])};
    Plotly.react($('rs-'+j),tb,Lb,cfgP);
    // curves over any target theta
    const tc=[], sh=[];
    ['NV','V'].forEach((s,q) => { const c=SEN(s,p[q]); STATES.forEach(st => { const cv=c.curves[st];
      const y=m==='frac'?cv.frac.map(v=>v==null?null:100*v):m==='h'?cv.h_med:cv.P_med;
      tc.push({type:'scatter',mode:'lines',x:c.curve_grid.map(v=>+(v-c.theta_s).toFixed(4)),y,name:`${s==='NV'?'senza veg.':'vegetata'} · parte ${st}`,line:{color:cc[s],width:st==='umido'?2.4:1.8,dash:SDASH[st]},connectgaps:false,
        customdata:cv.n_cand,hovertemplate:'θ − θs ≥ %{x:.3f}: %{y:.0f}<br>eventi partiti sotto: %{customdata}<extra>'+LABEL[s]+' · parte '+st+'</extra>'}); }); });
    sh.push({type:'line',x0:0,x1:0,y0:0,y1:1,yref:'paper',line:{color:mu,width:1.2,dash:'dash'}});
    const Lc=base('obiettivo espresso come θ − θs [m³/m³]',MLAB[m]); Lc.shapes=sh; Lc.legend.font.size=9; Lc.margin.t=56; if(m==='frac') Lc.yaxis.range=[0,105]; else Lc.yaxis.rangemode='tozero';
    Plotly.react($('cv-'+j),tc,Lc,cfgP);
  });
  stSeries();
}
function stSeries(){
  const fg=css('--fg'), mu=css('--muted'), gr=css('--grid'), ln=css('--line'), cc={NV:css('--nv'),V:css('--veg')};
  const t0=new Date(STD.series_t0.replace(' ','T')+'Z'), step=STD.config.series_step_h, nS=STD.series_rain.length;
  const x=[...Array(nS).keys()].map(i=>new Date(t0.getTime()+i*step*3.6e6).toISOString().slice(0,16).replace('T',' '));
  const tr=[{type:'bar',x,y:STD.series_rain,name:`pioggia [mm / ${step} h]`,marker:{color:css('--wet')},yaxis:'y',hovertemplate:'%{x}: %{y:.1f} mm<extra></extra>'}];
  const shapes=[];
  PAIRS.forEach((p,j) => { const ya='y'+(j+2);
    ['NV','V'].forEach((s,q) => { const c=SEN(s,p[q]);
      tr.push({type:'scatter',mode:'lines',x,y:c.series.map(v=>v==null?null:v-c.theta_s),name:LABEL[s],legendgroup:s,showlegend:j===0,line:{color:cc[s],width:1.4},yaxis:ya,connectgaps:false,
        hovertemplate:'%{x}<br>θ − θs = %{y:.3f}<extra>'+LABEL[s]+' '+p[q]+' cm</extra>'});
      const tt=c.transitions.filter(z=>z.t>=STD.series_t0);
      tr.push({type:'scatter',mode:'markers',x:tt.map(z=>z.t.slice(0,16)),y:tt.map(()=>0),marker:{symbol:tt.map(z=>z.to==='umido'?'triangle-up':'triangle-down'),size:10,color:cc[s],line:{width:1,color:css('--panel')}},
        yaxis:ya,showlegend:false,customdata:tt.map(z=>[z.to, z.P_since_rewet_from_mm==null?'':` · ${Math.round(z.P_since_rewet_from_mm)} mm dal 1/9`]),hovertemplate:'%{x}: diventa %{customdata[0]}%{customdata[1]}<extra>'+LABEL[s]+' '+p[q]+' cm</extra>'}); });
    shapes.push({type:'line',xref:'paper',x0:0,x1:1,yref:ya,y0:0,y1:0,line:{color:mu,width:1}}); });
  const axis=(t,dom)=>({title:{text:t,font:{size:10,color:mu}},domain:dom,gridcolor:gr,linecolor:ln,zeroline:false,tickfont:{color:mu,size:10}});
  const L={paper_bgcolor:'rgba(0,0,0,0)',plot_bgcolor:'rgba(0,0,0,0)',font:{family:css('--f-body'),size:12,color:fg},margin:{l:62,r:12,t:36,b:40},hovermode:'closest',bargap:0,shapes,
    legend:{orientation:'h',x:0,y:1.02,yanchor:'bottom',font:{size:11,color:mu}},xaxis:{type:'date',gridcolor:gr,linecolor:ln,tickfont:{color:mu},anchor:'y4'},
    yaxis:Object.assign(axis('pioggia',[0.84,1]),{autorange:'reversed'}),yaxis2:axis('15 cm: θ − θs',[0.56,0.8]),yaxis3:axis('30/35 cm: θ − θs',[0.28,0.52]),yaxis4:axis('60 cm: θ − θs',[0,0.24])};
  Plotly.react($('stSeries'),tr,L,cfgP);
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
  document.querySelectorAll('input[name=gmet]').forEach(r => r.addEventListener('change', stPlots));
}
function activate(){ if(!filled){ filled=true; fill(); } plots(); }
function redraw(){ if(filled) plots(); }
window.VegView = { activate, redraw };
})();
</script>
