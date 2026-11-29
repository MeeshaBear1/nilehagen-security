// app.js: the page's motion and chrome. Every move is skipped under prefers-reduced-motion,
// and the markup is the final state, so a page where this file fails reads complete.
// Motion recipes, copied by hand: smooth-scroll (Lenis, desktop only),
// split-reveal (line masks, 0.9 s, power3.out, 0.08 s apart), chapter-pill (label, popover menu, hover open
// with a 200 ms grace), work-rows and depth-parallax (both in site.css as scroll timelines), view-transition
// (site.css, 320 ms).
document.documentElement.classList.add('js');

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const desktop = matchMedia('(hover: hover) and (pointer: fine) and (min-width: 900px)').matches;
const EASE = 'cubic-bezier(0.25, 1, 0.5, 1)';

// the gate
const gate = document.getElementById('gate');
if (gate) {
  import('./gate-ui.js').then(({ mountGate }) => mountGate(gate)).then(
    () => { window.__gateReady = true; },
    (e) => { window.__gateError = String(e); gate.dataset.failed = 'true'; },
  );
}

// the pill names the chapter in view; its menu is a native popover
const label = document.querySelector('[data-pill-label]');
const menu = document.getElementById('chapters');
const chapters = [...document.querySelectorAll('[data-chapter]')];
if (label && chapters.length) {
  let current = label.textContent;
  const links = [...document.querySelectorAll('#chapters [data-link]')];
  const say = (text) => {
    if (text === label.textContent) return;
    if (reduce) { label.textContent = text; return; }
    label.animate([{ translate: '0 0', opacity: 1 }, { translate: '0 -60%', opacity: 0 }], { duration: 180, easing: 'ease-in' }).onfinish = () => {
      label.textContent = text;
      label.animate([{ translate: '0 60%', opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 450, easing: EASE });
    };
  };
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      current = e.target.dataset.chapter;
      say(current);
      links.forEach((a) => a.setAttribute('aria-current', String(a.dataset.link === e.target.dataset.h)));
    }
  }, { rootMargin: '-50% 0px -50% 0px' });
  chapters.forEach((c) => io.observe(c));
}
if (menu) {
  const pill = document.querySelector('.pill');
  const toggle = pill.querySelector('[popovertarget]');
  menu.addEventListener('toggle', () => toggle.setAttribute('aria-expanded', String(menu.matches(':popover-open'))));
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) menu.hidePopover(); });
  if (matchMedia('(hover: hover)').matches) {
    let grace = 0;
    const open = () => { clearTimeout(grace); if (!menu.matches(':popover-open')) menu.showPopover(); };
    const close = () => { grace = setTimeout(() => { if (menu.matches(':popover-open') && !menu.matches(':focus-within')) menu.hidePopover(); }, 200); };
    for (const n of [pill, menu]) { n.addEventListener('pointerenter', open); n.addEventListener('pointerleave', close); }
  }
}

// the dock closes on scroll
const dock = document.querySelector('.dock');
if (dock) {
  const sync = () => dock.classList.toggle('is-closed', scrollY > 80);
  addEventListener('scroll', sync, { passive: true });
  sync();
}

// Lenis, on a desktop pointer only
if (!reduce && desktop) {
  import('./lenis.mjs').then(({ default: Lenis }) => {
    const lenis = new Lenis({ lerp: 0.2, anchors: true, autoRaf: true });
    window.__lenis = lenis;
    // speed leans the work strips and chapter heads, and the lean eases back at rest
    const root = document.documentElement;
    let rest;
    lenis.on('scroll', ({ velocity }) => { root.style.setProperty('--lean', Math.max(-3, Math.min(3, velocity * 0.12)).toFixed(2) + 'deg'); clearTimeout(rest); rest = setTimeout(() => root.style.setProperty('--lean', '0deg'), 120); });
  }).catch(() => {});
}

// statements arrive line by line
function splitLines(el) {
  const text = el.textContent.trim();
  const words = text.split(/\s+/);
  el.textContent = '';
  const spans = words.map((w, i) => {
    const s = document.createElement('span');
    s.textContent = w;
    s.style.display = 'inline-block';
    el.append(s, i < words.length - 1 ? ' ' : '');
    return s;
  });
  const rows = [];
  let top = null;
  for (const s of spans) {
    if (top === null || Math.abs(s.offsetTop - top) > 4) { rows.push([]); top = s.offsetTop; }
    rows[rows.length - 1].push(s.textContent);
  }
  el.textContent = '';
  const read = document.createElement('span');
  read.className = 'sr-only';
  read.textContent = text;
  el.append(read);
  return rows.map((r) => {
    const mask = document.createElement('span');
    mask.setAttribute('aria-hidden', 'true');
    mask.style.cssText = 'display:block;overflow:hidden;padding-bottom:0.12em;margin-bottom:-0.12em';
    const inner = document.createElement('span');
    inner.style.display = 'block';
    inner.textContent = r.join(' ');
    mask.append(inner);
    el.append(mask);
    return inner;
  });
}
if (!reduce && 'IntersectionObserver' in window) {
  document.fonts.ready.then(() => {
    const seen = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        seen.unobserve(e.target);
        e.target._rise.forEach((a) => a.play());
      }
    }, { rootMargin: '0px 0px -12% 0px' });
    document.querySelectorAll('[data-split]').forEach((el) => {
      if (el.closest('.gate-head')) return;
      const lines = splitLines(el);
      el._rise = lines.map((line, i) => {
        const a = line.animate([{ transform: 'translateY(105%)' }, { transform: 'none' }], { duration: 900, delay: i * 80, easing: EASE, fill: 'backwards' });
        a.pause();
        return a;
      });
      seen.observe(el);
    });
  });
}

// The pointer-follow cursor from animejs.com: a soft disc that blends against the page and trails the pointer.
// The native cursor stays. Fine pointers on desktop only, never under reduced motion.
if (matchMedia('(pointer: fine) and (min-width: 900px) and (prefers-reduced-motion: no-preference)').matches) {
  const disc = document.createElement('div');
  disc.className = 'cursor';
  disc.setAttribute('aria-hidden', 'true');
  document.body.append(disc);
  let x = 0, y = 0, tx = 0, ty = 0, live = false;
  addEventListener('pointermove', (e) => { tx = e.clientX; ty = e.clientY; if (!live) { x = tx; y = ty; live = true; disc.dataset.on = 'true'; } }, { passive: true });
  document.addEventListener('pointerleave', () => { disc.dataset.on = 'false'; live = false; });
  const follow = () => { x += (tx - x) * 0.18; y += (ty - y) * 0.18; disc.style.translate = `${x - 18}px ${y - 18}px`; requestAnimationFrame(follow); };
  requestAnimationFrame(follow);
}
