// Run with Playwright available via NODE_PATH or a local install.
// No network, real audio playback, game clock overrides or synthetic engine calls.
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');

const url = process.env.SGR_URL || pathToFileURL(resolve(__dirname, '..', 'index.html')).href;
const mobile = process.argv.includes('--webkit');
const reduced = process.argv.includes('--reduce');
const portrait = { width: 375, height: 812 };
const landscape = { width: 812, height: 375 };

async function run() {
  const browser = mobile ? await webkit.launch() : await chromium.launch({
    channel: 'chromium',
    args: process.platform === 'darwin' ? ['--use-angle=metal'] : []
  });
  try {
    const page = await browser.newPage({
      viewport: mobile ? portrait : { width: 1366, height: 768 },
      hasTouch: mobile, isMobile: mobile, deviceScaleFactor: mobile ? 2 : 1,
      reducedMotion: reduced ? 'reduce' : 'no-preference'
    });
    page.setDefaultTimeout(10000);
    const errors = [];
    // Exercise the complete page action without replacing the host clipboard.
    await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,
      value:{writeText:async value=>{window.copied=value}}}));
    page.on('pageerror', e => errors.push(e.message));
    page.on('requestfailed', req => errors.push(req.url().slice(0, 120)));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 240)) });
    const act = sel => mobile ? page.locator(sel).tap() : page.locator(sel).click();
    const chapter = n => act('[data-chapter="' + (n-1) + '"]');
    const action = key => act('[data-a="' + key + '"]');
    const state = () => page.evaluate(() => window.sgra.state);
    const until = (predicate, timeout = 10000) => page.waitForFunction(predicate, null, { timeout });
    const rotate = async size => { await page.setViewportSize(size); await page.waitForTimeout(140) };
    const share = async expected => {
      assert.equal(await page.getAttribute('#share','aria-label'),'Copy link to this view');
      await page.evaluate(()=>{window.copied=''});
      await act('#share');
      await until(()=>window.copied&&document.getElementById('toast').innerText==='Link copied');
      assert.equal(await page.getAttribute('#toast','aria-live'),'polite');
      const link=new URL(await page.evaluate(()=>window.copied));
      for(const [key,val] of Object.entries(expected))assert.equal(link.searchParams.get(key),String(val),key);
      return link.href
    };
    const checkCopyFallbacks=async href=>{
      // Both fallback paths run entirely in the test page. Check that a
      // denial never reports success, and the manual URL is ready to copy.
      await page.evaluate(()=>{
        navigator.clipboard.writeText=async()=>{throw new DOMException('Denied','NotAllowedError')};
        document.execCommand=cmd=>{
          const field=document.querySelector('textarea');
          window.fallbackURL=field.value.slice(field.selectionStart,field.selectionEnd);
          return cmd==='copy'
        }
      });
      await act('#share');await page.waitForSelector('#toast');
      assert.equal(await page.evaluate(()=>window.fallbackURL),href);
      assert.equal(await page.locator('textarea').count(),0);
      await page.evaluate(()=>{document.execCommand=()=>false});
      await act('#share');await page.waitForSelector('#copyManual[open]');
      assert.equal(await page.isVisible('#toast'),false);
      assert.equal(await page.locator('#viewLink').evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd)),href);
      await page.keyboard.press('Escape');await until(()=>!document.querySelector('#copyManual').open);
      assert.equal(await page.evaluate(()=>document.activeElement.id),'share')
    };
    const healthy = async () => {
      assert.equal(await page.locator('#err').isVisible(), false);
      assert.equal(await page.evaluate(() => document.querySelector('canvas').getContext('webgl2').getError()), 0);
      assert.deepEqual(errors, []);
    };

    await page.goto(url);
    await until(() => window.sgra && document.querySelector('#c').width > 300);
    await page.evaluate(() => document.fonts.ready);
    await healthy();
    assert.equal((await state()).mode, 'intro');
    assert(!await page.isVisible('#share'));
    assert.equal(await page.locator('.stop').count(), 5);
    assert.equal(await page.getByRole('button', { name: /^Event Horizon/i }).count(), 1);
    const slash = await page.locator('#snd .wave').evaluate(el => getComputedStyle(el, '::after').content);
    assert.notEqual(slash, 'none', 'Muted sound needs a visible slash even without animation');
    await act('#phys');
    assert(await page.locator('#about').isVisible());
    await act('#aboutx');
    await act('#start');
    assert.equal((await state()).automatic, !reduced);
    await act('#play');
    const frozen = await state();
    if (mobile) await rotate(landscape);
    await page.waitForTimeout(350);
    const after = await state();
    for (const k of ['D', 'tYr', 'elapsed']) assert.equal(after[k], frozen[k], k + ' changed while paused');
    const dataLabel = await page.textContent('#readLabel');
    assert.equal(await page.getByRole('button', { name: dataLabel, exact: true }).count(), 1);
    await act('#read');
    assert.equal(await page.locator('#which option').count(), 39);
    await act('#weigh summary');
    assert.match(await page.textContent('#axes'),/1,031 AU · P = 16.05 yr/);
    assert.match(await page.textContent('#kepler'),/4.26 × 10⁶ M☉/);
    assert.match(await page.textContent('#massTakeaway'),/119 AU/);
    await act('#weigh summary');
    await page.selectOption('#which', '35');
    assert.equal(await page.textContent('#ph'), 'S145');
    if (mobile) await rotate(portrait);
    await act('#aboutx');
    await act('#play');
    await act('#settings');
    await act('#fast');
    assert.equal(await page.textContent('#speedvalue'), '2×');
    await act('#slow');
    await act('#trl');
    assert.equal(await page.getAttribute('#trl','aria-pressed'), 'false');
    await act('#trl');
    await act('#rel');
    assert.equal((await state()).relK, 100);
    await act('#settings');
    await act('#rel');
    await chapter(2);
    await until(() => !sgra.state.flight && sgra.state.sel === 1);
    await page.waitForSelector('#spectrum');
    await act('#play');
    const beforeLine=await page.textContent('#wavelength');
    await action('rel');
    await until(()=>sgra.state.relK===100);
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    assert.equal(await page.textContent('#wavelength'),beforeLine,'Magnifying precession must not alter measured light');
    await action('pass');
    await until(() => !document.getElementById('approach').hidden);
    await until(()=>Math.abs(sgra.state.tYr-2018.3802)<.005);
    assert.equal(await page.textContent('#einsteinShift'),'+206 km/s');
    assert.notEqual(await page.textContent('#wavelength'),beforeLine);
    assert.equal((await state()).relK,100,'Replaying the pass keeps the reference orbit');
    const spectrumLink=await share({chapter:2,star:'S2',rel:100});
    await chapter(3);
    await act('#play');
    await action('explain');
    const earlyPins = await page.evaluate(() => sgra.state.flight && !document.getElementById('anatomy').hidden);
    assert.equal(earlyPins, false, 'Hide anatomy labels during the flight');
    await until(() => !sgra.state.flight && !document.getElementById('anatomy').hidden);
    await page.waitForSelector('.pin[data-part="1"]');
    assert.equal(await page.locator('#rays .geodesic').count(),2);
    assert.equal(await page.locator('#rays .pulse').count(),reduced?0:2);
    const curves=await page.locator('#rays .geodesic').evaluateAll(paths=>paths.map(path=>{
      const source=path.getPointAtLength(0);
      return {x:source.x,y:source.y,mid:path.getPointAtLength(path.getTotalLength()/2).y}
    }));
    assert(Math.hypot(curves[0].x-curves[1].x,curves[0].y-curves[1].y)<.1);
    assert(curves[0].mid<curves[0].y&&curves[1].mid>curves[0].y,'The disk rays should pass above and below');
    for (const name of ['1 Lensed disk', '2 Photon ring', '3 Shadow']) {
      assert.equal(await page.getByRole('button', { name, exact: true }).count(), 1);
    }
    await act('.pin[data-part="1"]');
    await until(() => document.querySelector('#headline').textContent === 'The photon ring');
    assert.equal(await page.locator('#rays .geodesic').count(),1);
    assert(Math.abs(+(await page.getAttribute('#rays [data-impact]','data-impact'))-2.60)<.003);
    const ringLink=await share({chapter:3,anatomy:1});
    await act('#clear');assert(!await page.isVisible('#rays'));
    await act('#restore');await page.waitForSelector('#rays');
    await act('.pin[data-part="2"]');
    await until(() => document.querySelector('#headline').textContent === 'The shadow');
    assert(+(await page.getAttribute('#rays [data-impact]','data-impact'))<Math.sqrt(27)/2);
    await action('closeParts');
    await until(()=>document.getElementById('rays').hidden);
    await act('#views [data-mode=eht]');
    await until(()=>sgra.state.observation==='eht'&&!sgra.state.flight&&sgra.state.beamSigma>0);
    assert.match(await page.textContent('#headline'),/230 GHz/);
    assert.match(await page.textContent('#cap'),/51.8.*μas/);
    const radioLink=await share({chapter:3,mode:'eht'});
    await act('#settings');await act('#eye');
    await until(()=>sgra.state.observation==='eye');
    assert.equal(await page.getAttribute('#views [data-mode=eye]','aria-pressed'),'true');
    await act('#views [data-mode=sim]');await act('#settings');
    await act('[data-spin=".9"]');
    assert.equal(await page.textContent('#isco'),'ISCO 1.16 Rₛ');
    await page.locator('#spin').press('End');
    assert.equal(await page.textContent('#isco'),'ISCO 1.01 Rₛ');
    await act('#aboutx');
    const spinLink=await share({chapter:3,mode:'sim',spin:.94});
    await act('#clear');
    await act('#restore');
    await chapter(4);
    await until(() => document.querySelector('#earthTime').textContent !== '0:00.0');
    assert.equal((await state()).spin,0);
    assert.equal((await state()).observation,'sim');
    assert.match(await page.textContent('#dilationSummary'),/68.7 s on Earth/);
    await page.locator('#radiusControl').press('End');
    await until(()=>Math.abs(sgra.state.D-1.05)<.000001);
    assert.match(await page.textContent('#dilationSummary'),/275.0 s on Earth/);
    const radiusLink=await share({chapter:4,r:1.05});
    await chapter(4);
    await until(()=>!sgra.state.flight);
    await action('closer');
    await until(() => !sgra.state.flight && Math.abs(sgra.state.D - 1.5) < 1e-6);
    await action('next');
    await until(() => sgra.state.mode === 'fall');
    await action('engines');
    await until(() => sgra.state.mode === 'orbit');
    await act('#home');
    await until(() => sgra.state.D > 14 && sgra.state.D < 17);
    await chapter(5);
    await until(() => sgra.state.mode === 'fall');
    await act('#read');
    assert.match(await page.textContent('#pdl'),/Distant observer.*freeze.*0.0001 g.*21 million g/);
    await act('#aboutx');
    await act('#play');
    const stopped = (await state()).r;
    if (mobile) await rotate(landscape);
    await page.waitForTimeout(200);
    assert.equal((await state()).r, stopped);
    await act('#play');
    await action('look');
    for (let i=0; i<3; i++) await action('ffast');
    await until(() => sgra.state.r < 1, 45000);
    assert.equal((await state()).renderedTrails,0);
    assert.match(await page.textContent('#horizon'),/1.00 Rₛ.*no physical surface/);
    assert.equal(await page.locator('[data-a="engines"]').count(), 0);
    await until(() => sgra.state.mode === 'end', 30000);
    assert.match(await page.textContent('#endp'), /measured \d+\.\d seconds/);
    await act('#again');
    await until(() => sgra.state.mode === 'intro' && sgra.state.D > 14);
    await healthy();
    console.log('Journey passed, including horizon crossing and restart');

    await act('a.atlas');
    // WebKit can finish a tap while the source document is still active.
    await until(() => !!document.getElementById('inspect') && window.sgra?.state.running);
    const earthLabel = (await page.innerText('#earth')).trim();
    assert.match(earthLabel, /^Earth( view)?$/);
    assert.equal(await page.getByRole('button', { name: earthLabel, exact: true }).count(), 1);
    await act('#inspect');
    assert.equal(await page.locator('#catalogue button').count(), 39);
    for(const [filter,count,first] of [['fast',39,/S55.*12.8 yr/],['eccentric',39,/S175.*0.987/],
      ['closest',39,/S175.*45 AU/],['hot',30,/S1/],['giant',7,/S17/],['all',39,/^S1$/]]){
      await act('[data-filter="'+filter+'"]');
      assert.equal(await page.locator('#catalogue button').count(),count);
      assert.match(await page.locator('#catalogue button').first().textContent(),first)
    }
    await act('[data-star="35"]');
    assert.equal(await page.textContent('#sn'), 'S145');
    if (mobile) await rotate(portrait);
    await act('[data-star="1"]');
    await act('#pericentre');
    await until(() => document.getElementById('cap').textContent.includes('closest approach'));
    await act('#ein');
    assert.equal(await page.getAttribute('#ein', 'aria-pressed'), 'true');
    await act('#dive');
    await until(() => /Back/.test(document.querySelector('#diveLabel').textContent));
    await act('#dive');
    await until(() => /Dive/.test(document.querySelector('#diveLabel').textContent));
    await healthy();
    await act('nav.route a');
    await until(() => window.sgra?.state.mode === 'intro');
    await healthy();
    console.log('Atlas and return passed', mobile?'WebKit touch':'Chromium', reduced?'reduced motion':'normal motion');
    const load=async href=>{
      await page.goto(href);
      await until(()=>window.sgra?.state.running);
      await healthy();return state()
    };
    const link=params=>{const u=new URL(url);u.search=params;return u.href};
    assert.equal((await load(link('chapter=0&anatomy=5&mode=bogus&spin=NaN&r=0&star=S999'))).mode,'intro');
    assert.equal((await load(link('chapter=1&star=S175'))).sel,36);
    assert.equal((await load(spectrumLink)).relK,100);
    assert.equal((await load(ringLink)).part,1);await page.waitForSelector('#rays');
    await act('#read');assert.match(await page.textContent('#pdl'),/2\.601 Rₛ.*2\.598 Rₛ/);await act('#aboutx');
    assert((await load(radioLink)).beamSigma>0);
    await act('#read');assert.match(await page.textContent('#pdl'),/51\.8 ± 2\.3 μas.*20 μas/);await act('#aboutx');
    assert.equal((await load(spinLink)).spin,.94);
    await act('#read');assert.match(await page.textContent('#pdl'),/1\.012 Rₛ.*1\.321 Rₛ.*−3\.450 Rₛ/);await act('#aboutx');
    await checkCopyFallbacks(spinLink);
    assert.equal((await load(link('mode=eye'))).eyeK,1);
    assert(Math.abs((await load(radiusLink)).D-1.05)<1e-6);
    assert.equal((await load(link('chapter=5&spin=.94'))).spin,0);
    const deep=await load(link('view=atlas&star=S175&rel=100&dive=1&unrelated=test'));
    assert.equal(deep.sel,36);assert.equal(deep.relK,100);assert(deep.dived);
    assert.equal(await page.textContent('#sn'),'S175');
    const atlasLink=await share({view:'atlas',star:'S175',rel:100,dive:1});
    assert(!new URL(atlasLink).searchParams.has('unrelated'));
    assert((await load(atlasLink)).dived);
    await checkCopyFallbacks(atlasLink);
    await healthy();
    console.log('Mass, spectrum, ray paths, observations, spin, clocks, catalogue, shared views and clipboard fallbacks passed');
  } finally {
    await browser.close();
  }
}
run().catch(e => { console.error(e); process.exitCode=1 });
