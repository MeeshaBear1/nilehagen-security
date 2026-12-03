// ring.js: the first screen. The gate as one machined object, rendered with three.js (WebGL 2, assets/vendor, MIT) and
// timed by anime.js v4. The front is a bezel turned from one profile: a rail of eight steel arcs, one per written rule,
// a notch at twelve o'clock for the default deny, a dial of 256 graduations that are the bits of the newest hash, and a
// recessed well under dark glass whose floor carries the record, one engraved line per signed entry. Requests from the
// gate's own set (REQUESTS in gate.js) run round the outside of the rail and settle into their rule. Each is decided by
// decide() and signed into the page's one record (gate-ui.js) as it arrives: a refusal lodges at the rail in the accent,
// a held request waits at its rule, an allowed one dives into the well. On scroll the bezel tilts at once, the barrel
// slides out behind it with one ring per entry (barrelPlan in ring-geometry.js: a refusal is a proud collar with an
// accent inlay, a hold a sunk band in the hold tone, allowed work a flush knurled grip), and as it turns the rings part
// and the refusals step out. The pose is a function of the scroll alone, so it reverses exactly, and no request is sent
// while it is turned.
import * as THREE from './vendor/three.module.min.js';
import { animate, createTimeline, createTimer, onScroll, stagger } from './vendor/anime.esm.min.js';
import { RULES, REQUESTS, LABELS, decide } from './gate.js';
import { TAU, TOP, U, CAP, TRAIL, STEP, MAT, BARREL, ruleAt, angleOf, arcSpan, bitsOf, rowY, tone, dashes, spiral, barrelPlan, bandProfile } from './ring-geometry.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// Sizes in ring units (the rail of rules has a radius of 100), z towards the reader
const S = { well: 76, floor: -14, face: 95, rail: 100, tube: 1.9, seat: 1.2, bezel: 110, back: -13.5, tickIn: 84 };
const REST = { rx: 0.13, ry: -0.09 }; // the resting pose: a few degrees off axis, so the bezel reads as an object
const FOV = 28;
const PITCH = 7.6; // the knurl's diamond: coarse enough that each one spans several pixels and its mip levels hold
// the barrel steps down twice towards its back, as a lens barrel does: [share of the length, radius scale]
const STAGES = [[0.4, 1], [0.74, 0.955], [Infinity, 0.91]];
// A rule a label sends a request to: the gate's own request that rule answers. large-transfers-refused answers none of
// the eight, so it gets one written here.
const LARGE = { key: 'large', label: 'Refund $25,000 on order 1182', agent: 'support-agent', action: 'refund', resource: 'order/1182', env: 'production', amount: 25000 };
const requestFor = (id) => REQUESTS.find((r) => decide(r).rule === id) || LARGE;

