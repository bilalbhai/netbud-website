import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(process.env.NETBUD_HERO_BUILD);
const output = path.resolve(process.env.NETBUD_HERO_EVIDENCE);
const baseline = process.env.NETBUD_HERO_BASELINE === 'true';
const hosted = process.env.NETBUD_HERO_HOSTED === 'true';
const pacing = process.env.NETBUD_HERO_PACING === 'true';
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
const browser = await chromium.launch({ channel: 'msedge', headless: true });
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
async function scroll(page,progress) {
  const began=performance.now();
  const result = await page.evaluate(progress => {
    const hero = document.querySelector('[data-cinematic-hero]');
    const stage = hero.querySelector('.cinematic-stage');
    const top = parseFloat(getComputedStyle(stage).top);
    const heroTop = hero.getBoundingClientRect().top + scrollY;
    const start = Math.max(0,heroTop-top);
    const end = heroTop+hero.offsetHeight-stage.offsetHeight-top;
    scrollTo({top: Math.max(0, Math.round(start + (end - start) * progress)), behavior:'instant'});
    return [stage.offsetHeight, hero.offsetHeight];
  },progress);
  const expected = 1 + Math.round(progress * 299);
  await page.waitForFunction(expected => {
    const {renderedFrame,requestedFrame} = document.querySelector('[data-cinematic-hero]').dataset;
    return renderedFrame === requestedFrame && Math.abs(Number(renderedFrame) - expected) <= 1;
  },expected);
  return {stage:result[0],hero:result[1],settleMs:Math.round(performance.now()-began)};
}
try {
  const scenarios = hosted||pacing ? [[390,844],[1366,900],[960,900],[1440,900]] : baseline ? [[360,800],[390,844],[1440,900]] :
    [[360,800],[390,844],[430,932],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390]];
  for (const [width,height] of scenarios) {
    const touch = width<=844 || width===1366;
    const context = await prepare(width,height,touch?{hasTouch:true}:{});
    const page = await context.newPage();
    const images=[];
    page.on('request',request=>{
      const pathname=new URL(request.url()).pathname;
      if(pathname.startsWith('/images/hero-animation/'))images.push(pathname);
    });
    await page.goto(origin + '/', { waitUntil:'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(()=>!document.querySelector('.brand-arrival')&&!document.documentElement.classList.contains('brand-boot'));
    if(pacing&&!touch){
      const reject=page.getByRole('button',{name:'Reject cookies',exact:true});
      if(await reject.isVisible())await reject.click();
      const ranges=await page.locator(selector).evaluate(hero=>{
        const stage=hero.querySelector('.cinematic-stage');
        const top=hero.getBoundingClientRect().top+scrollY;
        const offset=parseFloat(getComputedStyle(stage).top);
        const range=()=>Math.round(top+hero.offsetHeight-stage.offsetHeight-offset-Math.max(0,top-offset));
        const current=range();
        hero.style.height='250svh';
        const previous=range();
        hero.style.removeProperty('height');
        return {previous,current};
      });
      assert.ok(Math.abs(ranges.current/ranges.previous-3)<0.015,JSON.stringify(ranges));
      await scroll(page,0.25);
      await scroll(page,0.5);
      await page.screenshot({path:path.join(output,width===1440?'desktop-scroll-hero.png':'narrow-desktop-scroll-hero.png'),animations:'disabled'});
      const settled=await page.locator(selector).getAttribute('data-rendered-frame');
      await page.waitForTimeout(150);
      assert.equal(await page.locator(selector).getAttribute('data-rendered-frame'),settled);
      await scroll(page,0.25);
      await scroll(page,1);
      assert.equal(await page.locator(selector).getAttribute('data-rendered-frame'),'300');
      await scroll(page,0);
      const skip=page.getByRole('link',{name:'Skip animation',exact:true});
      const skipBounds=await skip.boundingBox();
      assert.ok(skipBounds&&skipBounds.y>=0&&skipBounds.y+skipBounds.height<=height,JSON.stringify(skipBounds));
      await skip.focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(()=>location.hash==='#services'&&document.activeElement?.id==='services'&&
        document.getElementById('services').getBoundingClientRect().top<innerHeight*.9);
      await page.setViewportSize({width:820,height:900});
      await page.waitForFunction(()=>!document.querySelector('[data-cinematic-hero] canvas'));
      await page.locator(selector+' img').evaluate(img=>img.decode());
      const switched=images.length;
      await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
      await page.waitForTimeout(200);
      assert.equal(images.length,switched);
      assert.match(await page.locator(selector+' img').evaluate(img=>img.currentSrc),/mobile\/frame_0300\.webp$/);
      await page.setViewportSize({width,height});
      await page.waitForFunction(()=>document.querySelector('[data-cinematic-hero] canvas'));
      await scroll(page,0.25);
      await context.close();
      const quiet=await prepare(width,height,{reducedMotion:'reduce'});
      const reducedPage=await quiet.newPage();
      await reducedPage.goto(origin+'/');
      assert.equal(await reducedPage.getByRole('link',{name:'Skip animation',exact:true}).count(),0);
      assert.equal(await reducedPage.locator(selector+' canvas').isVisible(),false);
      await quiet.close();
      console.log(JSON.stringify({width,height,...ranges,ratio:ranges.current/ranges.previous}));
      continue;
    }
    const resources = await page.evaluate(() => {
      const records = performance.getEntriesByType('resource');
      return {...window.heroMetrics, docWidth:document.documentElement.scrollWidth,
        localBytes: records.reduce((total,record)=>total+record.transferSize, performance.getEntriesByType('navigation')[0].transferSize),
        imageRequests: records.filter(record=>record.initiatorType==='img'||/\.(?:svg|webp|png|jpg)(?:\?|$)/.test(record.name)).length,
        initialFrames: records.filter(record=>record.name.includes('/images/hero-animation/')).length};
    });
    if (baseline) {
      console.log(JSON.stringify({baseline,width,height,...resources}));
      await context.close();
      continue;
    }
    if(touch){
      const hero=page.locator(selector);
      assert.deepEqual(images,['/images/hero-animation/v1/mobile/frame_0300.webp']);
      assert.equal(await hero.locator('canvas').count(),0);
      assert.equal(await page.getByRole('link',{name:'Skip animation',exact:true}).count(),0);
      const layout=await hero.evaluate(node=>({outer:node.offsetHeight,stage:node.firstElementChild.offsetHeight,position:getComputedStyle(node.firstElementChild).position,art:getComputedStyle(node.querySelector('.cinematic-art')).position}));
      assert.ok(Math.abs(layout.outer-layout.stage)<=1&&layout.position!=='sticky'&&layout.art==='relative',JSON.stringify(layout));
      assert.equal(await hero.getByRole('link',{name:/Get My Homepage Preview/}).getAttribute('href'),'/homepage-preview/');
      assert.equal(await hero.getByRole('link',{name:/Explore Our Services/}).getAttribute('href'),'/services/');
      if(width===390){
        const reject=page.getByRole('button',{name:'Reject cookies',exact:true});
        if(await reject.isVisible())await reject.click();
        await page.screenshot({path:path.join(output,'mobile-static-hero.png'),animations:'disabled'});
        await page.setViewportSize({width:844,height:390});
        await page.evaluate(()=>scrollTo({top:400,behavior:'instant'}));
        await page.waitForTimeout(150);
        assert.equal(await hero.locator('canvas').count(),0);
        assert.deepEqual(images,['/images/hero-animation/v1/mobile/frame_0300.webp']);
        const noScript=await prepare(width,height,{hasTouch:true,javaScriptEnabled:false});
        const plain=await noScript.newPage();
        await plain.goto(origin+'/');
        assert.match(await plain.locator(selector+' img').evaluate(img=>img.currentSrc),/mobile\/frame_0300\.webp$/);
        assert.equal(await plain.locator(selector).getByRole('link',{name:/Get My Homepage Preview/}).isVisible(),true);
        await noScript.close();
      }
      console.log(JSON.stringify({width,height,mode:'static',heroImageRequests:images.length,...resources}));
      await context.close();
      continue;
    }
    const hero = page.locator(selector);
    await hero.locator('img').evaluate(img => img.decode());
    assert.equal(await page.locator('h1').count(),1);
    assert.equal(await hero.getByRole('heading',{name:/Your business\.\s*Beyond boundaries\./}).count(),1);
    assert.equal(await hero.getByRole('link',{name:/Get My Homepage Preview/}).getAttribute('href'),'/homepage-preview/');
    assert.equal(await hero.getByRole('link',{name:/Explore Our Services/}).getAttribute('href'),'/services/');
    assert.equal(await hero.getAttribute('data-rendered-frame'),'1');
    assert.ok(resources.initialFrames>=1 && resources.initialFrames<=4);
    const heroWidth=await hero.evaluate(el=>({width:el.scrollWidth, client:el.clientWidth}));
    assert.ok(heroWidth.width<=heroWidth.client,JSON.stringify({width,heroWidth}));
    const asset = await hero.locator('img').evaluate(img=>img.currentSrc);
    assert.match(asset,width<=820||height<=580 ? /\/mobile\// : /\/desktop\//);
    const capture = (label) => page.screenshot({path:path.join(output,label+'.png'),animations:'disabled'});
    if(width===390||width===1440) await capture(width+'-00-start');
    const intervals=[];
    intervals.push((await scroll(page,0.25)).settleMs);
    if(width===1440) await capture(width+'-25-storefront');
    intervals.push((await scroll(page,0.5)).settleMs);
    if(width===390||width===1440) await capture(width+'-50-website');
    intervals.push((await scroll(page,0.75)).settleMs);
    if(width===1440) await capture(width+'-75-nfc');
    intervals.push((await scroll(page,1)).settleMs);
    assert.equal(await hero.getAttribute('data-rendered-frame'),'300');
    if(width===390||width===1440) await capture(width+'-100-connections');
    await scroll(page,0.25);
    const exact = await hero.getAttribute('data-rendered-frame');
    await page.waitForTimeout(80);
    assert.equal(await hero.getAttribute('data-rendered-frame'),exact);
    await scroll(page,0);
    assert.equal(await hero.getAttribute('data-rendered-frame'),'1');
    assert.equal(await hero.locator('canvas').isVisible(),false);
    if(width===390){
      await page.setViewportSize({width:844,height:390});
      await scroll(page,0.5);
      await page.setViewportSize({width,height});
      await scroll(page,1);
    }
    await page.locator('#services').evaluate(section=>window.scrollBy({top:section.getBoundingClientRect().top-innerHeight*.2,behavior:'instant'}));
    await page.waitForFunction(()=>{
      const section=document.querySelector('#services').getBoundingClientRect();
      return section.bottom>0 && section.top<innerHeight*.9;
    },null,{timeout:5000}).catch(async error=>{
      const bounds=await page.locator('#services').evaluate(section=>({top:section.getBoundingClientRect().top,bottom:section.getBoundingClientRect().bottom,view:innerHeight,scroll:scrollY}));
      throw Error('Services not reached at '+width+' px: '+JSON.stringify(bounds),{cause:error});
    });
    if(width===1440) await capture('1440-services-transition');
    assert.equal(await page.locator('#nfc-demo').count(),1);
    if(await page.locator('script[src="/js/public-arrival.js"]').count()){
      assert.equal(await page.locator('header a[href="/account/"]').count()>0,true);
      assert.equal(await page.locator('header a[href="/checkout/"]').count()>0,true);
    }
    if(width===390){
      await hero.getByRole('link',{name:/Explore Our Services/}).focus();
      await page.keyboard.press('Enter');
      await page.waitForURL(origin+'/services/');
    }
    console.log(JSON.stringify({baseline,width,height,...resources,largestJumpSettleMs:Math.max(...intervals)}));
    await context.close();
  }
  if(!baseline&&!pacing){
    for(const options of [{reducedMotion:'reduce'},{javaScriptEnabled:false}]){
      const context = await prepare(390,844,options);
      const page = await context.newPage();
      await page.goto(origin+'/',{waitUntil:'networkidle'});
      const hero = page.locator(selector);
      assert.equal(await hero.locator('canvas').isVisible(),false);
      assert.equal(await hero.evaluate(el=>el.classList.contains('is-scrubbing')),false);
      assert.match(await hero.locator('img').evaluate(img=>img.currentSrc),/frame_0300/);
      assert.equal(await hero.getByRole('link',{name:/Get My Homepage Preview/}).isVisible(),true);
      if(options.reducedMotion)await page.screenshot({path:path.join(output,'390-reduced-motion.png')});
      await context.close();
    }
    const context = await prepare(1440,900);
    await context.route('**/desktop/frame_0150.webp',route=>route.abort());
    await context.route('**/desktop/frame_0151.webp',route=>route.abort());
    const page = await context.newPage();
    await page.goto(origin+'/',{waitUntil:'networkidle'});
    await scroll(page,0.25);
    await page.evaluate(()=>{
      const el=document.querySelector('[data-cinematic-hero]');
      const stage=el.firstElementChild;
      const start=el.getBoundingClientRect().top+scrollY-parseFloat(getComputedStyle(stage).top);
      scrollTo({top:Math.round(start+(el.offsetHeight-stage.offsetHeight)/2),behavior:'instant'});
    });
    await page.waitForFunction(()=>Number(document.querySelector('[data-cinematic-hero]').dataset.renderedFrame)>135);
    assert.equal(await page.locator(selector+' canvas').isVisible(),true);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
