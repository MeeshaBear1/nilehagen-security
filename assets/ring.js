// ring.js: the first screen. The gate drawn as a ring of its eight rules, on a canvas and an SVG that anime.js drives.
// Requests from the gate's own request set (REQUESTS in gate.js) arrive on a spiral. Each is decided by decide() and
// signed into the page's one record (gate-ui.js) the moment it reaches the ring: a refusal stops there in the accent,
// a held request waits at its rule, an allowed one passes to the centre. The record stands at the centre as a stack of
// lines, one per signed entry, each cut from that entry's own hash. The ticks inside the ring are the 256 bits of the
// newest hash. On scroll the ring extrudes into a barrel, one ring per entry, and turns. Its pose is a function of the
// scroll position alone, so it reverses exactly when the scroll does, and no request is sent while it is turned away.
import { animate, createTimeline, createTimer, onScroll, stagger } from './vendor/anime.esm.min.js';
import { RULES, REQUESTS, LABELS, decide } from './gate.js';
import { TAU, SEG, TOP, U, CAP, TRAIL, STEP, dot, ruleAt, angleOf, arcSpan, bitsOf, rowY, tone, dashes, spiral } from './ring-geometry.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => { const t = clamp01(v); return t * t * (3 - 2 * t); };

export function mountRing(stage, gate) {
  const pin = stage.querySelector('.stage-pin');
  const still = stage.querySelector('.ring-still');
  const canvas = stage.querySelector('.ring-live');
  const tags = stage.querySelector('.ring-tags');
  const copy = stage.querySelector('.stage-copy');
  const readout = stage.querySelector('.readout');
  const ctx = canvas.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  const tok = (n) => css.getPropertyValue(n).trim();
  const C = {
    arcs: RULES.map((_, i) => tok(`--ring-${i + 1}`)), deny: tok('--accent'), hold: tok('--hold'), allow: tok('--allow'),
    ink: tok('--ink'), dim: tok('--ink-dim'), plate: tok('--ground'), disc: tok('--surface'), rule: tok('--rule'),
    body: tok('--barrel'), lit: tok('--barrel-lit'), deep: tok('--barrel-deep'), shade: tok('--barrel-shade'), sheen: tok('--barrel-sheen'),
  };
  const lineColour = (d) => C[tone(d)] || C.ink;

  // geometry: the still is laid out by the stylesheet, and the canvas reads the ring's place and size from it
  let W = 0, H = 0, dpr = 1, cx = 0, cy = 0, k = 1, phone = false;
  const fit = () => {
    const box = pin.getBoundingClientRect();
    const s = still.getBoundingClientRect();
    W = box.width; H = box.height; dpr = Math.min(devicePixelRatio || 1, 2); phone = W < 700;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    cx = s.left - box.left + s.width / 2; cy = s.top - box.top + s.height / 2; k = s.width / (2 * U.view);
    tags.setAttribute('viewBox', `0 0 ${W} ${H}`);
    placeTags();
  };

  // state, all of it tweened by anime.js
  const view = { p: 0 };
  const intro = { a: 0, plate: 0 };
  const segs = [...RULES.map(() => ({ flare: 0 })), { flare: 0 }]; // eight rules, then the default-deny notch
  const ticks = Array.from({ length: 256 }, () => ({ v: 0 }));
  const lines = []; // one per signed entry, index = seq - 1
  const marks = [];
  const scan = { at: -1, broken: -1 };

  // the pose: tilt and extrude over the first half of the scroll, turn over the rest
  // On a phone the ring starts a third of the way into its turn, so the first screen already shows it as an object
  let E = 0, PSI = 0, OX = 0, OY = 0, SC = 1, LEN = 0;
  const m = new Float64Array(9);
  const D = 1700;
  const pose = (p) => {
    const e = smooth((p - 0.04) / 0.5), e0 = phone ? 0.34 : 0;
    E = e0 + (1 - e0) * e;
    PSI = smooth((p - 0.16) / 0.84) * 1.7 * Math.PI;
    const a = E * (phone ? 1.0 : 0.92), b = E * (phone ? 0.3 : 0.58), g = 0;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
    // m = Rz(g) . Ry(b) . Rx(a): the axis rises and leans right, the face settles low and left, as on animejs.com
    const r00 = cb, r01 = sb * sa, r02 = sb * ca, r10 = 0, r11 = ca, r12 = -sa, r20 = -sb, r21 = cb * sa, r22 = cb * ca;
    m[0] = cg * r00 - sg * r10; m[1] = cg * r01 - sg * r11; m[2] = cg * r02 - sg * r12;
    m[3] = sg * r00 + cg * r10; m[4] = sg * r01 + cg * r11; m[5] = sg * r02 + cg * r12;
    m[6] = r20; m[7] = r21; m[8] = r22;
    OX = e * (phone ? 0 : -0.2) * W; OY = E * (phone ? 0.16 : 0.24) * H; SC = 1 - E * (phone ? 0.22 : 0.34);
    LEN = E * U.arc * k * (phone ? 4.6 : 3.1);
  };
  const P = [0, 0, 0];
  const proj = (x, y, z) => {
    const X = m[0] * x + m[1] * y + m[2] * z, Y = m[3] * x + m[4] * y + m[5] * z, Z = m[6] * x + m[7] * y + m[8] * z;
    const f = (D / (D + Z)) * SC;
    P[0] = cx + OX + X * f; P[1] = cy + OY + Y * f; P[2] = Z;
    return P;
  };
  const circle = (rad, z, steps = 96) => {
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) { const t = (i / steps) * TAU; proj(rad * Math.cos(t), rad * Math.sin(t), z); i ? ctx.lineTo(P[0], P[1]) : ctx.moveTo(P[0], P[1]); }
    ctx.closePath();
  };
  const frontArc = (rad, z, steps = 48) => {
    ctx.beginPath();
    let on = false;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * TAU, c = Math.cos(t), s = Math.sin(t);
      if (m[6] * c + m[7] * s > 0) { on = false; continue; }
      proj(rad * c, rad * s, z); on ? ctx.lineTo(P[0], P[1]) : ctx.moveTo(P[0], P[1]); on = true;
    }
  };
  const arc = (rad, t0, t1, steps = 28) => {
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) { const t = t0 + ((t1 - t0) * i) / steps; proj(rad * Math.cos(t), rad * Math.sin(t), 0); i ? ctx.lineTo(P[0], P[1]) : ctx.moveTo(P[0], P[1]); }
  };

  // the barrel: one ring per entry, oldest furthest back. A refusal is a collar a little proud of the rest and edged
  // in the accent, a hold a little sunk; each ring's grooves are its hash, so the turn shows the record
  const drawBarrel = () => {
    const n = lines.length;
    if (!n || E < 0.003) return;
    const rb = U.arc * k;
    const step = LEN / n;
    proj(0, 0, 0); const ax0 = P[0], ay0 = P[1];
    proj(0, 0, LEN); let ux = P[0] - ax0, uy = P[1] - ay0;
    const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
    let vx = -uy, vy = ux;
    if (vx * -0.9 + vy * -0.3 < 0) { vx = -vx; vy = -vy; } // the light comes from the left
    for (let i = 0; i < n; i++) {
      const L = lines[i];
      const z = step * (n - i);
      const t = tone(L.decision);
      const rr = rb * (t === 'deny' ? 1.035 : t === 'hold' ? 0.975 : 1);
      proj(0, 0, z);
      const px = P[0], py = P[1], rs = rr * (D / (D + P[2])) * SC;
      const g = ctx.createLinearGradient(px + vx * rs, py + vy * rs, px - vx * rs, py - vy * rs);
      g.addColorStop(0, C.deep); g.addColorStop(0.03, C.lit); g.addColorStop(0.08, C.lit); g.addColorStop(0.13, C.body);
      g.addColorStop(0.3, C.body); g.addColorStop(0.33, C.sheen); g.addColorStop(0.36, C.body);
      g.addColorStop(0.62, C.body); g.addColorStop(0.86, C.shade); g.addColorStop(1, C.deep);
      circle(rr, z, 72);
      ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = C.deep; ctx.stroke();
      if (t === 'deny' || L.broken) { frontArc(rr, z); ctx.strokeStyle = C.deny; ctx.lineWidth = L.broken ? 2 : 1.2; ctx.globalAlpha = L.broken ? 1 : 0.32; ctx.stroke(); ctx.globalAlpha = 1; ctx.lineWidth = 1; }
      // grooves on an allowed entry only, so refusals read as collars and holds as plain bands: 64, one per hex digit
      // of the entry's hash, each as long as its digit, on the side the camera sees
      if (t !== 'ink' && t !== 'allow') continue;
      ctx.beginPath();
      const deep = step * 0.9;
      for (let j = 0; j < 64; j++) {
        const phi = (j / 64) * TAU + PSI;
        const c = Math.cos(phi), s = Math.sin(phi);
        if (m[6] * c + m[7] * s > -0.04) continue;
        const dlen = deep * (0.3 + 0.7 * (parseInt(L.hash[j], 16) / 15));
        proj(rr * c, rr * s, z); ctx.moveTo(P[0], P[1]);
        proj(rr * c, rr * s, z - dlen); ctx.lineTo(P[0], P[1]);
      }
      ctx.strokeStyle = C.deep; ctx.globalAlpha = 1; ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  };

  const drawFace = () => {
    const u = k;
    // the plate keeps the barrel behind the face
    ctx.globalAlpha = intro.plate;
    circle(U.plate * u, 0); ctx.fillStyle = C.plate; ctx.fill();
    circle(U.disc * u, 0); ctx.globalAlpha = 0.45 * intro.plate; ctx.fillStyle = C.disc; ctx.fill();
    ctx.globalAlpha = intro.plate; ctx.lineWidth = 1; ctx.strokeStyle = C.rule; ctx.stroke();
    ctx.globalAlpha = 1;
    // ticks: the 256 bits of the newest hash
    ctx.beginPath();
    for (let i = 0; i < 256; i++) {
      const t = TOP + (i / 256) * TAU, c = Math.cos(t), s = Math.sin(t);
      const r0 = U.tick * u, r1 = (U.tick + 1.2 + 4.6 * ticks[i].v) * u;
      proj(r0 * c, r0 * s, 0); ctx.moveTo(P[0], P[1]);
      proj(r1 * c, r1 * s, 0); ctx.lineTo(P[0], P[1]);
    }
    ctx.strokeStyle = C.dim; ctx.globalAlpha = 0.55 * intro.a; ctx.lineWidth = Math.max(1, 0.42 * u); ctx.stroke(); ctx.globalAlpha = 1;
    // the eight rules, each drawn in from its start as the page arrives, and each flaring when it decides a request
    ctx.lineCap = 'butt';
    for (let i = 0; i < RULES.length; i++) {
      const [t0, t1] = arcSpan(i);
      const reach = clamp01(intro.a * 1.6 - i * 0.075);
      if (reach <= 0) continue;
      const f = segs[i].flare;
      arc(U.arc * u, t0, t0 + (t1 - t0) * reach);
      ctx.strokeStyle = C.arcs[i];
      ctx.lineWidth = (1.35 + 0.9 * f) * u;
      ctx.shadowColor = C.arcs[i]; ctx.shadowBlur = (9 + 26 * f) * (u > 1.5 ? 1.4 : 1);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    // the notch at twelve o'clock: a request no rule names is refused here
    const nf = segs[RULES.length].flare;
    proj(0, -(U.arc - 5) * u, 0); const nx = P[0], ny = P[1];
    proj(0, -(U.arc + 5 + 4 * nf) * u, 0);
    ctx.beginPath(); ctx.moveTo(nx, ny); ctx.lineTo(P[0], P[1]);
    ctx.strokeStyle = C.deny; ctx.globalAlpha = (0.45 + 0.55 * nf) * intro.a; ctx.lineWidth = (0.7 + nf) * u;
    ctx.shadowColor = C.deny; ctx.shadowBlur = 10 * nf; ctx.stroke(); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    // the record: one line per signed entry
    ctx.lineWidth = Math.max(1, 1.1 * u);
    for (let i = 0; i < lines.length; i++) {
      const L = lines[i];
      if (L.g <= 0) continue;
      const y = L.y * u;
      ctx.beginPath();
      for (const [a, b] of L.dashes) { proj(a * L.g * u, y, 0); ctx.moveTo(P[0], P[1]); proj(b * L.g * u, y, 0); ctx.lineTo(P[0], P[1]); }
      const lit = scan.at >= i ? 0.25 : 0;
      ctx.strokeStyle = L.broken || scan.broken === i ? C.deny : lineColour(L.decision);
      ctx.globalAlpha = Math.min(1, (tone(L.decision) === 'ink' ? 0.5 : 0.92) + lit + L.flash);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };

  const drawMarks = (fade) => {
    if (fade <= 0) return;
    for (const mk of marks) {
      ctx.fillStyle = mk.state === 'deny' ? C.deny : mk.state === 'hold' ? C.hold : C.ink;
      for (let j = 0; j < TRAIL; j++) {
        const s = mk.s - j * STEP * mk.tail;
        if (s < 0) break;
        const [x, y] = spiral(mk.ang, mk.row, s);
        proj(x * k, y * k, 0);
        ctx.globalAlpha = mk.alpha * fade * (1 - j / (TRAIL + 1));
        ctx.beginPath(); ctx.arc(P[0], P[1], Math.max(0.9, dot(j) * k * SC), 0, TAU); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  };

  const frame = () => {
    pose(view.p);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawBarrel();
    drawFace();
    drawMarks(1 - clamp01(view.p / 0.04));
    tags.style.opacity = String(1 - clamp01(view.p / 0.03));
  };

  // the rule names, in an SVG over the canvas, shown for a moment where a rule decides
  const tagEls = [...RULES.map((r) => r.id), 'default-deny'].map((id, i) => {
    const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    t.textContent = id;
    t.setAttribute('class', `tag tag-${i < RULES.length ? tone(RULES[i].decision) : 'deny'}`);
    tags.append(t);
    return { el: t, anim: null };
  });
  function placeTags() {
    tagEls.forEach((t, i) => {
      const ang = i < RULES.length ? TOP + (i + 0.5) * SEG : TOP;
      const rad = (U.arc + 13) * k, x = cx + rad * Math.cos(ang), y = cy + rad * Math.sin(ang);
      const c = Math.cos(ang);
      t.el.setAttribute('x', x.toFixed(1)); t.el.setAttribute('y', (y + (i === RULES.length ? -6 : 4)).toFixed(1));
      t.el.setAttribute('text-anchor', c > 0.3 ? 'start' : c < -0.3 ? 'end' : 'middle');
    });
  }
  const showTag = (i) => {
    const t = tagEls[i];
    t.anim?.pause();
    t.anim = animate(t.el, { opacity: [{ to: 1, duration: 160 }, { to: 1, duration: 1300 }, { to: 0, duration: 600 }], ease: 'outQuad' });
  };

  // the readout beside the doors: the newest entry, its answer, the rule that gave it and the start of its hash
  const ro = Object.fromEntries(['seq', 'answer', 'rule', 'hash'].map((n) => [n, readout?.querySelector(`[data-ro-${n}]`)]));
  const say = (e) => {
    if (!ro.seq) return;
    ro.seq.textContent = String(e.seq);
    ro.answer.textContent = LABELS[e.decision] || e.decision;
    ro.answer.dataset.tone = tone(e.decision);
    ro.rule.textContent = e.rule;
    ro.hash.textContent = e.hash.slice(0, 16);
  };

  // a new entry, from the ring or from the console below: its line grows from the centre, the stack re-centres,
  // and the ticks re-set to its hash, rippling out from the rule that decided it
  const addLine = (e) => {
    const L = { seq: e.seq, hash: e.hash, decision: e.decision, y: 0, g: 0, flash: 0.4, broken: false, dashes: [] };
    lines.push(L);
    const n = lines.length;
    lines.forEach((x, i) => {
      const to = rowY(i, n);
      x.dashes = dashes(x.hash, to);
      if (x === L) x.y = to; else animate(x, { y: to, duration: 420, ease: 'outCubic' });
    });
    animate(L, { g: [0, 1], duration: 520, ease: 'outExpo' });
    animate(L, { flash: 0, duration: 1100, ease: 'outQuad' });
    const b = bitsOf(e.hash);
    const from = Math.round((((angleOf(e.rule) - TOP) % TAU + TAU) % TAU) / TAU * 256) % 256;
    animate(ticks, { v: (_, i) => b[i], duration: 360, ease: 'outQuad', delay: stagger(1.1, { from }) });
    say(e);
  };
  const clearAll = () => {
    for (const mk of marks) mk.anim?.pause();
    marks.length = 0; lines.length = 0; scan.at = -1; scan.broken = -1;
    animate(ticks, { v: 0, duration: 400, ease: 'outQuad' });
  };

  // the feed: the gate's own eight requests in their order, cycling, decided and signed on arrival
  let next = 0, flying = 0, locked = false, visible = true, volleyDone = false;
  const drop = (mk) => { const i = marks.indexOf(mk); if (i >= 0) marks.splice(i, 1); };
  const launch = (delay = 0) => {
    const req = REQUESTS[next++ % REQUESTS.length];
    const v = decide(req);
    const ri = ruleAt(v.rule);
    const mk = { ang: angleOf(v.rule), row: 0, s: 0, tail: 1, alpha: 1, state: 'ink' };
    marks.push(mk); flying++;
    mk.anim = animate(mk, { s: 1, duration: 1500, delay, ease: 'inOutSine', onComplete: async () => {
      const e = await gate.ask(req, gate.entries.length > 0);
      flying--;
      const tn = tone(v.decision);
      animate(segs[ri < 0 ? RULES.length : ri], { flare: [1, 0], duration: 1300, ease: 'outExpo' });
      if (!phone) showTag(ri < 0 ? RULES.length : ri);
      if (tn === 'ink' || tn === 'allow') {
        mk.row = rowY(e.seq - 1, lines.length);
        mk.anim = animate(mk, { s: 2, duration: 650, ease: 'inQuad', onComplete: () => { mk.alpha = 0; drop(mk); } });
      } else {
        mk.state = tn;
        mk.anim = animate(mk, { alpha: 0, duration: 800, delay: tn === 'hold' ? 1500 : 1100, ease: 'inQuad', onComplete: () => drop(mk) });
      }
    } });
  };
  const room = () => !locked && gate.entries.length + flying < CAP;
  const volley = () => {
    volleyDone = true;
    const n = Math.min(16, CAP - gate.entries.length - flying);
    for (let i = 0; i < n; i++) launch(300 + i * 170);
  };

  // with the record full, the gate keeps checking it: a real verification walks the stack top to bottom, and stops
  // on the entry that breaks, if the reader rewrote one below
  let sweeping = false;
  const verifySweep = async () => {
    if (sweeping || !lines.length) return;
    sweeping = true;
    const broken = await gate.verify();
    const stop = broken ? broken.seq - 1 : lines.length - 1;
    scan.broken = -1;
    animate(scan, { at: [-1, stop], duration: 90 * (stop + 1), ease: 'linear', onComplete: () => {
      if (broken) { scan.broken = stop; const L = lines[stop]; if (L) animate(L, { flash: [0.6, 0], duration: 900 }); }
      animate(scan, { at: -1, duration: 600, delay: 900, onComplete: () => { sweeping = false; } });
    } });
  };

  createTimer({ duration: 1500, loop: true, onLoop: () => {
    if (!visible || document.hidden || view.p > 0.005) return;
    if (!volleyDone) return volley();
    if (room()) return launch();
    if (!flying) verifySweep();
  } });

  gate.on((type, d) => {
    if (type === 'entry') addLine(d);
    if (type === 'tamper') { locked = true; const L = lines[d.seq - 1]; if (L) L.broken = true; }
    if (type === 'check' && d) { const L = lines[d.seq - 1]; if (L) animate(L, { flash: [0.6, 0], duration: 1200 }); }
    if (type === 'reset') { clearAll(); locked = false; volleyDone = false; next = 0; }
  });

  // the scroll owns the pose: one timeline, synced to the stage, so every frame of it reverses exactly
  const tl = createTimeline({ defaults: { ease: 'linear' }, autoplay: onScroll({ target: stage, enter: 'top top', leave: 'bottom bottom', sync: true }) });
  tl.add(view, { p: [0, 1], duration: 1000 }, 0);
  if (copy) tl.add(copy, { opacity: [1, 0], translateY: ['0vh', '-6vh'], duration: 150 }, 0);
  if (readout) tl.add(readout, { opacity: [1, 0], duration: 90 }, 0);
  // a request still in flight when the reader scrolls lands at once, so the barrel holds a fixed record while it turns
  addEventListener('scroll', () => { if (view.p > 0.005) for (const mk of marks) if (mk.s < 1) mk.anim?.complete(); }, { passive: true });

  const loop = createTimer({ onUpdate: frame });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? loop.resume() : loop.pause(); }).observe(stage);
  addEventListener('resize', fit);
  fit();
  stage.dataset.live = 'true';
  // arrival: the rules draw in around the ring, the plate comes up, then the first requests arrive
  animate(intro, { a: [0, 1], duration: 1400, ease: 'outQuart' });
  animate(intro, { plate: [0, 1], duration: 700, ease: 'outQuad' });
  for (const e of gate.entries) addLine(e);
  volley();
  return { view };
}