// Turn a profile of [radius, z, material, ambient occlusion] points about the z axis. Each edge takes the material of
// its first point and keeps a hard crease with its neighbours, so shoulders and chamfers read as machined faces.
function revolve(pts, segs, pitch) {
  const pos = [], nor = [], uv = [], col = [], idx = Object.values(MAT).map(() => []);
  for (let k = 0; k < pts.length - 1; k++) {
    const [ra, za, m, aa] = pts[k], [rb, zb, , ab] = pts[k + 1];
    const dr = rb - ra, dz = zb - za, l = Math.hypot(dr, dz);
    if (l < 1e-6) continue;
    const nr = -dz / l, nz = dr / l, around = Math.max(1, Math.round((Math.PI * (ra + rb)) / pitch)), v0 = pos.length / 3;
    for (let j = 0; j <= segs; j++) {
      const t = (j / segs) * TAU, c = Math.cos(t), s = Math.sin(t), u = (j / segs) * around;
      pos.push(ra * c, ra * s, za, rb * c, rb * s, zb);
      nor.push(nr * c, nr * s, nz, nr * c, nr * s, nz);
      uv.push(u, za / pitch, u, zb / pitch);
      col.push(aa, aa, aa, ab, ab, ab);
    }
    for (let j = 0; j < segs; j++) { const a = v0 + j * 2; idx[m].push(a, a + 1, a + 3, a, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const all = [];
  idx.forEach((list, m) => { if (list.length) g.addGroup(all.length, list.length, m); all.push(...list); });
  g.setIndex(all);
  return g;
}

// The knurl: a diamond grip cut by two sets of grooves at 45 degrees, as a normal map with filtered mip levels
function knurlMap() {
  const N = 128, data = new Uint8Array(N * N * 4), e = 1 / N;
  const tri = (v) => Math.abs((((v % 1) + 1) % 1) - 0.5);
  const h = (x, y) => Math.min(tri(x + y), tri(x - y));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i / N, y = j / N;
    const nx = -(h(x + e, y) - h(x - e, y)) / (2 * e) * 0.5, ny = -(h(x, y + e) - h(x, y - e)) / (2 * e) * 0.5, l = Math.hypot(nx, ny, 1);
    data.set([(nx / l * 0.5 + 0.5) * 255, (ny / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255, 255], (j * N + i) * 4);
  }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// The light the metal sees: one studio, lit from the upper left. A dark graded dome, a warm softbox in front and above
// to the left (the key), a cool strip behind on the same side (the rim) and a faint low bounce. Everything reflects
// the same three sources, so every highlight on the bezel and the barrel falls on the upper-left side.
function studio() {
  const s = new THREE.Scene();
  const dome = new THREE.SphereGeometry(50, 48, 24), p = dome.attributes.position, col = [];
  for (let i = 0; i < p.count; i++) { const t = (p.getY(i) / 50) * 0.5 + 0.5, c = 0.012 + 0.09 * t * t; col.push(c * 0.92, c * 0.97, c * 1.12); }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  s.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true })));
  const panel = (w, h, at, color, I) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(I), side: THREE.DoubleSide }));
    m.position.set(...at); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(26, 16, [-22, 24, 30], 0xfff1e4, 7);
  panel(3.5, 34, [-30, 16, -28], 0xc6d2ff, 4.5);
  panel(36, 5, [8, -30, 22], 0x7d8cab, 0.15); // faint: a brighter bounce lit the lower right as a second hotspot
  return s;
}

