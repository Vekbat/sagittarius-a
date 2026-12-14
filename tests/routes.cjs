// Exercise real navigation and share links without writing to the system clipboard.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, webkit } = require('playwright');

const root = new URL(process.env.SGR_URL || pathToFileURL(resolve(__dirname, '../index.html')));
const portable = root.protocol === 'file:';

async function run(engine) {
  const mobile = engine === webkit;
  const browser = await engine.launch(mobile ? {} : {
    channel: 'chromium', args: process.platform === 'darwin' ? ['--use-angle=metal'] : []
  });
  try {
    const page = await browser.newPage({
      viewport: mobile ? {width: 390, height: 844} : {width: 1366, height: 768},
      hasTouch: mobile, isMobile: mobile, deviceScaleFactor: mobile ? 2 : 1
    });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) });
    page.on('pageerror', e => errors.push(e.message));
    page.on('requestfailed', r => errors.push(r.url() + ' ' + r.failure().errorText));
    page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) });
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: {writeText: async url => { window.copied = url }}
    }));
    const act = selector => mobile ? page.locator(selector).tap() : page.locator(selector).click();
    async function check(expected) {
      await page.waitForFunction(() => window.sgra?.state.running && document.querySelector('#c').width > 0);
      const state = await page.evaluate(async () => {
        await document.fonts.ready;
        const gl = document.querySelector('#c').getContext('webgl2');
        return {...window.sgra.state, glError: gl.getError(), lost: gl.isContextLost()};
      });
      for (const [key, value] of Object.entries({glError: 0, lost: false, ...expected})) {
        assert.equal(state[key], value, page.url() + ' ' + key + ' = ' + state[key]);
      }
      assert.deepEqual(errors, []);
    }
    async function load(path, expected) {
      const url = new URL(path, root);
      if (portable) assert.equal(url.pathname, root.pathname);
      await page.goto(url.href);
      await check(expected);
    }
    async function navigate(selector, expected) {
      const href = await page.locator(selector).evaluate(a => a.href);
      if (portable) assert.equal(new URL(href).pathname, root.pathname);
      await Promise.all([page.waitForURL(href), act(selector)]);
      await check(expected);
    }
    async function share(expected) {
      await act('#share');
      await page.waitForFunction(() => !!window.copied);
      const link = await page.evaluate(() => window.copied);
      assert.equal(new URL(link).origin, root.origin);
      await load(link, expected);
    }
    const intro = {mode: 'intro'};
    const atlas = {sel: 36, relK: 100};
    const radio = {chapter: 2, observation: 'eht'};
    try {
      await load('', intro);
      await navigate('a.atlas', {dived: false});
      await navigate('.route a', intro);
      await load('?chapter=3&mode=eht', radio);
      await share(radio);
      await load('?chapter=3&spin=0.94', {chapter: 2, spin: .94});
      await load('?chapter=2&star=S2', {chapter: 1, sel: 1});
      if (mobile) await page.setViewportSize({width: 844, height: 390});
      await load('?view=atlas&star=S175&rel=100', atlas);
      assert.equal(await page.textContent('#sn'), 'S175');
      await share(atlas);
      if (!portable) {
        await load('/atlas?star=S175&rel=100', atlas);
        await share(atlas);
        await load('/atlas/', {dived: false});
        await navigate('.route a', intro);
        await load('/falling/index.html', intro);
        await navigate('a.atlas', {dived: false});
        await load('/orbits/index.html?star=S175&rel=100', atlas);
        await navigate('.route a', intro);
      } else {
        await navigate('.route a', intro);
      }
      assert.deepEqual(errors, []);
      console.log(engine.name(), root.href, 'navigation, shared views, S2, S175, EHT, Kerr passed. No page, console, request, HTTP or WebGL errors.');
    } catch (err) {
      console.error(engine.name(), page.url(), errors);
      throw err;
    }
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const engine of [chromium, webkit]) await run(engine);
})().catch(err => { console.error(err); process.exitCode = 1 });
