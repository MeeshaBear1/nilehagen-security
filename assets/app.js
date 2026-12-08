// app.js: the page's motion and chrome. Every move is skipped under prefers-reduced-motion,
// and the markup is the final state, so a page where this file fails reads complete.
// The first screen (ring.js) is rendered with three.js and timed by anime.js v4 (assets/vendor, MIT), as is the
// console's arrival, each scroll-synced so it reverses exactly. Without WebGL the poster stays, labelled. House pieces kept around them: smooth scroll (Lenis, desktop only), the chapter pill with
// its popover menu (hover open, 200 ms grace), the dock that closes on scroll, statements revealed line by line,
// and the 320 ms view transition (site.css).
document.documentElement.classList.add('js');

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const desktop = matchMedia('(hover: hover) and (pointer: fine) and (min-width: 900px)').matches;
const EASE = 'cubic-bezier(0.25, 1, 0.5, 1)';

// the gate: one record, run by the console in chapter two and drawn by the ring on the first screen
const consoleEl = document.getElementById('gate');
const stage = document.querySelector('.stage');
const live = !reduce && !!stage;
if (consoleEl) {
  import('./gate-ui.js')
    .then(({ mountGate }) => mountGate(consoleEl, { opening: !live }))
    .then(async (gate) => {
      window.__gateReady = true;
      if (!live) return;
      const ring = await import('./ring.js').then((m) => m.mountRing(stage, gate)).catch(() => null);
      window.__ring = ring;
      // no WebGL: the poster stays, the stage stops pinning, and the console opens on a refusal itself
      if (!ring) { stage.dataset.still = 'true'; await gate.open(); }
    })
    .catch((e) => { window.__gateError = String(e); consoleEl.dataset.failed = 'true'; });
}

// the console arrives as the barrel leaves: one frame lifts into place, seeked from the section's own position on every
// scroll, so a jump (a link, a key, a restored scroll) lands on the finished state. anime's onScroll observer skipped
// those jumps and left the console dimmed and scaled under the record.
if (!reduce && consoleEl) {
  import('./vendor/anime.esm.min.js').then(({ createTimeline }) => {
    const frame = consoleEl.querySelector('.gate-frame');
    if (!frame) return;
    const tl = createTimeline({ defaults: { ease: 'outCubic' }, autoplay: false });
    tl.add(frame, { translateY: ['16vh', '0vh'], scale: [0.95, 1], opacity: [0.3, 1], duration: 1000 }, 0);
    let queued = false;
    const sync = () => {
      queued = false;
      // finished by the time the section's top is 120 px from the top, so an anchor landing (scroll-padding 96 px) is whole
      const k = Math.min(1, Math.max(0, (innerHeight - consoleEl.getBoundingClientRect().top) / (innerHeight - 120)));
      tl.seek(k * tl.duration);
    };
    const ask = () => { if (!queued) { queued = true; requestAnimationFrame(sync); } };
    addEventListener('scroll', ask, { passive: true });
    addEventListener('resize', ask);
    sync();
  }).catch(() => {});
}

// the pill names the chapter in view; its menu is a native popover
const label = document.querySelector('[data-pill-label]');
const menu = document.getElementById('chapters');
const chapters = [...document.querySelectorAll('[data-chapter]')];
if (label && chapters.length) {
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
      say(e.target.dataset.chapter);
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
    // the label opens it, not the whole bar: the pill spans the page grid, so a pointer crossing it must not open the menu
    for (const n of [toggle, menu]) { n.addEventListener('pointerenter', open); n.addEventListener('pointerleave', close); }
  }
}

// the dock closes on scroll and comes back at the top; the band behind the pill takes the ground of the section under
// its lower edge, so a light chapter scrolls under a light band
const dock = document.querySelector('.dock');
const lights = [...document.querySelectorAll('.light')];
const root = document.documentElement;
let chromeQueued = false;
const syncChrome = () => {
  chromeQueued = false;
  dock?.classList.toggle('is-closed', scrollY > 80);
  root.toggleAttribute('data-scrolled', scrollY > 8);
  const light = lights.some((s) => { const r = s.getBoundingClientRect(); return r.top <= 80 && r.bottom > 80; });
  if (light) root.dataset.band = 'light'; else delete root.dataset.band;
};
addEventListener('scroll', () => { if (!chromeQueued) { chromeQueued = true; requestAnimationFrame(syncChrome); } }, { passive: true });
syncChrome();

// Lenis, on a desktop pointer only
if (!reduce && desktop) {
  import('./lenis.mjs').then(({ default: Lenis }) => {
    window.__lenis = new Lenis({ lerp: 0.2, anchors: true, autoRaf: true });
  }).catch(() => {});
}

// the scroll cue travels to chapter two: Lenis carries it on desktop, the browser's own smooth scroll on a phone, and a
// plain jump under reduced motion. The console's arrival is seeked from its position, so it lands finished either way.
const cue = document.querySelector('.cue');
cue?.addEventListener('click', (e) => {
  if (window.__lenis || reduce) return;
  const to = document.querySelector(cue.hash);
  if (!to) return;
  e.preventDefault();
  to.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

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
    // a heading rises as soon as it enters, so a chapter never shows its text with its heading still held below
    }, { rootMargin: '0px' });
    document.querySelectorAll('[data-split]').forEach((el) => {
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
