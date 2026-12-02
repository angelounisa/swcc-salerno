// screenshots of dashboard cards for the video (light theme, 2x)
const {chromium}=require('playwright');const fs=require('fs');
const OUT='/home/claude/work_v2/video/shots/';
const T=[ // [name, tab, element id, container selector]
 ['nv_dry30','nv','p-30-drying','.card'],['nv_wet30','nv','p-30-wetting','.card'],['nv_cmp30','nv','p-30-cmp','.card'],['nv_ts30','nv','p-30-ts','.card'],
 ['v_cmp35','v','p-35-cmp','.card'],
 ['pair','sim','pairPlot','.card'],['dur','sim','dur-0','.grid3'],['ev','sim','ev-0','.grid3'],['smin','sim','sminPlot','.card'],['inf','sim','infPlot','.card'],
 ['sto','sim','stoPlot','.card'],['loss','sim','lossPlot','.card'],['gr','sim','grPlot','.card'],['temp','sim','tempPlot','.card'],['ratio','sim','ratioPlot','.card'],
 ['dry','sim','dryPlot','.card'],['fs','sim','fsPlot','.card'],['fsd','sim','fsd-0','.grid3'],['fsev','sim','fsEvPlot','.card'],['seA1','sim','se-A1','.card'],
 ['seA2','sim','se-A2','.card'],['k','sim','kPlot','.card'],
 ['col','mod','m-colsvg','.card'],['jmNV','mod','m-jm-NV','.card'],['jmV','mod','m-jm-V','.card'],['dwNV','mod','m-dw-NV','.card'],['dwV','mod','m-dw-V','.card'],
 ['ver','mod','m-ver-T1','.grid3'],['ejmap','mod','e-jmap','.card'],['enet','mod','e-netPlot','.card'],['esize','mod','e-sizePlot','.card']];
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1400,height:1000},deviceScaleFactor:2,colorScheme:'light'});
p.on('pageerror',e=>console.log('PAGEERR',e.message));
await p.route('**/plotly.min.js',r=>r.fulfill({body:fs.readFileSync('node_modules/plotly.js-dist-min/plotly.min.js'),contentType:'application/javascript'}));
await p.route('**/fonts.googleapis.com/**',r=>r.abort());
let cur=null;
for (const [name,tab,id,sel] of T) {
  if (tab!==cur) { await p.goto('file:///home/claude/work_v2/repo/docs/index.html#'+tab); await p.waitForTimeout(5000); cur=tab; }
  const el=await p.$('#'+id); if(!el){console.log('missing',name,id);continue;}
  const c=await el.evaluateHandle((e,s)=>e.closest(s)||e,sel); await c.asElement().scrollIntoViewIfNeeded(); await p.mouse.move(0,0); await p.waitForTimeout(300);
  await c.asElement().screenshot({path:OUT+name+'.png'});
  const bb=await c.asElement().boundingBox(); console.log(name, Math.round(bb.width), Math.round(bb.height));
}
await b.close();})();
