/* Claim once per tab before the parser reaches any visible page content. */
(() => {
  'use strict';
  const root = document.documentElement;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const navigation = performance.getEntriesByType('navigation')[0];
  try {
    if (sessionStorage.getItem('netbud:intro-seen')) return;
    sessionStorage.setItem('netbud:intro-seen', '1');
  } catch {
    return;
  }
  if (motion.matches || document.hidden || navigation?.type === 'back_forward' ||
      !('animate' in Element.prototype)) return;

  root.classList.add('brand-boot');
  const intro = {
    active: true,
    finish() {
      if (!intro.active) return;
      intro.active = false;
      clearTimeout(deadline);
      motion.removeEventListener('change', intro.finish);
      removeEventListener('pagehide', intro.finish);
      document.removeEventListener('visibilitychange', onVisibility);
      intro.cleanup?.();
      document.getElementById('brand-boot-screen')?.remove();
      root.classList.remove('brand-boot', 'brand-intro-revealing');
    },
  };
  const deadline = setTimeout(intro.finish, 5500);
  function onVisibility() {
    if (document.hidden) intro.finish();
  }
  motion.addEventListener('change', intro.finish);
  addEventListener('pagehide', intro.finish);
  document.addEventListener('visibilitychange', onVisibility);
  window.NetBudIntro = intro;
})();
