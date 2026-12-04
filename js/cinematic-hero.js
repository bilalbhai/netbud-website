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
  const count = 300, openingHold = 22;
  const splitFrame = 125, openingDistance = 240;
  const openingAnchors = [splitFrame, 28, 48, 68, 88, 108];
  const lookahead = 24, trailing = 24, fetchLimit = 6, decodeLimit = 2;
  const encoded = new Map(), cache = new Map(), pending = new Map(), decoding = new Map(), failed = new Set();
  let enabled = false, start = 0, distance = 1, remainingDistance = 1, frame = 1, painted = 1;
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
    // Account for the pinned stage and header when mapping scroll to the frame sequence.
    hero.style.setProperty('--hero-stage-height', stageHeight + 'px');
    hero.style.setProperty('--hero-offset-loss', Math.max(0, offset - heroTop) + 'px');
    start = Math.max(0, heroTop - offset);
    // Measure against the original uniform hero height at this viewport.
    hero.style.removeProperty('--hero-compressed-height');
    const pinnedSpace = stageHeight + offset + start - heroTop;
    const originalDistance = Math.max(1, hero.offsetHeight - pinnedSpace);
    remainingDistance = originalDistance * (count - splitFrame) / (count - 1);
    distance = openingDistance + remainingDistance;
    hero.style.setProperty('--hero-compressed-height', pinnedSpace + distance + 'px');
    dirty = true;
    schedule();
  }

  function draw() {
    // The supplied opening positions are byte-identical to the CSS poster.
    if (frame <= openingHold) {
      canvas.hidden = true;
      painted = frame;
      hero.dataset.renderedFrame = String(frame);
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
    const height = Math.round(width * bitmap.height / bitmap.width);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      context.imageSmoothingQuality = 'high';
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
    fetch('/images/hero-animation/v3/desktop/' + filename, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw Error('Frame unavailable');
        return response.blob();
      })
      .then(blob => {
        if (!controller.signal.aborted && enabled) encoded.set(n, blob);
      })
      .catch(() => { if (!controller.signal.aborted) failed.add(n); })
      .finally(() => {
        if (pending.get(n) === controller) pending.delete(n);
        schedule();
      });
  }

  function decode(n) {
    const token = {};
    decoding.set(n, token);
    createImageBitmap(encoded.get(n))
      .then(bitmap => {
        if (decoding.get(n) !== token || !decodeWindow().includes(n)) { bitmap.close(); return; }
        cache.set(n, bitmap);
      })
      .catch(() => { if (decoding.get(n) === token) failed.add(n); })
      .finally(() => {
        if (decoding.get(n) === token) decoding.delete(n);
        schedule();
      });
  }

  function inWindow(n) {
    if (frame <= splitFrame + trailing && openingAnchors.includes(n)) return true;
    const offset = direction * (n - frame);
    return offset >= -trailing && offset <= lookahead;
  }

  function decodeWindow() {
    if (frame <= openingHold) return openingAnchors;
    // A cold connection can deliver frames more than two positions late.
    // Keep the best available frame on the way to the scroll target eligible.
    const lower = Math.min(painted, frame);
    const upper = Math.max(painted, frame);
    let fallback = painted;
    for (const n of encoded.keys()) {
      if (n >= lower && n <= upper && !failed.has(n) && Math.abs(n - frame) < Math.abs(fallback - frame)) fallback = n;
    }
    if (frame <= splitFrame) return [...new Set([frame, fallback, ...openingAnchors])].slice(0, 7);
    if (frame === count) return [count, fallback, count - 1];
    return [frame, fallback, frame + direction, frame + direction * 2,
      frame - direction, frame + direction * 3, frame + direction * 4];
  }

  function buffer() {
    // Fetch compressed frames farther into the scroll than we decode, keeping
    // the bitmap limit independent of the distance covered by the network.
    for (const [n, request] of pending) if (!inWindow(n)) request.abort();
    for (const n of encoded.keys()) if (!inWindow(n)) encoded.delete(n);
    const near = decodeWindow();
    for (const [n, bitmap] of cache) {
      if (!near.includes(n)) { bitmap.close(); cache.delete(n); }
    }
    for (const n of near) {
      if (decoding.size >= decodeLimit) break;
      if (encoded.has(n) && !cache.has(n) && !decoding.has(n) && !failed.has(n)) decode(n);
    }
    let ahead = near;
    if (frame === 1 && document.readyState === 'complete') {
      ahead = openingAnchors;
    } else if (frame === 1) {
      ahead = [];
    } else if (frame > 1 && frame < count) {
      const first = frame <= openingHold ? openingHold + 1 : frame;
      const step = frame <= openingHold ? 1 : direction;
      ahead = Array.from({ length: lookahead + 1 }, (_, i) => first + step * i);
      if (frame <= splitFrame) ahead = [frame, ...openingAnchors, ...ahead];
    }
    for (const n of ahead) {
      if (pending.size >= fetchLimit) break;
      if (n > openingHold && n <= count && inWindow(n) && !encoded.has(n) && !cache.has(n) && !pending.has(n) &&
          !decoding.has(n) && !failed.has(n)) load(n);
    }
  }

  function update() {
    animation = 0;
    if (!enabled) return;
    const offset = Math.max(0, Math.min(distance, scrollY - start));
    const next = offset <= openingDistance
      ? 1 + Math.round(offset / openingDistance * (splitFrame - 1))
      : splitFrame + Math.round((offset - openingDistance) / remainingDistance * (count - splitFrame));
    if (next !== frame) direction = Math.sign(next - frame);
    frame = next;
    hero.dataset.requestedFrame = String(frame);
    draw();
    if (scrollY < start - innerHeight || scrollY > start + distance + innerHeight) return;
    buffer();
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
      pending.clear(); decoding.clear(); encoded.clear(); cache.clear(); failed.clear();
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
