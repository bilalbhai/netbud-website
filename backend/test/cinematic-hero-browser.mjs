import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(process.env.NETBUD_HERO_BUILD);
const output = path.resolve(process.env.NETBUD_HERO_EVIDENCE);
const hosted = process.env.NETBUD_HERO_HOSTED === 'true';
const mime = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.jpg':'image/jpeg','.ico':'image/x-icon','.gif':'image/gif'};
const server = createServer(async (request, reply) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    const target = path.resolve(root, '.' + url.pathname + (url.pathname.endsWith('/') ? 'index.html' : ''));
    if (!target.startsWith(root + path.sep) || !mime[path.extname(target)]) return reply.writeHead(404).end();
    reply.setHeader('Content-Type', mime[path.extname(target)]);
    reply.setHeader('Cache-Control','public, max-age=3600');
    reply.end(await readFile(target));
  } catch { reply.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = hosted ? 'https://www.netbud.com.au' : 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--incognito'] });
const selector = '[data-cinematic-hero]';
await mkdir(output, { recursive: true });

async function prepare(width,height, options = {}) {
  const context = await browser.newContext({ viewport: {width,height}, ...options });
  await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
  await context.addInitScript(() => {
    window.heroMetrics = { lcp: 0, cls: 0, shifts: [] };
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) window.heroMetrics.lcp = entry.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) if (!entry.hadRecentInput) {
        window.heroMetrics.cls += entry.value;
        window.heroMetrics.shifts.push({value:entry.value,sources:entry.sources.map(source=>{
          const node=source.node;
          return node?.id||String(node?.className||node?.nodeName||'').slice(0,90);
        })});
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
  return context;
}
async function move(page,progress) {
  return page.evaluate(progress => {
    const hero = document.querySelector('[data-cinematic-hero]');
    const stage = hero.querySelector('.cinematic-stage');
    const top = parseFloat(getComputedStyle(stage).top);
    const heroTop = hero.getBoundingClientRect().top + scrollY;
    const start = Math.max(0,heroTop-top);
    const end = heroTop+hero.offsetHeight-stage.offsetHeight-top;
    const frame = 1 + progress * 299;
    const offset = frame <= 125 ? (frame - 1) * 120 / 124 :
      120 + (frame - 125) * (end - start - 120) / 175;
    scrollTo({top: Math.max(0, Math.round(start + offset)), behavior:'instant'});
    return [stage.offsetHeight, hero.offsetHeight];
  },progress);
}
async function scroll(page,progress) {
  const began=performance.now();
  const result = await move(page,progress);
  const expected = 1 + Math.round(progress * 299);
  await page.waitForFunction(expected => {
    const {renderedFrame,requestedFrame} = document.querySelector('[data-cinematic-hero]').dataset;
    return renderedFrame === requestedFrame && Math.abs(Number(renderedFrame) - expected) <= 1;
  },expected);
  return {stage:result[0],hero:result[1],settleMs:Math.round(performance.now()-began)};
}

const frames = '/images/hero-animation/v3/';
const desktopPoster = frames + 'desktop/frame_0001.webp';
const mobilePoster = frames + 'mobile/frame_0300.webp';

async function openHero(context) {
  const page = await context.newPage();
  const requests = [];
  page.on('request', request => {
    const pathname = new URL(request.url()).pathname;
    if (pathname.startsWith(frames)) requests.push(pathname);
  });
  const initialFrame = page.waitForResponse(response =>
    new URL(response.url()).pathname.startsWith(frames) && response.ok());
  await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
  await (await initialFrame).finished();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => !document.querySelector('.brand-arrival') && !document.documentElement.classList.contains('brand-boot'));
  const reject = page.getByRole('button', { name: 'Reject cookies', exact: true });
  if (await reject.isVisible()) await reject.click();
  return { page, requests };
}

async function layout(page) {
  return page.locator(selector).evaluate(hero => {
    const stage = hero.querySelector('.cinematic-stage');
    const art = hero.querySelector('.cinematic-art');
    const bounds = el => el.getBoundingClientRect().toJSON();
    return {
      art: bounds(art),
      copy: bounds(hero.querySelector('.cinematic-copy')),
      headline: bounds(hero.querySelector('h1')),
      actions: [...hero.querySelectorAll('.cinematic-actions a')].map(bounds),
      header: bounds(document.querySelector('#site-header')),
      poster: getComputedStyle(art).backgroundImage,
      position: getComputedStyle(stage).position,
      outer: hero.offsetHeight,
      stage: stage.offsetHeight,
      height: innerHeight,
      width: innerWidth,
    };
  });
}

function assertDesktop(geometry) {
  const { art, copy, headline, actions, header, width, height } = geometry;
  assert.ok(art.x > copy.x && art.right > copy.right && art.width > width * .5, JSON.stringify(geometry));
  assert.ok(art.width / art.height > 1.76 && art.width / art.height < 1.79, JSON.stringify(art));
  for (const box of [art, headline, ...actions]) {
    assert.ok(box.top >= header.bottom - 1 && box.bottom <= height + 1 &&
      box.left >= 0 && box.right <= width + 1, JSON.stringify({ box, header, width, height }));
  }
}

async function assertLinks(page) {
  const hero = page.locator(selector);
  assert.equal(await hero.getByRole('link', { name: /Get My Homepage Preview/ }).getAttribute('href'), '/homepage-preview/');
  assert.equal(await hero.getByRole('link', { name: /Explore Our Services/ }).getAttribute('href'), '/services/');
}

async function capture(page, name) {
  await page.screenshot({ path: path.join(output, name + '.png'), animations: 'disabled' });
}

try {
  for (const [width, height, hasTouch = false] of [
    [1280, 720], [1366, 768], [1440, 900], [1536, 864], [1920, 1080], [2560, 1440], [1366, 768, true],
  ]) {
    const context = await prepare(width, height, { hasTouch });
    const { page, requests } = await openHero(context);
    const hero = page.locator(selector);
    const name = width + 'x' + height + (hasTouch ? '-touch-desktop' : '');
    const opening = await layout(page);
    assertDesktop(opening);
    assert.equal(opening.position, 'sticky');
    assert.ok(opening.poster.includes(desktopPoster));
    assert.ok(requests.includes(desktopPoster));
    assert.ok(!requests.includes(mobilePoster));
    await assertLinks(page);
    const ranges = await hero.evaluate(node => {
      const stage = node.querySelector('.cinematic-stage');
      const top = node.getBoundingClientRect().top + scrollY;
      const offset = parseFloat(getComputedStyle(stage).top);
      const range = () => top + node.getBoundingClientRect().height - stage.offsetHeight - offset - Math.max(0, top - offset);
      const current = range();
      const adjusted = node.style.getPropertyValue('--hero-compressed-height');
      node.style.removeProperty('--hero-compressed-height');
      const previous = top + node.offsetHeight - stage.offsetHeight - offset - Math.max(0, top - offset);
      node.style.setProperty('--hero-compressed-height', adjusted);
      return { previous, current };
    });
    const previousRemaining = ranges.previous * 175 / 299;
    assert.ok(Math.abs(ranges.current - 120 - previousRemaining) < .02, JSON.stringify(ranges));
    await scroll(page, 0);
    assert.equal(await hero.getAttribute('data-rendered-frame'), '1');
    assert.equal(await hero.locator('canvas').isVisible(), false);
    assert.ok(requests.length <= 7 && requests.every(url =>
      /frame_(0001|0028|0048|0068|0088|0108|0125)\.webp$/.test(url)), JSON.stringify(requests));
    await capture(page, name + '-opening');
    if (width === 1440) {
      await scroll(page, 21 / 299);
      assert.equal(await hero.getAttribute('data-rendered-frame'), '22');
      assert.equal(await hero.locator('canvas').isVisible(), false);
      await scroll(page, 0);
      await page.mouse.move(900, 500);
      await page.mouse.wheel(0, 120);
      await page.waitForFunction(() => document.querySelector('[data-cinematic-hero]').dataset.renderedFrame === '125');
      await page.waitForTimeout(150);
      assert.equal(await hero.getAttribute('data-rendered-frame'), '125');
      await scroll(page, 125 / 299);
      await page.waitForFunction(() => document.querySelector('[data-cinematic-hero]').dataset.renderedFrame === '126');
      await scroll(page, 124 / 299);
      await page.waitForFunction(() => document.querySelector('[data-cinematic-hero]').dataset.renderedFrame === '125');
      await page.mouse.wheel(0, -120);
      await page.waitForFunction(() => document.querySelector('[data-cinematic-hero]').dataset.renderedFrame === '1');
    }
    await scroll(page, .25);
    if (width === 1440) await capture(page, name + '-quarter');
    await scroll(page, .5);
    assert.equal(await hero.locator('canvas').isVisible(), true);
    await capture(page, name + '-middle');
    const settled = await hero.getAttribute('data-rendered-frame');
    await page.waitForTimeout(150);
    assert.equal(await hero.getAttribute('data-rendered-frame'), settled);
    await scroll(page, .75);
    if (width === 1440) await capture(page, name + '-three-quarters');
    await scroll(page, 1);
    assert.equal(await hero.getAttribute('data-rendered-frame'), '300');
    await capture(page, name + '-final');
    if (width === 1440) {
      await page.evaluate(() => scrollBy({ top: 140, behavior: 'instant' }));
      await page.waitForFunction(() =>
        document.querySelector('.cinematic-stage').getBoundingClientRect().top < 0 &&
        document.querySelector('.service-ribbon').getBoundingClientRect().top < innerHeight);
    }
    await scroll(page, .25);
    assert.ok(Number(await hero.getAttribute('data-rendered-frame')) < Number(settled));
    await scroll(page, 0);

    if (width === 1440) {
      const skip = page.getByRole('link', { name: 'Skip animation', exact: true });
      const skipBounds = await skip.boundingBox();
      assert.ok(skipBounds && skipBounds.y >= 0 && skipBounds.y + skipBounds.height <= height);
      await skip.focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => location.hash === '#services' && document.activeElement?.id === 'services');
      await page.setViewportSize({ width: 820, height: 900 });
      await page.waitForFunction(() => !document.querySelector('[data-cinematic-hero] canvas'));
      await page.waitForFunction(() => performance.getEntriesByType('resource').some(entry =>
        new URL(entry.name).pathname === '/images/hero-animation/v3/mobile/frame_0300.webp'));
      const switched = requests.length;
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await page.waitForTimeout(200);
      assert.equal(requests.length, switched);
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => document.querySelector('[data-cinematic-hero]')?.dataset.requestedFrame);
      await scroll(page, .25);
    }
    console.log(JSON.stringify({ name, ...ranges, previousOpening: ranges.previous * 124 / 299,
      opening: 120, previousRemaining, remaining: ranges.current - 120, forward: true, reverse: true }));
    await context.close();
  }
  const iPad = { hasTouch: true, userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1' };
  for (const [width, height, options] of [
    [360, 800, { hasTouch: true }], [390, 844, { hasTouch: true }], [430, 932, { hasTouch: true }],
    [1366, 1024, iPad], [390, 844, { hasTouch: true, javaScriptEnabled: false }],
  ]) {
    const context = await prepare(width, height, options);
    const { page, requests } = await openHero(context);
    const hero = page.locator(selector);
    const geometry = await layout(page);
    assert.ok(geometry.poster.includes(mobilePoster));
    assert.ok(geometry.art.top >= geometry.copy.bottom - 1);
    assert.ok(Math.abs(geometry.art.left - (width - geometry.art.right)) <= 1, JSON.stringify(geometry.art));
    assert.equal(geometry.position, 'relative');
    assert.ok(Math.abs(geometry.stage - geometry.outer) <= 1);
    assert.equal(await hero.locator('canvas').count(), 0);
    await assertLinks(page);
    await page.evaluate(() => scrollTo({ top: 450, behavior: 'instant' }));
    await page.waitForTimeout(150);
    assert.deepEqual(requests, [mobilePoster]);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    const name = width + 'x' + height + (options.javaScriptEnabled === false ? '-no-js' : '');
    await capture(page, name + '-static');
    console.log(JSON.stringify({ name, staticRequests: requests.length }));
    await context.close();
  }
  for (const [name, options, poster] of [
    ['reduced-motion', { reducedMotion: 'reduce' }, frames + 'desktop/frame_0300.webp'],
    ['no-js', { javaScriptEnabled: false }, desktopPoster],
  ]) {
    const context = await prepare(1440, 900, options);
    const { page, requests } = await openHero(context);
    const geometry = await layout(page);
    assertDesktop(geometry);
    assert.equal(geometry.position, 'relative');
    assert.deepEqual(requests, [poster]);
    assert.equal(await page.locator(selector + ' canvas').count(), 0);
    await capture(page, '1440x900-' + name);
    await context.close();
  }
  const delayedContext = await prepare(1440, 900);
  let release;
  const heldFrames = new Promise(resolve => { release = resolve; });
  await delayedContext.route(/\/desktop\/frame_(0148|0150)\.webp(?:\?|$)/, async route => {
    await heldFrames;
    await route.continue();
  });
  try {
    const { page } = await openHero(delayedContext);
    const aheadLoaded = page.waitForResponse(response =>
      new URL(response.url()).pathname.endsWith('/desktop/frame_0174.webp') && response.ok());
    await move(page, 149 / 299);
    await aheadLoaded;
    await page.waitForFunction(() =>
      document.querySelector('[data-cinematic-hero]').dataset.requestedFrame === '150');
    await page.waitForTimeout(150);
    const hero = page.locator(selector);
    assert.ok(Number(await hero.getAttribute('data-rendered-frame')) <= 150, 'A prefetched frame flashed ahead of the scroll target');
    release();
    await page.waitForFunction(() =>
      document.querySelector('[data-cinematic-hero]').dataset.renderedFrame === '150');
    await scroll(page, .25);
    await delayedContext.route(/\/desktop\/frame_0200\.webp$/, route => route.abort());
    await move(page, 199 / 299);
    await page.waitForFunction(() =>
      document.querySelector('[data-cinematic-hero]').dataset.requestedFrame === '200');
    assert.equal(await hero.locator('canvas').isVisible(), true);
    await scroll(page, .75);
    console.log('A 24-frame lookahead completed without a future-frame flash and a failed frame kept the canvas visible');
  } finally {
    release();
    await delayedContext.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
