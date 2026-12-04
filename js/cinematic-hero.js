(() => {
  'use strict';
  // Identify handheld browsers before the hero stylesheet selects its single poster.
  // Desktop touchscreens and unusual pointer reports do not decide the layout.
  const platform = navigator.userAgentData?.platform || navigator.platform;
  const handheld = /Android|iPad|iPhone|iPod/i.test(navigator.userAgent) ||
    /Android|iOS/i.test(platform) || navigator.userAgentData?.mobile ||
    (platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  document.documentElement.classList.toggle('hero-handheld', Boolean(handheld));
})();

document.addEventListener('DOMContentLoaded', () => {
  'use strict';
  const hero = document.querySelector('[data-cinematic-hero]');
  if (!hero || document.documentElement.classList.contains('hero-handheld') ||
      !window.createImageBitmap || !window.ResizeObserver || !CSS.supports('height', '1svh')) return;
  const stage = hero.querySelector('.cinematic-stage');
  const art = hero.querySelector('.cinematic-art');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const animationViewport = matchMedia('(min-width: 1024px) and (min-height: 581px)');
  const connection = navigator.connection;
  const header = document.querySelector('#site-header');
  const skip = hero.querySelector('.cinematic-skip');
  const services = document.getElementById('services');
  const count = 300;
  const cache = new Map(), pending = new Map(), failed = new Set();
  let enabled = false, start = 0, distance = 1, frame = 1, painted = 1;
  let direction = 1, animation = 0, dirty = true, canvas, context, observer;

  function schedule() {
    if (!animation && enabled) animation = requestAnimationFrame(update);
  }

  function measure() {
    if (!enabled) return;
    const offset = header?.getBoundingClientRect().height || 0;
    hero.style.setProperty('--hero-header', offset + 'px');
    const heroTop = hero.getBoundingClientRect().top + scrollY;
    const stageHeight = stage.offsetHeight;
    // Triple the original scroll range after accounting for the actual pinned stage and header.
    hero.style.setProperty('--hero-stage-height', stageHeight + 'px');
    hero.style.setProperty('--hero-offset-loss', Math.max(0, offset - heroTop) + 'px');
    start = Math.max(0, heroTop - offset);
    distance = Math.max(1, heroTop + hero.offsetHeight - stageHeight - offset - start);
    dirty = true;
    schedule();
  }

  function draw() {
    if (frame === 1) {
      canvas.hidden = true;
      painted = 1;
      hero.dataset.renderedFrame = '1';
      return;
    }
    // Only advance from the last painted frame toward the current scroll target.
    // A prefetched frame beyond the target can otherwise flash before it belongs.
    const lower = Math.min(painted, frame);
    const upper = Math.max(painted, frame);
    let closest = painted;
    for (const n of cache.keys()) {
      if (n >= lower && n <= upper && Math.abs(n - frame) < Math.abs(closest - frame)) closest = n;
    }
    const bitmap = cache.get(closest);
    if (!bitmap || (!dirty && painted === closest)) return;
    const width = Math.min(bitmap.width, Math.max(1, Math.round(art.clientWidth * Math.min(devicePixelRatio || 1, 2))));
    const height = Math.round(width * 9 / 16);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    context.drawImage(bitmap, 0, 0, width, height);
    canvas.hidden = false;
    hero.dataset.renderedFrame = String(closest);
    painted = closest;
    dirty = false;
  }

  function load(n) {
    const controller = new AbortController();
    pending.set(n, controller);
    const filename = 'frame_' + String(n).padStart(4, '0') + '.webp';
    const revision = n >= 64 ? '?v=device-retouch-1' : '';
    fetch('/images/hero-animation/v1/desktop/' + filename + revision, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw Error('Frame unavailable');
        return response.blob();
      })
      .then(blob => controller.signal.aborted ? null : createImageBitmap(blob))
      .then(bitmap => {
        if (!bitmap) return;
        if (controller.signal.aborted || !enabled) { bitmap.close(); return; }
        cache.set(n, bitmap);
        while (cache.size > 7) {
          const furthest = [...cache.keys()].reduce((a, b) => Math.abs(b - frame) > Math.abs(a - frame) ? b : a);
          cache.get(furthest).close();
          cache.delete(furthest);
        }
      })
      .catch(() => { if (!controller.signal.aborted) failed.add(n); })
      .finally(() => {
        if (pending.get(n) === controller) pending.delete(n);
        schedule();
      });
  }

  function update() {
    animation = 0;
    if (!enabled) return;
    const next = 1 + Math.round(Math.max(0, Math.min(1, (scrollY - start) / distance)) * (count - 1));
    if (next !== frame) direction = Math.sign(next - frame);
    frame = next;
    hero.dataset.requestedFrame = String(frame);
    draw();
    if (scrollY < start - innerHeight || scrollY > start + distance + innerHeight) return;
    const sequence = frame === 1 ? [2, 5] : frame === count ? [count, count - 1] :
      [frame, frame + direction, frame + direction * 2, frame - direction * 2];
    for (const [n, request] of pending) if (Math.abs(n - frame) > 12) request.abort();
    for (const n of sequence) {
      if (pending.size >= 3) break;
      if (n > 1 && n <= count && !cache.has(n) && !pending.has(n) && !failed.has(n)) load(n);
    }
  }

  function reset() {
    const shouldEnable = animationViewport.matches && !motion.matches && !connection?.saveData && !['slow-2g', '2g'].includes(connection?.effectiveType);
    if (shouldEnable && !enabled) {
      canvas = document.createElement('canvas');
      context = canvas.getContext('2d', { alpha: false });
      if (!context) return;
      canvas.hidden = true;
      canvas.setAttribute('aria-hidden', 'true');
      art.append(canvas);
      frame = painted = 1;
      direction = 1;
      dirty = true;
      enabled = true;
      hero.classList.add('is-scrubbing');
      observer = new ResizeObserver(measure);
      observer.observe(stage);
      if (header) observer.observe(header);
    } else if (!shouldEnable && enabled) {
      enabled = false;
      cancelAnimationFrame(animation);
      animation = 0;
      for (const request of pending.values()) request.abort();
      for (const bitmap of cache.values()) bitmap.close();
      pending.clear(); cache.clear(); failed.clear();
      observer.disconnect();
      canvas.remove();
      canvas.width = canvas.height = 0;
      canvas = context = undefined;
      hero.classList.remove('is-scrubbing');
      delete hero.dataset.requestedFrame;
      delete hero.dataset.renderedFrame;
    }
    measure();
  }

  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', reset, { passive: true });
  addEventListener('load', measure, { once: true });
  skip?.addEventListener('click', event => {
    if (!services || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (location.hash !== '#services') history.pushState(null, '', '#services');
    services.focus({ preventScroll: true });
    services.scrollIntoView({ behavior: 'instant', block: 'start' });
  });
  motion.addEventListener('change', reset);
  animationViewport.addEventListener('change', reset);
  connection?.addEventListener('change', reset);
  reset();
}, { once: true });
