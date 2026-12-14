// Browser regressions for caching, startup, context recovery and fallback navigation.
// Observe real GPU calls. The separate point-source fixture reads brightness
// before the colour map, without changing shaders in the live viewer.
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const url=process.env.SGR_URL||pathToFileURL(resolve(__dirname,'..','index.html')).href;
const atlas=new URL(url);atlas.searchParams.set('view','atlas');

function controllerTest(name){
 const html=readFileSync(resolve(__dirname,'..',name,'index.html'),'utf8');
 const code=html.slice(html.indexOf('function resolutionController('),html.indexOf('function boot('));
 const adapt=runInNewContext(code+';resolutionController()');
 let now=0,scale=1;
 const run=(n,ms,depth=4.2)=>{
  while(n--)scale=adapt(now+=ms,ms/1000,scale,1.1,depth,'orbit')
 };
 run(38,24);
 assert(Math.abs(scale-Math.sqrt(16/24))<1e-8,'Drop should reflect GPU area');
 const reduced=scale;
 run(290,1000/60);
 assert.equal(scale,reduced,'Avoid oscillation during cooldown');
 run(1200,1000/60);
 assert(scale>reduced&&scale<1,'Do not retest the failing scale in the same scene');
 run(500,1000/60,19.5);
 assert(scale>1,'Depth change must release the previous ceiling');
 run(80,16.67);
 assert(scale<=1.1,'Respect upper bound');
 if(name==='falling'){
  for(const [depth,scene] of [[1.05,'orbit'],[19.5,'orbit'],[1.9,'fall']]){
   const close=runInNewContext(code+';resolutionController()');
   let at=0,h=1;
   for(let j=0;j<78;j++)h=close(at+=17.5,.0175,h,1.1,depth,scene);
   assert(h<1&&h>.9,'Detect recurring late frames in '+scene+' at '+depth)
  }
  const drag=runInNewContext(code+';resolutionController()');
  const budget=Math.sqrt(640000/(1366*768));
  let time=0,qDrag=budget;
  for(let i=0;i<180;i++)qDrag=drag(time+=16.67,.01667,qDrag,budget,20*(1.05/20)**(i/179),'orbit');
  assert.equal(qDrag,budget,'Stay within the moving ray budget');
  for(let i=0;i<260;i++)qDrag=drag(time+=16.67,.01667,qDrag,1.1,1.05,'orbit');
  assert(qDrag>budget*1.1,'Recover detail after releasing the distance control');
  const limited=runInNewContext(code+';resolutionController()');
  let q=1.1,t=0;
  for(let i=0;i<40;i++)q=limited(t+=21,.021,q,1.1,1.7,'fall');
  q=limited(t+=17,.017,q,1.1,1.03,'fall');
  assert(q<.91,'Leave headroom for the loss of early termination at the horizon');
  for(let i=0;i<600;i++)q=limited(t+=16.67,.01667,q,1.1,.85,'fall');
  assert(q<.91,'Hold the horizon budget through the crossing');
  const fast=runInNewContext(code+';resolutionController()');
  assert.equal(fast(1,.016,1.1,1.1,1,'fall'),1.1,'Do not penalize an unconstrained GPU')
 }
}
controllerTest('falling');controllerTest('orbits');
console.log('Adaptive resolution drop, cooldown and scene reset passed');

