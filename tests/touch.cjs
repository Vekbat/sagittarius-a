// Chromium exposes browser-level multi-touch input via CDP. The touch round trip also runs in WebKit.
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const url = process.env.SGR_URL || pathToFileURL(resolve(__dirname, '..', 'index.html')).href;

async function run(engine) {
  const browser = engine === webkit ? await webkit.launch() : await chromium.launch({
    channel: 'chromium', args: process.platform === 'darwin' ? ['--use-angle=metal'] : []
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce'
    });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const tap = selector => page.locator(selector).tap();
    const session = engine === chromium ? await page.context().newCDPSession(page) : null;
    const camera = () => page.evaluate(() => [sgra.state.yaw, sgra.state.pitch]);
    const stroke = async positions => {
      for (const [i, [x, y]] of positions.entries()) {
        await session.send('Input.dispatchTouchEvent', {
          type: i ? 'touchMove' : 'touchStart', touchPoints: [{ x, y, id: 0 }]
        });
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const gestures = async (name, drawer) => {
      // The total length exceeds 30px but the finger never leaves its 10px tap radius.
      const start = await camera();
      await stroke([[187,310],[192,314],[183,308],[192,315],[187,310]]);
      assert.deepEqual(await camera(), start, 'Jitter must not rotate the view');
      await stroke([[187,310],[194,318],[214,329]]);
      assert.notDeepEqual(await camera(), start, 'A deliberate drag must rotate the view');
      const dragged = await camera();
      await tap(drawer);
      await page.waitForSelector('dialog[open]');
      await session.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.5 });
      await page.waitForFunction(() => visualViewport.scale > 1.02 && getComputedStyle(document.querySelector('canvas')).touchAction === 'auto');
      await page.keyboard.press('Escape');
      await page.waitForSelector('dialog[open]', {state:'hidden'});
      await stroke([[130,205],[154,210],[174,219]]);
      assert.deepEqual(await camera(), dragged, 'Zoomed page gestures should stay with the browser');
      await session.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
      await page.waitForFunction(() => visualViewport.scale <= 1.02 && document.querySelector('canvas').style.touchAction === 'none');
      await stroke([[187,310],[211,310],[230,328]]);
      assert.notDeepEqual(await camera(), dragged, 'Resetting page zoom must restore camera gestures');
      console.log(name, 'tap tolerance, drag and page zoom recovery passed in Chromium');
    };
    const sound = async () => {
      for (const expected of ['true', 'false']) {
        await tap('#snd');
        assert.equal(await page.getAttribute('#snd', 'aria-pressed'), expected);
        await page.waitForTimeout(130);
      }
    };
    await page.goto(url);
    await page.waitForFunction(() => window.sgra?.state.running);
    await sound();
    if (engine === chromium) {
      await tap('[data-chapter="2"]');
      await page.waitForFunction(() => sgra.state.mode === 'orbit' && !sgra.state.flight);
      const distance = await page.evaluate(() => sgra.state.D);
      await gestures('Journey', '#phys');
      const touch = (type, span) => session.send('Input.dispatchTouchEvent', {
        type, touchPoints: span ? [-1, 1].map((sign, id) => ({ x: 187 + sign*span, y: 310, id })) : []
      });
      await touch('touchStart', 45);
      for (const span of [50, 65, 80, 95, 110]) await touch('touchMove', span);
      await touch('touchEnd');
      await page.waitForFunction(d => sgra.state.D < d * .75, distance);
      console.log('Two-finger zoom passed in Chromium');
      await tap('#home');
    }
    await tap('a.atlas');
    await page.waitForFunction(() => !!document.getElementById('inspect') && window.sgra?.state.running);
    if (session) await gestures('Atlas', '#inspect');
    await sound();
    await tap('nav.route a');
    await page.waitForFunction(() => window.sgra?.state.mode === 'intro');
    const visit=async params=>{
      const address=new URL(url);address.search=params;
      await page.goto(address.href);
      await page.waitForFunction(()=>window.sgra?.state.running);
    };
    await visit('chapter=3&anatomy=0');
    assert(!await page.isVisible('#coach'),'Reduced motion omits the coachmark');
    assert.equal(await page.locator('#rays .pulse').count(),0);
    if(session){
      await stroke([[185,360],[204,383],[230,399]]);
      await page.waitForFunction(()=>sgra.state.part===-1&&document.getElementById('rays').hidden)
    }
    for(const viewport of [{width:390,height:844},{width:844,height:390}]){
      await page.setViewportSize(viewport);
      await visit('chapter=2');
      await tap('[data-a=rel]');
      assert(await page.isVisible('#spectrum'));
      await tap('[data-chapter="2"]');
      await tap('#views [data-mode=eht]');
      await page.waitForFunction(()=>sgra.state.beamSigma>0);
      await tap('#views [data-mode=sim]');await tap('#settings');
      await page.locator('#spin').scrollIntoViewIfNeeded();
      const slider=await page.locator('#spin').boundingBox();
      assert(slider.height>=44);
      await page.touchscreen.tap(slider.x+slider.width/2,slider.y+slider.height/2);
      await page.waitForFunction(()=>Math.abs(sgra.state.spin-.47)<.03);
      await tap('[data-spin=".9"]');assert.equal(await page.textContent('#isco'),'ISCO 1.16 Rₛ');
      await tap('#aboutx');await tap('[data-a=explain]');await tap('[data-part="1"]');
      await page.waitForFunction(()=>sgra.state.part===1&&document.querySelectorAll("#rays .geodesic").length===1);
      assert.equal(await page.locator('#rays .geodesic').count(),1);
      assert(await page.isVisible('#rays'));
      await tap('[data-chapter="3"]');
      await page.waitForSelector('#radiusControl');
      const box=await page.locator('#radiusControl').boundingBox();
      assert(box.height>=44);
      const touchAt=frac=>page.touchscreen.tap(box.x+9+(box.width-18)*frac,box.y+box.height/2);
      await touchAt(.88);await page.waitForFunction(()=>Math.abs(sgra.state.D-1.5)<.06);
      await touchAt(.12);await page.waitForFunction(()=>sgra.state.D>12);
      if(session){
        await stroke([.12,.25,.5,.66,.8,.95].map(f=>[box.x+9+(box.width-18)*f,box.y+22]));
        await page.waitForFunction(()=>sgra.state.D<1.4)
      }
      assert(!await page.isVisible('#pulseEarth'),'No reduced-motion pulses');
      await visit('view=atlas');await tap('#inspect');await tap('[data-filter=closest]');
      await tap('#catalogue button:first-child');assert.equal(await page.textContent('#sn'),'S175');
      await tap('#close')
    }
    await page.emulateMedia({reducedMotion:'no-preference'});
    await visit('chapter=1');
    assert(await page.evaluate(()=>matchMedia('(pointer: coarse)').matches),'Touch device emulation required');
    await page.waitForSelector('#coach');
    assert.equal(await page.locator('#coach').evaluate(el=>getComputedStyle(el).pointerEvents),'none');
    await tap('#play');assert(!await page.isVisible('#coach'));
    if(session){
      const box=await page.locator('#share').boundingBox();
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+22,y:box.y+22,id:0}]});
      await page.waitForTimeout(275);
      const held=await page.locator('#share').boundingBox();
      assert(held.width>=44&&held.height>=44,'Pressed share target must retain its full hit area');
      await session.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]})
    }
    await visit('chapter=3&anatomy=0');
    await page.waitForSelector('#rays .pulse');
    assert(!await page.isVisible('#coach'),'Dismissal should survive navigation');
    const pulses=()=>page.locator('#rays .pulse').first().getAttribute('transform');
    const first=await pulses();await page.waitForTimeout(220);
    assert.notEqual(await pulses(),first,'Pulse follows the light path');
    // Share immediately after turning the phone. A late camera ease or a CSS
    // transform transition on a pin can move it under an already placed toast.
    const originalSize=page.viewportSize();
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{}}}));
    await tap('[data-part="1"]');
    await page.setViewportSize({width:430,height:932});
    for(const size of [{width:568,height:320},{width:430,height:932}]){
      await page.setViewportSize(size);await tap('#share');await page.waitForSelector('#toast');
      const clash=await page.evaluate(async()=>{
        for(let frame=0;frame<24;frame++){
          await new Promise(requestAnimationFrame);
          const message=document.getElementById('toast').getBoundingClientRect();
          if(!message.width)return 'Missing confirmation';
          for(const pin of document.querySelectorAll('.pin')){
            const b=pin.getBoundingClientRect();
            if(b.right>message.left&&b.left<message.right&&b.top<message.bottom&&b.bottom>message.top)
              return pin.getAttribute('aria-label')+' at frame '+frame
          }
        }
        return null
      });
      assert.equal(clash,null,'Share confirmation must clear moving labels at '+size.width+' px')
    }
    await page.setViewportSize(originalSize);
    await visit('chapter=4&r=1.5');
    await page.waitForSelector('#radiusControl');
    // Check the two actually displayed pulse trains in their own clock
    // units, discarding the initial, potentially partial phase.
    const intervals=await page.evaluate(async()=>{
      const read=()=>[sgra.state.localSeconds,sgra.state.EarthSeconds];
      const rings=['pulseLocal','pulseEarth'].map(id=>document.getElementById(id));
      const times=[[],[]],active=[true,true],deadline=performance.now()+6500;
      while(times.some(a=>a.length<2)&&performance.now()<deadline){
        await new Promise(requestAnimationFrame);
        const seconds=read();
        rings.forEach((ring,i)=>{
          const lit=Number(ring.getAttribute('opacity'))>.5;
          if(lit&&!active[i])times[i].push(seconds[i]);
          active[i]=lit
        })
      }
      return times.map(a=>a[1]-a[0])
    });
    assert(Math.abs(intervals[0]-5)<.3&&Math.abs(intervals[1]-5*Math.sqrt(3))<.5,
      'Local and Earth intervals at 1.5 Rₛ: '+intervals);
    await page.evaluate(()=>{
      const set=AudioParam.prototype.setTargetAtTime;
      window.bass=[];
      AudioParam.prototype.setTargetAtTime=function(hz,t,ramp){
        if(Math.abs(ramp-.43)<.001&&hz>60&&hz<100)bass.push(hz);
        return set.call(this,hz,t,ramp)
      }
    });
    await tap('#snd');await page.waitForFunction(()=>bass.length>1);
    // The initial unlock schedules an unshifted note before the camera
    // supplies the first gravitational shift to the running audio graph.
    const low=await page.evaluate(()=>bass.at(-1));
    const at=await page.locator('#radiusControl').boundingBox();
    await page.touchscreen.tap(at.x+10,at.y+22);
    await page.waitForFunction(hz=>sgra.state.D>18&&bass.at(-1)<.91*hz,low);
    const {hz,r}=await page.evaluate(()=>({hz:bass.at(-1),r:sgra.state.D}));
    assert(Math.abs(hz/low-((1-1/1.5)/(1-1/r))**.135)<.003,'Pitch tracks gravitational shift');
    await tap('#snd');
    console.log(engine.name(),'pulse intervals (seconds)',intervals.map(t=>t.toFixed(2)),'and drone pitch passed');
    await page.evaluate(()=>sessionStorage.removeItem('sgra.touch.v2'));
    await visit('view=atlas');await page.waitForSelector('#coach');
    await page.waitForSelector('#coach',{state:'hidden',timeout:6500});
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('sgra.touch.v2')),'1');
    for(const viewport of [{width:390,height:844},{width:844,height:390}]){
      await page.setViewportSize(viewport);
      for(const link of ['chapter=2&rel=100','chapter=3&anatomy=1','chapter=4&r=1.5']){
        await page.evaluate(()=>sessionStorage.removeItem('sgra.touch.v2'));
        await visit(link);await page.waitForSelector('#coach');
        const overlap=await page.evaluate(()=>{
          const hint=document.getElementById('coach').getBoundingClientRect();
          return [...document.querySelectorAll('button,a,input,#spectrum,#comparison,.narrative')].filter(n=>{
            if(!n.offsetWidth||getComputedStyle(n).visibility!=='visible')return false;
            const b=n.getBoundingClientRect();
            return b.right>hint.left&&b.left<hint.right&&b.top<hint.bottom&&b.bottom>hint.top
          }).map(n=>n.id||n.className)
        });
        assert.deepEqual(overlap,[],link+' touch hint must clear the loaded view')
      }
    }
    console.log('Touch observations, reference, scrubber, filters, coachmark and pulse motion passed in',engine.name());
    assert.deepEqual(errors, []);
    console.log('Sound switches and atlas round trip passed in', engine.name());
  } finally {
    await browser.close();
  }
}
run(chromium).then(() => run(webkit)).catch(e => { console.error(e); process.exitCode = 1 });