export function mountRing(stage, gate) {
  const pin = stage.querySelector('.stage-pin');
  const still = stage.querySelector('.ring-poster');
  const canvas = stage.querySelector('.ring-live');
  const copy = stage.querySelector('.stage-copy');
  const readout = stage.querySelector('.readout');
  const labelList = stage.querySelector('.ring-labels');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch { return null; }
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;

  const css = getComputedStyle(document.documentElement);
  const tok = (n) => css.getPropertyValue(n).trim();
  const C = { deny: tok('--accent'), hold: tok('--hold'), ink: tok('--ink'), allow: tok('--ink') };
  const TONE = { deny: new THREE.Color(C.deny), hold: new THREE.Color(C.hold), ink: new THREE.Color(C.ink), allow: new THREE.Color(C.ink) };
  const ruleTone = (i) => (i < RULES.length ? tone(RULES[i].decision) : 'deny');
  // a refusal is the brightest light on the ring; a hold glows, and allowed work only catches the light
  const FLARE = { deny: 2.8, hold: 0.9, ink: 0.8, allow: 0.8 };
  const SPILL = { deny: 4600, hold: 550, ink: 420, allow: 420 };

  // the scene: one rig for the whole scroll, fixed to the camera. The studio above for reflections, a warm key from
  // the upper left in front, and a cool rim grazing in from the upper left behind, so the upper-left flange stands
  // off the dark ground
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 10, 5000);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = studio();
  const env = pmrem.fromScene(room, 0.02).texture;
  room.traverse((n) => { n.geometry?.dispose(); n.material?.dispose(); });
  scene.environment = env;
  scene.environmentIntensity = 0.55;
  const key = new THREE.DirectionalLight(0xfff0e2, 3.0); key.position.set(-320, 400, 520);
  const rim = new THREE.DirectionalLight(0xc4d0ff, 3.4); rim.position.set(-420, 380, -300);
  scene.add(key, rim);

  const rig = new THREE.Group();   // tilt, lean and travel
  const spin = new THREE.Group();  // the turn about the axis
  rig.rotation.order = 'YXZ';
  rig.add(spin); scene.add(rig);

  const knurl = knurlMap();
  knurl.anisotropy = renderer.capabilities.getMaxAnisotropy();
  // anodised body, cut steel, a rubber grip, the accent enamel, the dark well, the hold tone anodised, satin steel collars
  const M = [];
  M[MAT.BODY] = new THREE.MeshPhysicalMaterial({ color: 0x1f2839, metalness: 0.8, roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.3, vertexColors: true });
  M[MAT.CHAMFER] = new THREE.MeshPhysicalMaterial({ color: 0xc9d1dc, metalness: 1, roughness: 0.22, vertexColors: true });
  M[MAT.KNURL] = new THREE.MeshPhysicalMaterial({ color: 0x2a2e36, metalness: 0.15, roughness: 0.55, normalMap: knurl, normalScale: new THREE.Vector2(0.95, 0.95), vertexColors: true });
  M[MAT.INLAY] = new THREE.MeshStandardMaterial({ color: 0x2a0b05, metalness: 0.2, roughness: 0.35, emissive: TONE.deny, emissiveIntensity: 1.6 });
  M[MAT.WALL] = new THREE.MeshPhysicalMaterial({ color: 0x0b0e15, metalness: 0.5, roughness: 0.45, vertexColors: true });
  M[MAT.HOLD] = new THREE.MeshPhysicalMaterial({ color: TONE.hold.clone().multiplyScalar(0.4), metalness: 0.85, roughness: 0.3, vertexColors: true });
  M[MAT.COLLAR] = new THREE.MeshPhysicalMaterial({ color: 0x9aa3b2, metalness: 1, roughness: 0.34, vertexColors: true });

  // the bezel, turned from one profile: well wall, lip, face, rail seat, outer chamfers, outer wall, back shoulder, and
  // the shadowed throat behind the flange where the barrel leaves it
  const { BODY, CHAMFER, WALL } = MAT;
  const bezel = new THREE.Mesh(revolve([
    [S.well, S.floor, WALL, 0.3], [S.well, -3, CHAMFER, 0.95], [S.well + 3, 0, BODY, 1], [S.face, 0, CHAMFER, 1],
    [S.face + 1.5, S.seat, BODY, 1], [S.rail + 4, S.seat, CHAMFER, 1], [S.rail + 6, 0, CHAMFER, 1], [S.bezel, -2.5, BODY, 1],
    [S.bezel, S.back + 1.5, CHAMFER, 1], [S.bezel - 1.5, S.back, BODY, 0.75], [BARREL.R + 4, S.back, WALL, 0.35], [BARREL.core, S.back, WALL, 0.25],
  ], 192, 2.2), M);
  spin.add(bezel);

  // the well floor: the record engraved in light, under a domed cover of dark glass whose edge turns to mirror as the
  // bezel tilts away
  const rec = document.createElement('canvas');
  rec.width = rec.height = matchMedia('(max-width: 899px)').matches ? 768 : 1024;
  const rc = rec.getContext('2d');
  const recTex = new THREE.CanvasTexture(rec);
  recTex.colorSpace = THREE.SRGBColorSpace;
  recTex.anisotropy = knurl.anisotropy;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(S.well, 128), new THREE.MeshPhysicalMaterial({
    color: 0x03050a, metalness: 0, roughness: 0.3, emissive: 0xffffff, emissiveMap: recTex, emissiveIntensity: 1.35,
  }));
  floor.position.z = S.floor + 0.02;
  spin.add(floor);
  const capR = 520;
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0a1222, metalness: 0, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, depthWrite: false });
  glassMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>',
      '#include <opaque_fragment>\n  gl_FragColor.a = mix(0.14, 0.9, pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.6));');
  };
  const glass = new THREE.Mesh(new THREE.SphereGeometry(capR, 128, 10, 0, TAU, 0, Math.asin((S.well - 0.5) / capR)), glassMat);
  glass.geometry.rotateX(Math.PI / 2);
  glass.position.z = -2.4 - capR;
  spin.add(glass);

  // the rail: eight steel arcs, and the notch where a request no rule names is refused
  const segs = [...RULES.map(() => ({ flare: 0, glow: 0, hover: 0 })), { flare: 0, glow: 0, hover: 0 }];
  const arcs = RULES.map((_, i) => {
    const [t0, t1] = arcSpan(i);
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(S.rail, S.tube, 14, 96, t1 - t0),
      new THREE.MeshPhysicalMaterial({ color: 0xb8c1cf, metalness: 1, roughness: 0.24, emissive: 0x000000 }));
    mesh.rotation.z = -t1; mesh.position.z = S.seat + S.tube;
    spin.add(mesh);
    return mesh;
  });
  const notch = new THREE.Mesh(new THREE.BoxGeometry(1.5, 10, 3.4), new THREE.MeshPhysicalMaterial({ color: 0xb8c1cf, metalness: 1, roughness: 0.24, emissive: 0x000000 }));
  notch.position.set(0, S.rail, S.seat + 1.7);
  spin.add(notch);
  arcs.push(notch);
  const spill = new THREE.PointLight(0xffffff, 0, 0, 2);
  spin.add(spill);

  // the dial: 256 graduations, each standing proud by one bit of the newest hash, cut wide enough to stay crisp
  const ticks = Array.from({ length: 256 }, () => ({ v: 0 }));
  const tickMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xaab4c6, metalness: 0.4, roughness: 0.42 }), 256);
  spin.add(tickMesh);
  const o = new THREE.Object3D();
  const placeTicks = () => {
    for (let i = 0; i < 256; i++) {
      const t = -(TOP + (i / 256) * TAU), len = 1.2 + 4.6 * ticks[i].v;
      o.position.set((S.tickIn + len / 2) * Math.cos(t), (S.tickIn + len / 2) * Math.sin(t), 0.45);
      o.rotation.set(0, 0, t); o.scale.set(len, 0.64, 0.9); o.updateMatrix();
      tickMesh.setMatrixAt(i, o.matrix);
    }
    tickMesh.instanceMatrix.needsUpdate = true;
  };

  // requests in flight: beads of light on the face, with fading tails
  const MAXM = 48;
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8),
    new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), MAXM * TRAIL);
  beads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  beads.frustumCulled = false;
  spin.add(beads);
  // each request's head is a solid bead in its tone: added light washes to white over bright steel, so only the tail glows
  const heads = new THREE.InstancedMesh(beads.geometry, new THREE.MeshBasicMaterial({ toneMapped: false }), MAXM);
  heads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  heads.frustumCulled = false;
  spin.add(heads);
  const bc = new THREE.Color(), c2 = new THREE.Color();

  // the barrel: one ring per entry, from barrelPlan, drawn as one instanced band per answer on a dark core, with a
  // rear mount behind the oldest entry. Rebuilt when the record changes; placed every frame, so the rings can part
  const barrel = new THREE.Group();
  spin.add(barrel);
  const core = new THREE.Mesh(revolve([[BARREL.core, 0, WALL, 0.22], [BARREL.core, -1, WALL, 0.22]], 128, 4), M);
  const rear = new THREE.Mesh(revolve([[BARREL.core + 3, 0, CHAMFER, 0.6], [BARREL.core, -2.5, BODY, 0.75], [BARREL.core - 8, -2.5, CHAMFER, 0.6], [BARREL.core - 10, -4.5, WALL, 0.4], [0, -4.5, WALL, 0.4]], 128, 4), M);
  barrel.add(core, rear);
  const bands = { allow: null, hold: null, deny: null }, widths = {};
  const setBand = (kind, w, count) => {
    let m = bands[kind];
    if (!m || m.userData.cap < count) {
      const cap = Math.max(48, count * 2), geo = m ? m.geometry : new THREE.BufferGeometry();
      if (m) { barrel.remove(m); m.dispose(); }
      m = bands[kind] = new THREE.InstancedMesh(geo, M, cap);
      m.userData.cap = cap; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      barrel.add(m);
    }
    if (count && Math.abs((widths[kind] || 0) - w) > 1e-4) {
      m.geometry.dispose();
      m.geometry = revolve(bandProfile(kind, w), 128, PITCH);
      widths[kind] = w;
    }
    m.count = count;
  };
  let barrelDirty = true, builtAt = 0, plan = { bands: [], length: 0 };
  const lines = []; // one per signed entry, index = seq - 1
  const buildBarrel = () => {
    plan = barrelPlan(lines);
    for (const kind of Object.keys(bands)) {
      const list = plan.bands.filter((b) => b.kind === kind);
      setBand(kind, list.length ? list[0].w : 0, list.length);
    }
    barrelDirty = false; builtAt = performance.now();
  };
  // A, from 0 to 1 as the barrel turns: every ring parts from the next, and each refusal parts further and steps out
  let A = 0;
  const placeBands = () => {
    const at = { allow: 0, hold: 0, deny: 0 };
    let z = S.back, prev = '', st = 1;
    for (const b of plan.bands) {
      if (prev) z -= A * (0.3 + (b.kind === 'deny' || prev === 'deny' ? 1 : 0));
      st = STAGES.find(([to]) => -b.z / Math.max(1, plan.length) < to)[1];
      const r = st * (b.kind === 'deny' ? 1 + A * 0.05 : 1);
      o.position.set(0, 0, z); o.rotation.set(0, 0, 0); o.scale.set(r, r, 1); o.updateMatrix();
      bands[b.kind].setMatrixAt(at[b.kind]++, o.matrix);
      z -= b.w; prev = b.kind;
    }
    for (const m of Object.values(bands)) if (m) m.instanceMatrix.needsUpdate = true;
    core.position.z = S.back; core.scale.set(1, 1, Math.max(1, S.back - z));
    rear.position.z = z; rear.scale.set(st, st, 1);
  };

  // the record, drawn into the well floor's texture
  const scan = { at: -1, broken: -1 };
  const drawRecord = () => {
    const R = rec.width / 2, sc = R / S.well;
    rc.setTransform(1, 0, 0, 1, 0, 0);
    rc.clearRect(0, 0, rec.width, rec.height);
    rc.setTransform(sc, 0, 0, sc, R, R);
    rc.lineWidth = 0.85;
    for (let i = 0; i < lines.length; i++) {
      const L = lines[i];
      if (L.g <= 0) continue;
      const t = tone(L.decision), lit = scan.at >= i ? 0.3 : 0;
      rc.beginPath();
      for (const [a, b] of L.dashes) { rc.moveTo(a * L.g, L.y); rc.lineTo(b * L.g, L.y); }
      rc.strokeStyle = L.broken || scan.broken === i ? C.deny : C[t] || C.ink;
      rc.globalAlpha = Math.min(1, (t === 'deny' ? 0.5 : t === 'hold' ? 0.45 : 0.8) + lit + L.flash);
      rc.stroke();
    }
    rc.globalAlpha = 1;
    recTex.needsUpdate = true;
  };
  let recDirty = true;

  // geometry on the page: the poster is laid out by the stylesheet, and the camera puts the ring exactly over it
  let W = 0, H = 0, k = 1, phone = false, sL = 0, sT = 0, sW = 0;
  const fit = () => {
    const box = pin.getBoundingClientRect(), st = stage.getBoundingClientRect(), s = still.getBoundingClientRect();
    W = box.width; H = box.height; phone = W < 768;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(W, H, false);
    sL = s.left - st.left; sT = s.top - st.top; sW = s.width;
    const cx = sL + sW / 2, cy = sT + s.height / 2;
    k = sW / (2 * U.view);
    const D = (H / 2) / (k * Math.tan((FOV / 2) * Math.PI / 180));
    camera.aspect = W / H; camera.position.set(0, 0, D); camera.near = D * 0.25; camera.far = D * 4;
    camera.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, W, H);
    camera.updateProjectionMatrix();
  };

  // the pose: tilt, recede and extrude from the first pixel of scroll, fast at first and settling, so the turn starts
  // as the headline leaves; then the rings part as the barrel turns. It never leaves to the side: it rides up with the
  // page as the console rises over the lower half of the screen, so no screen stands empty between them.
  const view = { p: 0 };
  let E = 0;
  const pose = (p) => {
    E = 1 - (1 - clamp01(p / 0.5)) ** 4; // out-quart: the first 30 px of scroll already tilt the face a fifth of the way
    A = smooth((p - 0.36) / 0.42);
    rig.rotation.set(lerp(REST.rx, phone ? 1.0 : 0.98, E), lerp(REST.ry, phone ? -0.34 : -0.56, E), 0);
    spin.rotation.z = p * 1.5 * Math.PI;
    rig.position.set(phone ? 0 : lerp(0, -95, E), lerp(0, phone ? -30 : -100, E), lerp(0, phone ? -190 : -250, E));
    barrel.scale.z = lerp(0.012, 1, E);
    barrel.visible = E > 0.0005;
  };

  // the labels: an HTML list over the ring, placed by projecting each rule's place on the rail
  const tags = labelList ? [...labelList.querySelectorAll('li')] : [];
  const v3 = new THREE.Vector3();
  const anchor = (i, rad) => {
    const t = -(i < RULES.length ? TOP + (i + 0.5) * (TAU / RULES.length) : TOP);
    v3.set(rad * Math.cos(t), rad * Math.sin(t), S.seat + S.tube);
    spin.localToWorld(v3); v3.project(camera);
    return [(v3.x + 1) / 2 * W, (1 - v3.y) / 2 * H];
  };
  const placeLabels = (fade) => {
    if (!labelList) return;
    const st = stage.getBoundingClientRect();
    const shift = Math.min(Math.max(-st.top, 0), Math.max(0, st.height - H));
    labelList.style.translate = `-50% calc(-50% + ${shift.toFixed(1)}px)`;
    labelList.style.opacity = String(fade);
    labelList.style.visibility = fade < 0.02 ? 'hidden' : 'visible';
    if (fade < 0.02) return;
    tags.forEach((li, i) => {
      const [x, y] = anchor(i, phone ? 121 : 120);
      li.style.left = `${(x - sL).toFixed(1)}px`; li.style.top = `${(y - sT).toFixed(1)}px`;
    });
  };

  // the readout: the newest entry, its answer, the rule that gave it and the start of its hash. On a phone, where the
  // names around the ring are numbered ticks, the tick of that rule lights with it
  const ro = Object.fromEntries(['seq', 'answer', 'rule', 'hash'].map((n) => [n, readout?.querySelector(`[data-ro-${n}]`)]));
  const say = (e) => {
    const ri = ruleAt(e.rule), at = ri >= 0 ? ri : e.rule === 'default-deny' ? RULES.length : -1;
    tags.forEach((li, i) => li.toggleAttribute('data-on', i === at));
    if (!ro.seq) return;
    ro.seq.textContent = String(e.seq);
    ro.answer.textContent = LABELS[e.decision] || e.decision;
    ro.answer.dataset.tone = tone(e.decision);
    ro.rule.textContent = e.rule;
    ro.hash.textContent = e.hash.slice(0, 16);
  };

  // a new entry, from the ring or from the console: its line grows from the centre, the record re-centres, the dial
  // re-sets to its hash, rippling out from the rule that decided it, and the barrel gains a ring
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
    barrelDirty = true;
    say(e);
  };

  // the feed: the gate's own requests in their order, cycling, decided and signed on arrival
  const marks = [];
  let next = 0, flying = 0, locked = false, visible = true, volleyDone = false, paused = false;
  const drop = (mk) => { const i = marks.indexOf(mk); if (i >= 0) marks.splice(i, 1); };
  // a refusal stays lodged at its rule until three newer refusals have joined it
  const lodge = (mk) => {
    const lodged = marks.filter((m) => m.lodged);
    mk.lodged = true;
    if (lodged.length >= 3) { const old = lodged[0]; old.lodged = false; old.anim = animate(old, { alpha: 0, duration: 900, ease: 'inQuad', onComplete: () => drop(old) }); }
  };
  const launch = (delay = 0, req = REQUESTS[next++ % REQUESTS.length]) => {
    const v = decide(req);
    const ri = ruleAt(v.rule);
    const mk = { ang: angleOf(v.rule), row: 0, s: 0, tail: 1, alpha: 1, state: 'ink', lodged: false };
    marks.push(mk); flying++;
    mk.anim = animate(mk, { s: 1, duration: 1500, delay, ease: 'inOutSine', onComplete: async () => {
      const e = await gate.ask(req);
      flying--;
      const tn = tone(v.decision);
      animate(segs[ri < 0 ? RULES.length : ri], { flare: [1, 0], duration: 1400, ease: 'outExpo' });
      if (tn === 'deny') {
        mk.state = 'deny';
        lodge(mk);
        mk.anim = animate(mk, { tail: 0.3, duration: 700, ease: 'outQuad' });
      } else if (tn === 'hold') {
        mk.state = 'hold';
        mk.anim = animate(mk, { alpha: 0, duration: 800, delay: 2500, ease: 'inQuad', onComplete: () => drop(mk) });
      } else {
        mk.row = rowY(e.seq - 1, lines.length);
        mk.anim = animate(mk, { s: 2, duration: 650, ease: 'inQuad', onComplete: () => { mk.alpha = 0; drop(mk); } });
      }
    } });
  };
  const roomLeft = (extra = 0) => !locked && gate.entries.length + flying < CAP + extra;
  const volley = () => {
    volleyDone = true;
    const n = Math.min(16, CAP - gate.entries.length - flying);
    for (let i = 0; i < n; i++) launch(300 + i * 170);
  };

  // with the record full, the gate keeps checking it: a real verification walks the record top to bottom, and stops
  // on the entry that breaks, if the reader rewrote one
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
    if (paused || !visible || document.hidden || view.p > 0.005) return;
    if (!volleyDone) return volley();
    if (roomLeft()) return launch();
    if (!flying) verifySweep();
  } });

  gate.on((type, d) => {
    if (type === 'entry') addLine(d);
    if (type === 'tamper') { locked = true; const L = lines[d.seq - 1]; if (L) L.broken = true; barrelDirty = true; }
    if (type === 'check' && d) { const L = lines[d.seq - 1]; if (L) animate(L, { flash: [0.6, 0], duration: 1200 }); }
    if (type === 'reset') {
      for (const mk of marks) mk.anim?.pause();
      marks.length = 0; lines.length = 0; scan.at = -1; scan.broken = -1;
      animate(ticks, { v: 0, duration: 400, ease: 'outQuad' });
      locked = false; volleyDone = false; next = 0; barrelDirty = true;
    }
  });

  // each label is a button: hovering or focusing it lights its arc, pressing it sends a request that rule answers
  tags.forEach((li, i) => {
    const span = li.querySelector('.rule-tag');
    if (!span) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = span.className; b.append(...span.childNodes);
    span.replaceWith(b);
    const on = (to) => () => animate(segs[i], { hover: to, duration: to ? 160 : 420, ease: 'outQuad' });
    b.addEventListener('pointerenter', on(1)); b.addEventListener('pointerleave', on(0));
    b.addEventListener('focus', on(1)); b.addEventListener('blur', on(0));
    b.addEventListener('click', () => { if (view.p <= 0.005 && roomLeft(32)) launch(0, requestFor(i < RULES.length ? RULES[i].id : 'default-deny')); });
  });

  // one frame: pose, the barrel, the dial, the beads, the lights on the rail, the labels
  const frame = () => {
    const st = stage.getBoundingClientRect(), pr = clamp01(-st.top / Math.max(1, st.height - H));
    if ((pr === 1 || pr === 0) && Math.abs(pr - view.p) > 0.001) tl.seek(pr * 1000);
    pose(view.p);
    if (barrelDirty && (E > 0.0005 || performance.now() - builtAt > 1200)) buildBarrel();
    if (barrel.visible) placeBands();
    if (recDirty || scan.at >= 0 || lines.some((L) => L.g < 1 || L.flash > 0.001)) { drawRecord(); recDirty = false; }
    placeTicks();
    let best = -1, bestF = 0;
    segs.forEach((sg, i) => {
      const m = arcs[i].material, tn = ruleTone(i), f = sg.flare;
      m.emissive.copy(TONE[tn]).multiplyScalar(f * FLARE[tn] + sg.hover * 1.1).add(bc.copy(TONE.ink).multiplyScalar(sg.glow * 0.7));
      if (f > bestF) { bestF = f; best = i; }
    });
    if (best >= 0) {
      const t = -(best < RULES.length ? TOP + (best + 0.5) * (TAU / RULES.length) : TOP);
      spill.position.set((S.rail - 6) * Math.cos(t), (S.rail - 6) * Math.sin(t), 12);
      spill.color.copy(TONE[ruleTone(best)]);
    }
    spill.intensity = best >= 0 ? bestF * SPILL[ruleTone(best)] : 0;
    const fade = 1 - clamp01(view.p / 0.04);
    let n = 0, h = 0;
    if (fade > 0) for (const mk of marks) {
      bc.copy(mk.state === 'deny' ? TONE.deny : mk.state === 'hold' ? TONE.hold : TONE.ink);
      for (let j = 0; j < TRAIL && n < MAXM * TRAIL; j++) {
        const s = mk.s - j * STEP * mk.tail;
        if (s < 0) break;
        const [x, y] = spiral(mk.ang, mk.row, s);
        const z = s <= 1 ? S.seat + S.tube * 2 + 1 : lerp(S.seat + S.tube * 2 + 1, S.floor + 1, Math.min(1, (s - 1) * 1.4));
        o.position.set(x, -y, z); o.rotation.set(0, 0, 0);
        if (j === 0) {
          // the head fades by shrinking, so it keeps its true tone to the end
          if (h >= MAXM) continue;
          o.scale.setScalar((mk.lodged ? 2.4 : 1.6) * mk.alpha * fade); o.updateMatrix();
          heads.setMatrixAt(h, o.matrix);
          heads.setColorAt(h++, bc);
          continue;
        }
        o.scale.setScalar(Math.max(0.35, 1.45 - j * 0.055)); o.updateMatrix();
        beads.setMatrixAt(n, o.matrix);
        // a lodged trail is packed short, and added light stacked at full strength sums to white, so it dims
        beads.setColorAt(n++, c2.copy(bc).multiplyScalar(mk.alpha * fade * (1 - j / (TRAIL + 1)) ** 1.6 * (mk.lodged ? 0.4 : 0.8)));
      }
    }
    beads.count = n;
    heads.count = h;
    for (const m of [beads, heads]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    placeLabels(1 - smooth(view.p / 0.08));
    renderer.render(scene, camera);
  };

  // the scroll owns the pose: one timeline, synced to the stage, so every frame of it reverses exactly
  const tl = createTimeline({ defaults: { ease: 'linear' }, autoplay: onScroll({ target: stage, enter: 'top top', leave: 'bottom bottom', sync: true }) });
  tl.add(view, { p: [0, 1], duration: 1000 }, 0);
  if (copy) tl.add(copy, { opacity: [1, 0], translateY: ['0vh', '-6vh'], duration: 110 }, 0); // the headline leaves while the face turns
  if (readout) tl.add(readout, { opacity: [1, 0], duration: 60 }, 0);
  // a request still in flight when the reader scrolls lands at once, so the barrel holds a fixed record while it turns
  addEventListener('scroll', () => { if (view.p > 0.005) for (const mk of marks) if (mk.s < 1) mk.anim?.complete(); }, { passive: true });

  const loop = createTimer({ onUpdate: frame });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? loop.resume() : loop.pause(); }).observe(stage);
  addEventListener('resize', fit);
  fit();
  for (const e of gate.entries) addLine(e);
  buildBarrel();
  frame();
  stage.dataset.live = 'true';
  // arrival: a light runs once round the rail, then the first requests arrive
  animate(segs, { glow: [{ to: 1, duration: 260 }, { to: 0, duration: 900 }], delay: stagger(80), ease: 'outQuad' });
  volley();

  // the GPU's share is handed back when the page goes
  addEventListener('pagehide', () => {
    loop.pause();
    scene.traverse((n) => { if (n.geometry) n.geometry.dispose(); });
    for (const m of [...M, floor.material, glassMat, tickMesh.material, beads.material, heads.material, ...arcs.map((a) => a.material)]) m.dispose();
    for (const t of [knurl, recTex, env]) t.dispose();
    pmrem.dispose(); renderer.dispose();
  }, { once: true });

  // review hooks: the resting frame as a poster, and where each label sits over it, as shares of the poster's box
  const poster = (type = 'image/webp', q = 0.92) => {
    frame();
    const d = renderer.getPixelRatio(), out = document.createElement('canvas');
    out.width = Math.round(sW * d); out.height = Math.round(sW * d);
    out.getContext('2d').drawImage(canvas, sL * d, sT * d, sW * d, sW * d, 0, 0, out.width, out.height);
    return out.toDataURL(type, q);
  };
  const anchors = () => tags.map((_, i) => { const [x, y] = anchor(i, 120); return [((x - sL) / sW) * 100, ((y - sT) / sW) * 100]; });
  return { view, poster, anchors, pause: (v = true) => { paused = v; }, busy: () => flying + marks.filter((m) => !m.lodged).length };
}