async function beamResponse(page){
 // Feed a 2×2 point source through both production blur passes and the
 // cubic mip reconstruction. Use different odd ray/display sizes so a
 // half-texel drift or aliasing at a mip boundary cannot hide by symmetry.
 const html=readFileSync(resolve(__dirname,'..','falling','index.html'),'utf8');
 const section=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
 const fixture=[
  section('const VS_FULL=', 'const BBF='),
  section('const FS_BEAM=', '// Target a 60 Hz').replace(/o=vec4\(radioMap\(.*?;return;/,'o=vec4(8.*power,0.,0.,1.);return;'),
  section(' const tex=(target',' const cr=(a,b)'),
  section(' let beamTargets='," // ---- the eye's photometry"),
  'return {tex,radioBeam,programs:linkPrograms(gl,[[VS_FULL,FS_BEAM],[VS_FULL,FS_COMP]],()=>true)}'
 ].join('\n');
 const samples=await page.evaluate(async fixture=>{
  const c=document.createElement('canvas'),w=c.width=713,h=c.height=481,rw=781,rh=527,sigma=19.7;
  const gl=c.getContext('webgl2',{antialias:false});
  gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float');
  const ray={},kernel={},make=new Function('gl','W','H','RW','RH','rayT','BEAM',fixture);
  const {tex,radioBeam,programs}=make(gl,w,h,rw,rh,ray,kernel);
  const [beam,comp]=await programs;Object.assign(kernel,beam);
  ray.t=tex(gl.TEXTURE_2D,gl.RGBA16F,rw,rh,gl.LINEAR,gl.CLAMP_TO_EDGE);
  const out=[],patch=new Float32Array(16),arr=new Uint8Array(160*160*4);
  gl.disable(gl.DITHER);
  for(const [x,y] of [[390,263],[397,254]]){
   const write=v=>{
    gl.bindTexture(gl.TEXTURE_2D,ray.t);
    gl.texSubImage2D(gl.TEXTURE_2D,0,x-1,y-1,2,2,gl.RGBA,gl.FLOAT,patch.fill(v))
   };
   write(64);
   const t=radioBeam(sigma);
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h);
   gl.useProgram(comp.p);gl.bindTexture(gl.TEXTURE_2D,t);
   gl.uniform2f(comp.u.uRes,w,h);gl.uniform1f(comp.u.uBeam,sigma);
   gl.drawArrays(gl.TRIANGLES,0,3);
   const left=Math.round(x*w/rw)-80,bottom=Math.round(y*h/rh)-80;
   gl.readPixels(left,bottom,160,160,gl.RGBA,gl.UNSIGNED_BYTE,arr);
   let sum=0,mx=0,my=0,peak=0,area=0;
   for(let i=0;i<160*160;i++){
    const v=arr[4*i];sum+=v;mx+=v*(i%160+.5);my+=v*(Math.floor(i/160)+.5);peak=Math.max(peak,v)
   }
   for(let i=0;i<arr.length;i+=4)if(arr[i]>peak/2)area++;
   out.push({peak,width:20*Math.sqrt(area/(2*Math.PI*Math.log(2)))/sigma,
    offset:Math.hypot(left+mx/sum-x*w/rw,bottom+my/sum-y*h/rh),error:gl.getError()});
   write(0)
  }
  return out
 },fixture);
 for(const sample of samples){
  assert.equal(sample.error,0);
  assert(sample.peak>128&&sample.peak<255&&Math.abs(sample.width-20)<.2&&sample.offset<.15,
   'Resolve and centre the 20 μas beam: '+JSON.stringify(sample))
 }
 console.log('Point source FWHM (μas)',samples.map(s=>s.width.toFixed(2)).join(', '),'passed')
}

async function run(engine){
 const browser=await engine.launch(engine===chromium?{channel:'chromium',
  args:process.platform==='darwin'?['--use-angle=metal']:[]}: {});
 try{
  const errors=[];
  const p=await browser.newPage({viewport:{width:720,height:760},reducedMotion:'reduce',hasTouch:true,isMobile:true});
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(e.message));
  await beamResponse(p);
  await p.addInitScript(()=>{
   const counts=window.glCounts={draw:0,trails:0,cube:0,compile:0,link:0,lateCompile:false};
   requestAnimationFrame(function firstPaint(){
    if(!document.querySelector('h1')?.getClientRects().length){requestAnimationFrame(firstPaint);return}
    counts.titleBeforeCompilation=counts.compile===0
   });
   const gl=WebGL2RenderingContext.prototype,extension=gl.getExtension;
   gl.getExtension=function(name){
    const result=extension.call(this,name);
    if(result&&name==='KHR_parallel_shader_compile')counts.completionKey=result.COMPLETION_STATUS_KHR;
    return result
   };
   function observe(name,fn){
    const original=gl[name];
    gl[name]=function(...args){fn(...args);return original.apply(this,args)}
   }
   observe('compileShader',()=>{counts.compile++;if(counts.link)counts.lateCompile=true});
   observe('linkProgram',()=>counts.link++);
   observe('getProgramParameter',(_,key)=>{if(key===counts.completionKey)counts.polled=true});
   // Sample the *actual* launch vectors sent to the shader, so a second
   // rotation in the camera path is caught even when the analytic limb is correct.
   const locations=new WeakMap(),getLocation=gl.getUniformLocation;
   gl.getUniformLocation=function(program,name){
    const loc=getLocation.call(this,program,name);
    if(loc&&['uCam','uF','uAx','uTrails','uKerr','uBeam'].includes(name))locations.set(loc,name);
    return loc
   };
   window.launch={};
   observe('uniform3fv',(location,value)=>{
    const name=locations.get(location);
    if(name)launch[name]=Array.from(value)
   });
   observe('uniform1f',(location,value)=>{
    const name=locations.get(location);if(name)launch[name]=value
   });
   observe('uniform4f',(location,...value)=>{if(locations.get(location)==='uKerr')launch.uKerr=value});
   // Independent reference: project the double roots R=R'=0 parameterized by spherical radius.
   function kerrProbe(gl,launch){
    const {uCam:eye,uAx:axis}=launch,D=Math.hypot(...eye),a=.47;
    const h=gl.drawingBufferHeight,w=gl.drawingBufferWidth,px=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,px);
    const mu=axis.reduce((s,x,i)=>s+x*eye[i],0)/D,si=Math.sqrt(1-mu*mu),S=D*D+a*a*mu*mu;
    const delta=D*D-D+a*a,A=(D*D+a*a)**2-delta*a*a*si*si;
    const f=h/2/Math.tan(21*Math.PI/180),curves=[];
    for(let r=.67;r<=2;r+=.001){
     const d=r*r-r+a*a,l=(r*r+a*a-2*r*d/(r-.5))/a;
     const q=4*r*r*d/(r-.5)**2-(l-a)**2,theta=q+a*a*mu*mu-(l*mu/si)**2;
     if(theta<=0)continue;
     const E=Math.sqrt(S*delta/A)/(1-a*D*l/A),x=E*l/si/Math.sqrt(A/S),y=E*Math.sqrt(theta/S);
     const scale=f/Math.sqrt(1-x*x-y*y);
     curves.push([x*scale,y*scale])
    }
    const green=(x,y)=>px[(Math.floor(y+h/2)*w+Math.floor(x+w/2))*4+1];
    const peaks=Array.from({length:17},()=>[]);
    const peakY=Math.max(...curves.map(c=>c[1]));
    for(let j=1;j<curves.length-1;j++){
     const [x,y]=curves[j];if(y<peakY*.56)continue;
     const dx=curves[j+1][0]-curves[j-1][0],dy=curves[j+1][1]-curves[j-1][1],norm=Math.hypot(dx,dy);
     peaks.forEach((row,i)=>row.push(green(x+(i-8)*.5*dy/norm,y-(i-8)*.5*dx/norm)))
    }
    const med=peaks.map(r=>r.sort((x,y)=>x-y)[r.length>>1]);
    return {med,offset:(med.indexOf(Math.max(...med))-8)*.5,bounds:[curves[0][0],curves.at(-1)[0],peakY]};
   }
   const draw=gl.drawArrays;
   gl.drawArrays=function(...args){
    counts.draw++;draw.apply(this,args);
    if(args[1]===40*319*6&&args[2]===319*6)counts.reference=(counts.reference||0)+1;
    if(args[1]===0&&args[2]===4*319*6)counts.rosette=(counts.rosette||0)+1;
    if(!(window.sampleEye||window.sampleRim||window.sampleKerr||window.sampleRadio)||this.getParameter(this.FRAMEBUFFER_BINDING)!==null)return;
    if(window.sampleKerr){
     window.kerrSample=kerrProbe(this,launch);window.sampleKerr=false;return
    }
    if(window.sampleRadio){
     const h=this.drawingBufferHeight,w=this.drawingBufferWidth,px=new Uint8Array(w*h*4);
     this.readPixels(0,0,w,h,this.RGBA,this.UNSIGNED_BYTE,px);
     const D=Math.hypot(...launch.uCam);
     const radius=.5*h*Math.tan(Math.asin(Math.sqrt(27)/2*Math.sqrt(1-1/D)/D))/Math.tan(21*Math.PI/180);
     const dark=[],rim=[],beyond=[];
     let edge=0;
     for(let y=0;y<h;y+=2)for(let x=1;x<w;x+=2){
      const i=(y*w+x)*4,r=Math.hypot(x-w*.5,y-h*.5)/radius;
      if(r<.35)dark.push(px[i+1]);
      if(r>.85&&r<1.25)rim.push(px[i+1]);
      if(r>2.45)beyond.push(px[i]);
      edge=Math.max(edge,Math.abs(px[i]-px[i-4]))
     }
     const median=row=>row.sort((x,y)=>x-y)[row.length>>1];
     window.radioSample={dark:median(dark),rim:median(rim),outside:median(beyond),edge,FWHM:launch.uBeam*Math.sqrt(8*Math.log(2))*51.8/(2*radius)};
     window.sampleRadio=false;return
    }
    if(window.sampleRim){
     // Fit the ring in the final Atlas image, away from the foreground disk.
     // With 40° vertical FOV the flat-space error at 16 Rₛ would exceed 5 px.
     const h=this.drawingBufferHeight,d=Math.hypot(...launch.uCam);
     const angle=Math.asin(Math.sqrt(27)/2*Math.sqrt(1-1/d)/d);
     const predicted=.5*h*Math.tan(angle)/Math.tan(Math.PI/9);
     const radius=Math.ceil(predicted+8),size=radius*2,px=new Uint8Array(size*size*4);
     this.readPixels((this.drawingBufferWidth>>1)-radius,(h>>1)-radius,size,size,this.RGBA,this.UNSIGNED_BYTE,px);
     const rings=Array.from({length:29},()=>[]);
     for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      if(Math.abs(y+.5-radius)<predicted*.58)continue;
      const offset=Math.hypot(x+.5-radius,y+.5-radius)-predicted;
      const ring=rings[Math.round(offset*2)+14];
      if(ring)ring.push(px[(y*size+x)*4+1])
     }
     const medians=rings.map(row=>row.sort((a,b)=>a-b)[row.length>>1]);
     const peak=Math.max(...medians);
     window.rimSample={d,peak,offset:(medians.indexOf(peak)-14)/2};
     window.sampleRim=false;return
    }
    // A foreground flare may cross the exact centre. Sample the median
    // interior brightness and the bright limb in a surrounding annulus.
    const radius=Math.floor(this.drawingBufferHeight*.2),size=2*radius;
    const pixels=new Uint8Array(size*size*4);
    this.readPixels((this.drawingBufferWidth>>1)-radius,(this.drawingBufferHeight>>1)-radius,
      size,size,this.RGBA,this.UNSIGNED_BYTE,pixels);
    const dark=[],bright=[];
    for(let y=0;y<size;y+=2)for(let x=0;x<size;x+=2){
     const r=Math.hypot(x-radius,y-radius)/this.drawingBufferHeight;
     const green=pixels[(y*size+x)*4+1];
     if(r<.08)dark.push(green);
     if(r>.09&&r<.2)bright.push(green)
    }
    dark.sort((a,b)=>a-b);bright.sort((a,b)=>a-b);
    window.eyeSample={shadow:dark[dark.length>>1],rim:bright[Math.floor(bright.length*.99)]};
    window.sampleEye=false
   };
   observe('texSubImage2D',(...a)=>{if(a[4]===320&&a[5]===40)counts.trails++});
   observe('bufferSubData',(...a)=>{if(a[2].length>80000)counts.trails++});
   observe('clear',()=>counts.cube++);
   const proto=window.AudioContext.prototype,buf=proto.createBuffer;
   window.audioInfo={swoops:0};
   proto.createBuffer=function(channels,length,sampleRate){
    window.audioInfo.ctx=this;
    if(channels===1&&length===sampleRate*9)window.audioInfo.swoops++;
    return buf.call(this,channels,length,sampleRate)
   }
  });
  const frames=n=>p.evaluate(async count=>{for(let i=0;i<count;i++)await new Promise(requestAnimationFrame)},n);
  const state=()=>p.evaluate(()=>sgra.state);
  const counts=()=>p.evaluate(()=>glCounts);
  const ready=()=>p.waitForFunction(()=>window.sgra?.state.running&&document.querySelector('#err').hidden);
  const healthy=async()=>{
   assert.equal(await p.evaluate(()=>document.querySelector('canvas').getContext('webgl2').getError()),0);
   assert.deepEqual(errors,[])
  };
  const tap=async s=>{await p.locator(s).tap();await frames(3)};
  for(const [which,address] of [['Journey',url],['Atlas',atlas.href]]){
   const journey=which==='Journey';
   await p.goto(address);await ready();await frames(3);
   const startup=await counts();
   assert(startup.titleBeforeCompilation,'Give the HTML title a frame before compiling shaders');
   if(startup.completionKey)assert(startup.polled,'Use KHR completion status when available');
   assert(startup.compile>startup.link&&startup.link>0&&!startup.lateCompile,'Compile all shaders before linking');
   assert.equal(await p.getAttribute('canvas','role'),'img');
   if(journey){await tap('[data-chapter="0"]');await tap('#play')}
   assert.equal((await state()).play,false);
   const initial=await counts();assert(initial.trails>0);
   await frames(12);assert.equal((await counts()).trails,initial.trails,'Paused trail upload');
   const before=await state();
   await p.keyboard.press('Shift+ArrowLeft');await p.keyboard.press('Shift+ArrowUp');await frames(2);
   const after=await state();
   assert(after.yaw!==before.yaw&&after.pitch!==before.pitch,'Shift+arrows should rotate camera');
   assert.equal(after.chapter,before.chapter);assert.equal(after.sel,before.sel);
   assert.equal((await counts()).trails,initial.trails,'Camera rotation should not rebuild an orbit');
   await p.keyboard.press('r');await frames(3);
   assert((await counts()).trails>initial.trails,'Changing precession must refresh trails');
   if(journey){
    await tap('[data-chapter="3"]');await tap('#play');
    const cached=await counts();assert(cached.cube>=6);
    await frames(12);assert.equal((await counts()).cube,cached.cube,'Static cubemap redraw');
    await p.keyboard.press('t');await frames(3);
    const off=await counts();await tap('#play');await frames(8);await tap('#play');
    assert.equal((await counts()).trails,off.trails);assert.equal((await counts()).cube,off.cube);
    await p.keyboard.press('t');await frames(3);
    assert.equal(await p.locator('#comparison output').count(),0);
   }
   await tap(journey?'#phys':'#inspect');
   const openCounts=await counts(),openTime=(await state()).tYr;
   const width=await p.evaluate(()=>document.querySelector('canvas').width);
   await p.setViewportSize({width:760,height:720});await frames(6);
   assert.equal((await counts()).draw,openCounts.draw,'Drawer should freeze rendering');
   assert.equal((await state()).tYr,openTime,'Drawer should freeze time');
   assert.equal(await p.evaluate(()=>document.querySelector('canvas').width),width,'Resize must not clear the paused canvas');
   await tap(journey?'#aboutx':'#close');
   await p.waitForFunction(w=>document.querySelector('canvas').width!==w,width);
   assert((await counts()).draw>openCounts.draw);
   await tap('#snd');assert.equal(await p.getAttribute('#snd','aria-pressed'),'true');
   if(!journey){
    await tap('#dive');await p.evaluate(()=>{window.sampleRim=true});
    await p.waitForFunction(()=>!!window.rimSample);
    const rim=await p.evaluate(()=>rimSample);
    assert(Math.abs(rim.d-16)<.01&&rim.peak>70&&Math.abs(rim.offset)<=1,'Atlas shadow radius: '+JSON.stringify(rim));
    console.log(engine.name(),'Atlas shadow radius within 1 px of the static-observer prediction');
    await tap('#dive');
    assert.equal(await p.evaluate(()=>audioInfo.swoops),1,'Reuse one 9 s noise buffer')
   }
   const previous=await state();
   const canLose=await p.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2');
    window.resetGL=gl.getExtension('WEBGL_lose_context');
    if(!resetGL)return false;
    resetGL.loseContext();return true
   });
   if(canLose){
    await p.waitForFunction(()=>!sgra.state.running&&!document.querySelector('#err').hidden);
    await p.waitForFunction(()=>audioInfo.ctx.state!=='running');
    await p.evaluate(()=>resetGL.restoreContext());await ready();await frames(3);
    const restored=await state();
    for(const k of ['sel','chapter','play','tYr','relK','D'])assert.equal(restored[k],previous[k],'Lost '+k+' on reset');
    if(journey)await tap('#snd');
    assert.equal(await p.getAttribute('#snd','aria-pressed'),'false');
    const recovered=await counts();await frames(5);
    assert((await counts()).draw>recovered.draw,'Render loop must restart');
    console.log(engine.name(),which,'caching, keyboard, drawer resize, audio and context recovery passed')
   }else{
    assert.notEqual(engine,chromium,'Context loss extension required in Chromium');
    console.log(engine.name(),which,'caching, keyboard, drawer resize and audio passed, context loss extension unavailable')
   }
   if(journey){
    await tap('[data-chapter="1"]');await tap('[data-a=rel]');
    assert((await counts()).reference>0,'Draw the unprecessed ribbon beneath the rosette');
    assert((await counts()).rosette>0,'Draw the densely sampled eight-lap S2 rosette');
    await tap('[data-a=rel]');const {reference,rosette}=await counts();await frames(5);
    assert.equal((await counts()).reference,reference,'Reference should hide at true scale');
    assert.equal((await counts()).rosette,rosette,'Return to the measured orbit at true scale');
    await tap('[data-chapter="2"]');await tap('#settings');
    await p.locator('#spin').press('End');await frames(3);
    const spin=await p.evaluate(()=>launch.uKerr);
    assert(Math.abs(spin[0]-.47)<1e-6&&Math.abs(spin[1]-1.01179655)<1e-6);
    await tap('#aboutx');await tap('#clear');
    await p.evaluate(()=>{window.sampleKerr=true});await p.waitForFunction(()=>!!window.kerrSample);
    const k=await p.evaluate(()=>kerrSample);
    assert(Math.abs(k.offset)<=1&&Math.max(...k.med)>k.med[0]+60,'Kerr rim must follow spherical photon orbits '+JSON.stringify(k));
    assert(k.bounds[0]<.6*k.bounds[2]&&k.bounds[1]<-1.25*k.bounds[2]);
    await tap('#restore');await tap('#settings');await tap('[data-spin="0"]');await tap('#eht');await tap('#clear');
    await p.evaluate(()=>{window.sampleRadio=true});await p.waitForFunction(()=>!!window.radioSample);
    const radio=await p.evaluate(()=>radioSample);
    assert(Math.abs(radio.FWHM-20)<.01&&radio.rim>radio.dark+24&&radio.outside<20&&radio.edge<30,
     'Gaussian radio image should be smooth around a dark centre '+JSON.stringify(radio));
    await tap('#restore');await tap('#views [data-mode=sim]');
    console.log(engine.name(),'Newton reference, Kerr rim offset',k.offset,'px, radio FWHM',radio.FWHM.toFixed(2),'μas passed');
    await tap('[data-chapter="2"]');await p.keyboard.press('h');await tap('#clear');
    await p.waitForFunction(()=>sgra.state.eyeK===1&&Math.abs(sgra.state.D-19.5)<1e-5);
    await p.waitForTimeout(3200); // allow real exposure adaptation
    await p.evaluate(()=>{window.sampleEye=true});
    await p.waitForFunction(()=>!!window.eyeSample);
    const {shadow,rim}=await p.evaluate(()=>eyeSample);
    assert(shadow<70&&rim>shadow+50,'Human Eye should have a dark shadow and resolved rim: '+JSON.stringify({shadow,rim}));
    await tap('#restore');await p.keyboard.press('h');
    await tap('[data-chapter="3"]');assert(Math.abs((await state()).D-4.2)<1e-5);
    const box=await p.locator('#radiusControl').boundingBox();
    const display=()=>p.evaluate(()=>[document.querySelector('#c').width,document.querySelector('#c').height]);
    const original=await display(),y=box.y+box.height/2;
    await p.mouse.move(box.x+8,y);await p.mouse.down();
    await p.mouse.move(box.x+box.width-9,y,{steps:16});await frames(2);
    const dragged=await state();await p.mouse.up();
    assert(dragged.D<1.25,'Drag must move the camera with the thumb');
    assert(dragged.RW*dragged.RH<=642000,'Bound the ray pass during a continuous drag');
    assert.deepEqual(await display(),original,'Keep the display at full resolution during a drag');
    await tap('[data-chapter="3"]');assert(Math.abs((await state()).D-4.2)<1e-5);
    const beforeClocks=await state();await frames(8);const afterClocks=await state();
    const ratio=(afterClocks.localSeconds-beforeClocks.localSeconds)/(afterClocks.EarthSeconds-beforeClocks.EarthSeconds);
    assert(Math.abs(ratio-Math.sqrt(1-1/4.2))<1e-6,'Clock ratio at 4.2 Rₛ');
    await tap('[data-a="next"]');await p.waitForFunction(()=>sgra.state.mode==='fall');
    for(let i=0;i<3;i++)await tap('[data-a="ffast"]');
    for(const [radius,limb] of [[1.25,44.2],[.65,54]]){
     await p.waitForFunction(r=>sgra.state.r<=r,radius,{timeout:30000});
     const angle=await p.evaluate(()=>{
      const {uCam,uF}=launch;
      return Math.acos(-uCam.reduce((sum,x,i)=>sum+x*uF[i],0)/Math.hypot(...uCam))*180/Math.PI
     });
     const trails=await p.evaluate(()=>launch.uTrails);
     if(radius>1)assert(trails>=0&&trails<.01,'Trails should be nearly gone at 1.25 Rₛ');
     else assert.equal(trails,0,'No orbit streaks on the interior sky');
     assert(Math.abs(angle-limb)<8,'Shadow outside the framing band at '+radius+' Rₛ: '+angle+' degrees')
    }
    console.log(engine.name(),'Human Eye contrast and Chapter 4 → 5 horizon framing passed')
   }
   await healthy();await p.setViewportSize({width:720,height:760})
  }
  if(engine===chromium){
   await p.setViewportSize({width:5120,height:2880});
   for(const address of [url,atlas.href]){
    await p.goto(address);await ready();await frames(3);
    const [pixels,rayPixels]=await p.evaluate(()=>{const c=document.querySelector('canvas');return [c.width*c.height,sgra.state.RW*sgra.state.RH]});
    assert(pixels>3000000&&pixels<=3600000);assert(rayPixels<=2400000);
    await healthy()
   }
   console.log('5K canvas area caps passed')
  }
  const half=await p.evaluate(()=>!!document.querySelector('canvas').getContext('webgl2').getExtension('EXT_color_buffer_half_float'));
  // Hide optional extensions only. The half-float implementation must be native.
  await p.addInitScript(canHalf=>{
   const gl=WebGL2RenderingContext.prototype,extension=gl.getExtension;
   gl.getExtension=function(name){
    if(name==='KHR_parallel_shader_compile'||(canHalf&&name==='EXT_color_buffer_float'))return null;
    return extension.call(this,name)
   }
  },half);
  await p.goto(atlas.href);await ready();await frames(4);await healthy();
  console.log(engine.name(),'Atlas without parallel compile passed,',half?'native half-float path passed':'native half-float extension unavailable');
  await p.close();
  const fallback=await browser.newPage({viewport:{width:375,height:553}});
  await fallback.addInitScript(()=>{
   const context=HTMLCanvasElement.prototype.getContext;
   HTMLCanvasElement.prototype.getContext=function(kind,...args){
    return kind==='webgl2'?null:context.call(this,kind,...args)
   }
  });
  await fallback.goto(atlas.href);await fallback.waitForSelector('#err');
  assert(await fallback.locator('#err button').isVisible());
  await Promise.all([fallback.waitForEvent('load'),fallback.locator('#err button').click()]);
  await fallback.waitForSelector('#err');
  await fallback.locator('#err a').click();
  assert.equal(new URL(fallback.url()).searchParams.get('view'),'journey');
  await fallback.waitForSelector('#err');assert.match(await fallback.textContent('#errText'),/WebGL 2/);
  console.log(engine.name(),'WebGL fallback and portable return link passed')
 }finally{await browser.close()}
}
run(chromium).then(()=>run(webkit)).catch(e=>{console.error(e);process.exitCode=1})
