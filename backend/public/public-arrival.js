/* Animate the same screen that covered the first paint. */
(async () => {
  'use strict';
  const intro = window.NetBudIntro;
  if (!intro?.active) return;
  const overlay = document.getElementById('brand-boot-screen');
  const targetSelector = '#site-header .brand img, .account-header .brand img, .checkout-header img, header .brand img';
  if (!overlay) {
    intro.finish();
    return;
  }

  const backdrop = overlay.querySelector('.brand-arrival__backdrop');
  const flight = overlay.querySelector('.brand-arrival__flight');
  const symbol = flight.firstElementChild;
  const greeting = overlay.querySelector('.brand-arrival__welcome span');
  const wordmark = greeting.nextElementSibling;
  const animations = [];
  let target;
  const initialWidth = innerWidth;
  function onResize() {
    if (innerWidth !== initialWidth) intro.finish();
  }
  intro.cleanup = () => {
    target?.classList.remove('is-brand-arriving');
    animations.forEach(animation => animation.cancel());
    removeEventListener('resize', onResize);
  };
  addEventListener('resize', onResize);

  function animate(element, frames, duration, easing) {
    const animation = element.animate(frames, { duration, easing, fill: 'forwards' });
    animation.finished.catch(() => {});
    animations.push(animation);
    return animation.finished;
  }
  function fly(element, x, y, width, height) {
    const from = element.getBoundingClientRect();
    return animate(element, [
      { transform: 'none' },
      { transform: 'translate(' + (x - from.left) + 'px,' + (y - from.top) + 'px) scale(' +
        width / from.width + ',' + height / from.height + ')' },
    ], 820, 'cubic-bezier(.65,0,.2,1)');
  }

  try {
    await Promise.all([symbol.decode(), wordmark.decode()]);
    if (!intro.active) return;
    overlay.classList.add('brand-arrival');
    await animate(symbol, [
      { transform: 'perspective(800px) rotateY(0deg)' },
      { transform: 'perspective(800px) rotateY(720deg)' },
    ], 920, 'cubic-bezier(.45,0,.25,1)');

    // The navigation builds its final logo during page startup.
    target = document.querySelector(targetSelector);
    const box = target?.getBoundingClientRect();
    if (!box?.width || !box.height) {
      intro.finish();
      return;
    }
    target.classList.add('is-brand-arriving');
    // The original navigation SVG places these two pieces in a 238 × 58 viewBox.
    const scale = Math.min(box.width / 238, box.height / 58);
    const x = box.left + (box.width - 238 * scale) / 2;
    const y = box.top + (box.height - 58 * scale) / 2;
    await Promise.all([
      fly(flight, x, y + 8 * scale, 54 * scale, 40 * scale),
      fly(wordmark, x + 64 * scale, y, 174 * scale, 58 * scale),
      animate(greeting, [{ opacity: 1 }, { opacity: 0 }], 190, 'ease-out'),
    ]);
    document.documentElement.classList.add('brand-intro-revealing');
    await animate(backdrop, [{ opacity: 1 }, { opacity: 0 }], 220, 'ease-out');
    intro.finish();
  } catch {
    intro.finish();
  }
})();
