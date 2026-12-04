import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(process.env.NETBUD_VISUAL_BUILD || '.');
const output = path.resolve(process.env.NETBUD_INTRO_EVIDENCE || '.cache/netbud-intro-recording');
const hosted = process.env.NETBUD_INTRO_HOSTED === 'true';
const types = { '.html':'text/html', '.svg':'image/svg+xml', '.webp':'image/webp',
  '.js':'text/javascript', '.css':'text/css', '.woff2':'font/woff2', '.png':'image/png', '.jpg':'image/jpeg' };
const server = createServer(async (request, reply) => {
  try {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const file = path.resolve(root, '.' + pathname + (pathname.endsWith('/') ? 'index.html' : ''));
    if (!file.startsWith(root + path.sep)) throw Error('Invalid path');
    const content = await readFile(file);
    const headers = { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' };
    if (pathname.startsWith('/account/')) headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self'";
    reply.writeHead(200, headers).end(content);
  } catch {
    reply.writeHead(404).end();
  }
});
if (!hosted) await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = hosted ? 'https://www.netbud.com.au' : 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ channel: 'chrome', args: ['--incognito'] });
await mkdir(output, { recursive: true });

async function context(options = {}) {
  const ctx = await browser.newContext(options);
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.origin === origin && route.request().method() === 'GET' && !url.pathname.startsWith('/api/')
      ? route.continue() : route.abort();
  });
  return ctx;
}

async function record(page, name) {
  if (process.env.NETBUD_INTRO_RECORD !== 'true' ||
      !['desktop','mobile-shop-throttled'].includes(name)) return async () => {};
  const dir = path.join(output, name);
  await mkdir(dir, { recursive: true });
  const session = await page.context().newCDPSession(page);
  const timestamps = [], files = [];
  session.on('Page.screencastFrame', event => {
    void session.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => {});
    if (!event.metadata.timestamp) return;
    timestamps.push(event.metadata.timestamp);
    files.push(writeFile(path.join(dir, String(files.length).padStart(4, '0') + '.jpg'), Buffer.from(event.data, 'base64')));
  });
  await session.send('Page.startScreencast', { format:'jpeg', quality:84, maxWidth:960, maxHeight:850, everyNthFrame:1 });
  return async () => {
    await session.send('Page.stopScreencast');
    await Promise.all(files);
    assert.ok(files.length > 10);
    await writeFile(path.join(dir, 'times.json'), JSON.stringify(timestamps));
  };
}

