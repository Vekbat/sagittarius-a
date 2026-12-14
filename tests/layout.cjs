// Exercise the portable build in mobile WebKit and Chromium. Sizes are CSS pixels,
// including short Safari toolbars and both orientations of the near-square Duo.
const { chromium,webkit } = require('playwright');
const assert=require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const url = process.env.SGR_URL || pathToFileURL(resolve(__dirname, '..', 'index.html')).href;
const sizes = [
 [320,480],[320,568],[360,740],[375,553],[375,667],[375,812],[390,664],[390,844],[430,932],
 [568,320],[667,375],[812,325],[812,375],[844,340],[844,390],[932,430],[720,760],[760,720],
 [720,900],[768,1024],[1024,768],[1170,650],[1366,768],[1440,900]
];
const failures = [];
const fail = (...args) => { failures.push(args); console.error(...args) };
let checks=0, targets=0;
async function run(engine){
 const b=await engine.launch(engine===chromium?{channel:'chromium',args:process.platform==='darwin'?['--use-angle=metal']:[]}: {});
 const start=checks,initialTargets=targets;
 console.log(engine.name());
 try {
  const p=await b.newPage({viewport:{width:375,height:812},deviceScaleFactor:1,isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  p.setDefaultTimeout(10000);
  await p.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,
   value:{writeText:async value=>{window.copied=value}}}));
  p.on('pageerror',e=>fail('ERROR',e.message,e.stack));
  p.on('console',m=>{if(m.type()==='error')fail(m.type(),m.text().slice(0,180))});
  const ready=async()=>{
   await p.waitForFunction(()=>window.sgra?.state.running);
   await p.evaluate(()=>document.fonts.ready)
  };
  const paint=()=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const size=async(width,height)=>{
   await p.setViewportSize({width,height});
   await p.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h,[width,height]);
   await paint()
  };
  const test=async(name,w,h)=>{
   const result=await p.evaluate(()=>{
    const dialog=document.querySelector('dialog[open]');
    const controls='button,a,select,summary,input';
    const content='h1,#intro p,#intro .eyebrow,#chapter,#headline,#cap,#comparison,#rate,#date,#approach,#quick,.scale,'+
     '#end .eyebrow,#end h2,#endp,.route>span,.inspector .tag,.telemetry>div,.hole-name,'+
     '#spectrum,#horizon,#spinSummary,#toast,#coach,#comparison>div,#dilationSummary,#altitude label';
    const els=[...(dialog||document).querySelectorAll(dialog?controls:controls+','+content)].filter(el=>
     el.getClientRects().length&&el.offsetWidth>0&&getComputedStyle(el).visibility==='visible');
    const rects=els.map(el=>({el,r:el.getBoundingClientRect(),name:
     el.id||el.dataset.a||(el.dataset.chapter?'ch'+el.dataset.chapter:null)||el.dataset.part||
     el.textContent.trim().slice(0,22)||el.tagName}));
    const issues=[];
    let count=0;
    rects.forEach(({el,r,name},i)=>{
     const actionable=el.matches(controls);
     // Vertically scrolling content may extend below a dialog's viewport.
     if(r.left<-.5||r.right>innerWidth+.5||(!dialog&&(r.top<-.5||r.bottom>innerHeight+.5)))
      issues.push([name,'outside',...[r.left,r.top,r.right,r.bottom].map(Math.round)]);
     if(actionable){
      count++;
      if(r.width<43.99||r.height<43.99)issues.push([name,'small',r.width,r.height]);
      if(!dialog&&!el.disabled){
       const top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest(controls);
       if(top!==el)issues.push([name,'covered',top?.id||top?.tagName])
      }
     }
     if(!dialog)for(let j=0;j<i;j++){
      const o=rects[j],dx=Math.min(o.r.right,r.right)-Math.max(o.r.left,r.left),dy=Math.min(o.r.bottom,r.bottom)-Math.max(o.r.top,r.top);
      if(o.el.contains(el)||el.contains(o.el))continue; // e.g. the range input inside #comparison
      if(dx>1.2&&dy>1.2)issues.push([name,'over',o.name,Math.round(dx),Math.round(dy)])
     }
    });
    for(const el of (dialog||document).querySelectorAll('button,a,select,summary,p,.stop .title,#date,#rate,#approach,.telemetry dt,.pin span,#comparison div>span,#quick span,#spectrum b,#altitude label,#dilationSummary,.ticks i,#catalogue button span,#horizon')){
     if(!el.getClientRects().length||getComputedStyle(el).visibility!=='visible')continue;
     const font=parseFloat(getComputedStyle(el).fontSize);
     if(font<(el.matches('.stop .title')?11:12))issues.push([el.id||el.textContent.slice(0,20),'font',font])
    }
    for(const group of document.querySelectorAll('.ticks,#spectrum>div:not(#lineStrip),#altitude label')){
     const children=[...group.children].filter(c=>c.offsetWidth).map(c=>c.getBoundingClientRect());
     if(children.some((r,i)=>i&&r.left<children[i-1].right+.5))issues.push([group.id||group.className,'text overlap'])
    }
    if(!dialog&&document.querySelector('#rays:not([hidden])')){
     const impacts=[...document.querySelectorAll('#rays [data-impact]')].map(g=>(+g.dataset.impact).toFixed(3));
     if(!document.getElementById('quick').textContent.includes(impacts.join(' / ')+' Rₛ'))
      issues.push(['ray impact readout out of sync',impacts]);
     const labels=[...document.querySelectorAll('.pin i,.pin span')].filter(n=>n.offsetWidth).map(n=>n.getBoundingClientRect());
     for(const path of document.querySelectorAll('.geodesic')){
      const length=path.getTotalLength();
      for(let k=0;k<=150;k++){
       const {x,y}=path.getPointAtLength(length*k/150);
       const space=(sgra.state.part===2?k===150:k===0)?8:1.5;
       if(labels.some(b=>x>b.left-space&&x<b.right+space&&y>b.top-space&&y<b.bottom+space)){
        issues.push(['ray obscured by label',Math.round(x),Math.round(y)]);break
       }
      }
     }
    }
    if(!count||!document.querySelector('#err').hidden)issues.push(['empty or failed view']);
    return {issues,count}
   });
   checks++;targets+=result.count;
   if(result.issues.length)fail(w+'x'+h,name,JSON.stringify(result.issues))
  };
  const tap=async s=>{await p.locator(s).tap({timeout:5000});await paint()};
  await p.goto(url);await ready();
  for(const [width,height] of sizes){
   await size(width,height);await test('home',width,height);
   for(let ch=0;ch<5;ch++){
    await tap('[data-chapter="'+ch+'"]');
    await p.waitForFunction(c=>sgra.state.chapter===c&&!sgra.state.flight&&(c!==4||sgra.state.mode==='fall'),ch);
    await test('ch'+(ch+1),width,height);
    if(ch===0){
     await tap('#share');await p.waitForSelector('#toast');
     await test('journey link copied',width,height);
     await tap('[data-a=weigh]');assert(await p.locator('#kepler').isVisible());
     await test('weigh',width,height);await tap('#aboutx')
    }
    if(ch===1){
     await tap('[data-a=rel]');assert.equal(await p.getAttribute('[data-a=rel]','aria-pressed'),'true');
     if(height>=650||width>=720&&height>=375)assert(await p.locator('#spectrum').isVisible());
     await test('Newton vs Einstein',width,height)
    }
    if(ch===2){
     await tap('#views [data-mode=eht]');await test('radio',width,height);
     assert(await p.evaluate(()=>sgra.state.beamSigma>0));
     await tap('#views [data-mode=eye]');await test('eye',width,height);
     await tap('#views [data-mode=sim]');await tap('#settings');
     await p.locator('#spin').press('End');await paint();
     assert.equal(await p.textContent('#isco'),'ISCO 1.01 Rₛ');
     await test('spin controls',width,height);await tap('#aboutx');
     await test('Kerr shadow',width,height);
     await tap('[data-a="explain"]');await p.waitForSelector('.pin[data-part="1"]');await test('anatomy',width,height);
     await tap('[data-part="1"]');
     if(await p.textContent('#headline')!=='The photon ring')fail('pin failed',width,height);
     await test('grazing ray',width,height);await tap('[data-part="2"]');await test('captured ray',width,height);
     assert.equal(await p.locator('#rays .geodesic').count(),1)
    }
    if(ch===3){
     await p.waitForSelector('#comparison');
     for(const key of ['Home','End']){
      await p.locator('#radiusControl').press(key);await paint();
      assert(Math.abs(await p.evaluate(()=>sgra.state.D)-(key==='Home'?20:1.05))<1e-6);
      await test('scrubber '+key,width,height)
     }
     await tap('[data-chapter="3"]');await tap('[data-a=closer]');await test('photon sphere',width,height)
    }
    if(ch===4){await tap('#read');await test('fall data',width,height);await tap('#aboutx')}
    if(ch>0){
     await tap('#share');await p.waitForSelector('#toast');
     await test('ch'+(ch+1)+' link copied',width,height)
    }
   }
   await tap('#home')
  }
  console.log('Journey, all five chapters and anatomy checked at '+sizes.length+' sizes');
  await tap('[data-chapter="1"]');await tap('[data-a=rel]');await tap('[data-a=pass]');
  await p.waitForFunction(()=>{
   if(sgra.state.tYr<2018.379||document.getElementById('approach').hidden)return false;
   if(sgra.state.play)document.getElementById('play').click();
   return true
  });
  assert.equal(await p.textContent('#einsteinShift'),'+206 km/s');
  for(const [width,height] of sizes){await size(width,height);await test('pericentre',width,height)}
  // At 1/64 speed the date includes the time. Keep the approach label
  // beside the full timestamp, including at short landscape heights.
  await tap('#settings');
  for(let i=0;i<6;i++)await tap('#slow');
  await tap('#aboutx');
  await p.waitForFunction(()=>/\d\d:\d\d/.test(document.getElementById('date').textContent));
  for(const [width,height] of sizes){await size(width,height);await test('slow pericentre',width,height)}
  await tap('#home');
  await tap('#phys');
  for(const summary of await p.locator('#about summary').all()) {
   if(!await summary.evaluate(el=>el.parentNode.open))await summary.tap()
  }
  for(const [width,height] of sizes){await size(width,height);await test('guide',width,height)}
  await tap('#aboutx');
  await tap('[data-chapter="0"]');
  for(const [button,name] of [['#settings','controls'],['#read','live data']]){
   await tap(button);
   for(const [width,height] of sizes){await size(width,height);await test(name,width,height)}
   await tap('#aboutx')
  }
  await tap('[data-chapter="3"]');await tap('[data-a="next"]');
  await p.waitForFunction(()=>sgra.state.mode==='fall');
  for(let i=0;i<3;i++)await tap('[data-a="ffast"]');
  await p.waitForFunction(()=>{
   if(document.getElementById('horizon').hidden)return false;
   if(sgra.state.play)document.getElementById('play').click();
   return true
  },null,{timeout:45000});
  for(const [width,height] of sizes){await size(width,height);await test('horizon',width,height)}
  await tap('#play');
  await p.waitForFunction(()=>{
   if(document.getElementById('headline').textContent!=='Tidal forces')return false;
   if(sgra.state.play)document.getElementById('play').click();
   return true
  },null,{timeout:45000});
  for(const [width,height] of sizes){await size(width,height);await test('tidal forces',width,height)}
  await tap('#play');
  await p.waitForFunction(()=>sgra.state.mode==='end',null,{timeout:45000});
  for(const [width,height] of sizes){await size(width,height);await test('end',width,height)}
  console.log('Field guide, controls, live data, tidal forces and end screen checked at '+sizes.length+' sizes');
  await tap('#again');
  const atlas=new URL(url);atlas.searchParams.set('view','atlas');
  await p.goto(atlas.href);await ready();
  for(const [width,height] of sizes){
   await size(width,height);await test('atlas',width,height);
   await tap('#share');await p.waitForSelector('#toast');await test('atlas link copied',width,height);
   await tap('#inspect');await test('catalogue',width,height);
   for(const which of ['fast','eccentric','closest','hot','giant','all']){
    await tap('[data-filter="'+which+'"]');await test('catalogue '+which,width,height)
   }
   assert.equal(await p.locator('#catalogue button').count(),39);await tap('#close');
   await tap('#dive');await p.waitForSelector('body.near');await test('dived',width,height);
   await tap('#share');await p.waitForSelector('#toast');await test('dive link copied',width,height);
   await tap('#dive');await p.waitForSelector('body:not(.near)')
  }
  console.log('Atlas, catalogue and dive checked at '+sizes.length+' sizes');
 } finally {await b.close()}
 console.log(engine.name(),checks-start+' layout checks, '+(targets-initialTargets)+' controls measured');
}
(async()=>{
 if(!process.argv.includes('--chromium'))await run(webkit);
 if(!process.argv.includes('--webkit'))await run(chromium);
 if(failures.length)throw new Error(failures.length+' failed layout checks');
 console.log(checks+' layout checks passed, '+targets+' controls checked at 44 × 44 px minimum');
})().catch(e=>{console.error(e);process.exitCode=1})