async function play(page, route, name) {
  await page.addInitScript(() => {
    window.introTrace = { phases:[], uncovered:0, landed:null };
    function sample() {
      const main = document.querySelector('main');
      const overlay = document.getElementById('brand-boot-screen');
      const intro = window.NetBudIntro;
      if (main && intro?.active !== false) {
        const cover = overlay && getComputedStyle(overlay).display !== 'none';
        const backdrop = overlay?.querySelector('.brand-arrival__backdrop');
        const flight = overlay?.querySelector('.brand-arrival__flight');
        const symbol = flight?.firstElementChild;
        const root = document.documentElement;
        const reveal = root.classList.contains('brand-intro-revealing');
        if (getComputedStyle(main).visibility === 'visible' && !reveal) window.introTrace.uncovered++;
        const phase = !cover ? 'uncovered' : reveal ? 'reveal' :
          flight.getAnimations().length ? 'flight' : symbol.getAnimations().length ? 'spin' : 'covered';
        const phases = window.introTrace.phases;
        if (phases.at(-1)?.name !== phase) phases.push({
          name:phase, time:performance.now(), opacity:backdrop ? +getComputedStyle(backdrop).opacity : 0,
        });
        if (reveal && !window.introTrace.landed) {
          const target = document.querySelector('#site-header .brand img, .account-header .brand img, .checkout-header img, header .brand img');
          const a = target.getBoundingClientRect(), b = flight.getBoundingClientRect();
          const c = overlay.querySelector('.brand-arrival__welcome img').getBoundingClientRect();
          const scale = Math.min(a.width/238, a.height/58);
          const expectedX = a.left+(a.width-238*scale)/2, expectedY = a.top+(a.height-58*scale)/2;
          window.introTrace.landed = {
            error:Math.max(Math.abs(b.left-expectedX),Math.abs(b.top-expectedY-8*scale),
              Math.abs(c.left-expectedX-64*scale),Math.abs(c.top-expectedY)),
            targetHidden:getComputedStyle(target).visibility === 'hidden',
          };
        }
      }
      if (!intro || intro.active) requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
  const stop = await record(page, name);
  await page.goto(origin + route, { waitUntil:'domcontentloaded' });
  await page.waitForFunction(() => window.NetBudIntro?.active === false);
  const trace = await page.evaluate(() => window.introTrace);
  if (process.env.NETBUD_INTRO_RECORD === 'true') await page.waitForTimeout(250);
  await stop();
  assert.equal(trace.uncovered, 0, JSON.stringify(trace));
  assert.deepEqual(trace.phases.map(p => p.name).filter(n => n !== 'covered'), ['spin','flight','reveal']);
  assert.ok(trace.phases.filter(p => p.name === 'spin' || p.name === 'flight').every(p => p.opacity === 1));
  assert.ok(trace.landed.error < 1 && trace.landed.targetHidden, JSON.stringify(trace.landed));
  assert.equal(await page.locator('#brand-boot-screen').count(), 0);
  console.log(JSON.stringify({ name, ...trace }));
}

async function assertReplaySkipped(page, move) {
  await move();
  assert.equal(await page.evaluate(() => sessionStorage.getItem('netbud:intro-seen')), '1');
  assert.equal(await page.locator('html.brand-boot, .brand-arrival').count(), 0);
}

try {
  const desktop = await context({ viewport:{ width:1440,height:900 } });
  const page = await desktop.newPage();
  await play(page, '/', 'desktop');
  await page.waitForFunction(() => document.querySelector('.cinematic-hero').dataset.renderedFrame === '1');
  await page.evaluate(() => scrollTo({ top:240, behavior:'instant' }));
  await page.waitForFunction(() => document.querySelector('.cinematic-hero').dataset.renderedFrame === '125');
  await assertReplaySkipped(page, () => page.reload({ waitUntil:'domcontentloaded' }));
  await assertReplaySkipped(page, async () => {
    await page.locator('#site-header').getByRole('link', { name:'Shop', exact:true }).click();
    await page.waitForURL(origin + '/shop/', { waitUntil:'domcontentloaded' });
  });
  await assertReplaySkipped(page, () => page.goto(origin + '/shop/custom-nfc-business-card/', { waitUntil:'domcontentloaded' }));
  await assertReplaySkipped(page, () => page.goBack({ waitUntil:'domcontentloaded' }));
  await assertReplaySkipped(page, () => page.goForward({ waitUntil:'domcontentloaded' }));
  const newTab = await desktop.newPage();
  await newTab.goto(origin + '/contact/', { waitUntil:'domcontentloaded' });
  await newTab.waitForFunction(() => window.NetBudIntro?.active);
  await desktop.close();

  const mobile = await context({ viewport:{ width:390,height:844 }, hasTouch:true, deviceScaleFactor:2 });
  const phone = await mobile.newPage();
  const cdp = await mobile.newCDPSession(phone);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline:false, latency:150,
    downloadThroughput:200000, uploadThroughput:93750, connectionType:'cellular3g' });
  await play(phone, '/shop/', 'mobile-shop-throttled');
  const frames = [];
  phone.on('request', request => {
    if (request.url().includes('/images/hero-animation/')) frames.push(new URL(request.url()).pathname);
  });
  await assertReplaySkipped(phone, () => phone.goto(origin + '/', { waitUntil:'domcontentloaded' }));
  await phone.waitForFunction(() => performance.getEntriesByType('resource').some(r => r.name.includes('/mobile/frame_0300.webp')));
  assert.deepEqual(frames, ['/images/hero-animation/v3/mobile/frame_0300.webp']);
  assert.equal(await phone.locator('.cinematic-art canvas').count(), 0);
  await mobile.close();

  for (const [name, options, throttled] of [
    ['desktop-throttled', { viewport:{ width:1440,height:900 } }, true],
    ['mobile-normal', { viewport:{ width:390,height:844 }, hasTouch:true }, false],
  ]) {
    const profile = await context(options);
    const landing = await profile.newPage();
    if (throttled) {
      const cdp = await profile.newCDPSession(landing);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline:false, latency:120,
        downloadThroughput:350000, uploadThroughput:93750, connectionType:'cellular3g' });
    }
    await play(landing, '/', name);
    await profile.close();
  }

  const reduced = await context({ reducedMotion:'reduce' });
  const quiet = await reduced.newPage();
  await quiet.goto(origin + '/', { waitUntil:'domcontentloaded' });
  assert.equal(await quiet.locator('html.brand-boot').count(), 0);
  await quiet.emulateMedia({ reducedMotion:'no-preference' });
  await assertReplaySkipped(quiet, () => quiet.reload({ waitUntil:'domcontentloaded' }));
  await reduced.close();

  const failed = await context();
  await failed.route('**/js/public-arrival.js*', route => route.abort());
  const fallback = await failed.newPage();
  await fallback.goto(origin + '/', { waitUntil:'domcontentloaded' });
  await fallback.waitForFunction(() => window.NetBudIntro?.active === false, null, { timeout:6500 });
  assert.equal(await fallback.locator('html.brand-boot, #brand-boot-screen').count(), 0);
  await assertReplaySkipped(fallback, () => fallback.reload({ waitUntil:'domcontentloaded' }));
  await failed.close();
  console.log('Intro inactivity on refresh, navigation and back/forward; mobile static hero, reduced motion, and timeout passed.');
} finally {
  await browser.close();
  if (!hosted) await new Promise(resolve => server.close(resolve));
}
