// ring.js: the first screen. The gate as one machined object, rendered with three.js (WebGL 2, assets/vendor, MIT) and
// timed by anime.js v4. The front is a bezel turned from one profile: a rail of eight steel arcs, one per written rule,
// a notch at twelve o'clock for the default deny, a dial of 256 graduations that are the bits of the newest hash, and a
// recessed well under dark glass whose floor carries the record, one engraved line per signed entry. Requests from the
// gate's own set (REQUESTS in gate.js) run round the outside of the rail, trailing light, and halt at their rule for a
// beat. Each is decided by decide() and signed into the page's one record (gate-ui.js) as it arrives: a refusal stays
// at the rail in the accent, a held request waits at its rule, an allowed one passes into the well. On scroll the
// bezel tilts at once and the barrel slides out behind it in the zones of a lens barrel (barrelPlan in
// ring-geometry.js): a knurled grip that is the record, with each refusal a proud collar in its own slot, a stage with a
// recessed scale channel holding one paint-filled mark per entry, and a rear mount. As it turns, the stages part on a
// threaded sleeve and the scale's marks wind from an index line into a helix. The pose is a function of the scroll
// alone, so it reverses exactly, and no request is sent while it is turned.
import * as THREE from './vendor/three.module.min.js';
import { animate, createTimeline, createTimer, stagger } from './vendor/anime.esm.min.js';
import { RULES, REQUESTS, LABELS, decide } from './gate.js';
import { TAU, TOP, U, CAP, TRAIL, STEP, MAT, BARREL, ruleAt, angleOf, arcSpan, bitsOf, rowY, tone, dashes, spiral, barrelPlan, collarProfile } from './ring-geometry.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// Sizes in ring units (the rail of rules has a radius of 100), z towards the reader
// the well is a chamber: its wall steps in at a ledge where the glass seats, and the record lies 25 units under the face
const S = { well: 76, chamber: 72, ledge: -10.4, floor: -26, face: 95, rail: 100, tube: 1.9, seat: 1.2, bezel: 110, back: -13.5, tickIn: 84 };
const REST = { rx: 0.13, ry: -0.09 }; // the resting pose at 1440: a few degrees off axis, so the bezel reads as an object
// on a phone, and in the still that reduced motion shows, the bezel rests at three quarters with a stub of barrel behind it
const REST34 = { rx: 0.62, ry: -0.5, stub: 0.42 };
const FOV = 28;
const HOLD = 0.3; // on a wide screen the pin holds the open barrel this many screens before it lets go (site.css: 250vh)
const PITCH = 3.8; // the knurl's diamond: half round 17's, as fine as the Canon grip; the mips and the grain keep it still
// the barrel's zones behind the grip, as a lens barrel steps down towards its mount: the scale stage and its recessed
// channel, the rear mount with its flange, and how far each parts from the one before and turns as the barrel opens.
const R1 = BARREL.R, R2 = R1 * 0.93, R3 = R1 * 0.84, FLOOR_IN = 73;
const CH = { land: 4, w: 22, depth: 4.5 }, L2 = 2.4 + 2 * CH.land + 1.4 + CH.w, L3 = 24;
const PART = [34, 38], TURN = { grip: 0.22 * Math.PI, scale: 0.55 * Math.PI, mount: 0.9 * Math.PI, helix: 1.6 * Math.PI };
const SLEEVE = L2 + L3 + PART[0] + PART[1] + 10; // long enough to stay inside the grip and the mount when fully parted
// the light rig, as directions to each light: the key from the upper left in front, the edge strip from the right
// behind, and a low rim from the lower left behind
const KEY = new THREE.Vector3(-320, 400, 520).normalize(), EDGE = new THREE.Vector3(420, 120, -200).normalize();
const glsl = (v) => `vec3(${v.x.toFixed(4)}, ${v.y.toFixed(4)}, ${v.z.toFixed(4)})`;
// an emissive part answers the same light as the metal round it: brightest facing the key, never dark, lifted by the edge
const litEmissive = (m) => {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance *= 0.3 + 0.85 * max(dot(normal, ${glsl(KEY)}), 0.0) + 0.35 * max(dot(normal, ${glsl(EDGE)}), 0.0);`);
  };
  return m;
};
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
      // v runs along the profile on walls and faces alike, so a flat face still has a frame for the brushed metal
      uv.push(u, (za - ra) / pitch, u, (zb - rb) / pitch);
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

// The grip's grain: a fixed field of value noise in the roughness channel, spread over four diamonds, so no two
// diamonds catch the light alike. Seeded, so every visit draws the same grain; mip-filtered, so it never sparkles.
function grainMap() {
  const N = 64, data = new Uint8Array(N * N * 4);
  let s = 0x2f6b1d;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < N * N; i++) { const g = Math.round(255 * (0.7 + 0.3 * rnd())); data.set([g, g, g, 255], i * 4); }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.repeat.set(0.25, 0.25);
  t.needsUpdate = true;
  return t;
}

// The light the metal sees: one studio. A dark graded dome, a broad warm softbox in front and above to the left (the
// key), a long thin strip above it that the glass carries as one curved streak, a cool strip behind on the same side
// (the rim), a tall cool strip on the right just behind the object (the edge, which draws the right flank against the
// ground), a low cool strip at the lower left behind (the grazing rim on the lower flange), and a little low fill.
// Every source is feathered at its edges, as a diffused softbox is, so a highlight rolls off instead of stopping on a
// line. Everything reflects these sources, so the object reads whole: lit on the left, edged on the right and below.
function feather() {
  const N = 64, data = new Uint8Array(N * N * 4);
  const ramp = (v) => { const t = Math.min(1, Math.max(0, v / 0.32)); return t * t * (3 - 2 * t); };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N, y = (j + 0.5) / N, g = Math.round(255 * ramp(Math.min(x, 1 - x)) * ramp(Math.min(y, 1 - y)));
    data.set([g, g, g, 255], (j * N + i) * 4);
  }
  const t = new THREE.DataTexture(data, N, N);
  t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
function studio() {
  const s = new THREE.Scene();
  const dome = new THREE.SphereGeometry(50, 48, 24), p = dome.attributes.position, col = [];
  for (let i = 0; i < p.count; i++) { const t = (p.getY(i) / 50) * 0.5 + 0.5, c = 0.02 + 0.09 * t * t; col.push(c * 0.92, c * 0.97, c * 1.12); }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  s.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true })));
  const soft = feather();
  const panel = (w, h, at, color, I) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(I), map: soft, side: THREE.DoubleSide }));
    m.position.set(...at); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(30, 18, [-22, 24, 30], 0xfff1e4, 4.6);
  panel(44, 2.6, [-4, 31, 21], 0xfff4ea, 6); // the streak the glass carries
  panel(4.5, 34, [-30, 16, -28], 0xc6d2ff, 4.5);
  panel(5, 38, [31, 4, -6], 0xd4ddff, 4.4); // the edge strip: cool, never the accent
  panel(5, 30, [-29, -18, -16], 0xc2ceff, 3.6); // the low rim
  panel(36, 6, [8, -30, 22], 0x7d8cab, 0.4); // the fill, low and wide, so the shadow side holds its shape
  return { scene: s, soft };
}

// The grip: one knurled skin, cut as real diamonds, so its edges and flanks show the teeth against the ground. The
// normal map carries the facets' light; the skin carries their relief, a crest at R and a root 0.7 below it.
function gripGeometry(R, len, pitch, phone) {
  const around = Math.round((TAU * R) / pitch), per = phone ? 3 : 4, segs = around * per, rows = Math.round((len / pitch) * per);
  const tri = (v) => Math.abs((((v % 1) + 1) % 1) - 0.5);
  const pos = [], nor = [], uv = [], col = [], idx = [];
  for (let r = 0; r <= rows; r++) {
    const z = -(r / rows) * len, v = z / pitch;
    for (let j = 0; j <= segs; j++) {
      const t = (j / segs) * TAU, u = (j / segs) * around, h = Math.min(tri(u + v), tri(u - v));
      const rad = R - 1.4 * (0.5 - h);
      pos.push(rad * Math.cos(t), rad * Math.sin(t), z);
      nor.push(Math.cos(t), Math.sin(t), 0);
      uv.push(u, v);
      col.push(0.9, 0.9, 0.9);
    }
  }
  for (let r = 0; r < rows; r++) for (let j = 0; j < segs; j++) {
    const a = r * (segs + 1) + j, b = a + segs + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.addGroup(0, idx.length, MAT.KNURL);
  return g;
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
  // filmic: AgX rolls a highlight off towards the light's own colour instead of clipping it to white
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.3;

  const css = getComputedStyle(document.documentElement);
  const tok = (n) => css.getPropertyValue(n).trim();
  const C = { deny: tok('--accent'), hold: tok('--hold'), ink: tok('--ink'), allow: tok('--ink') };
  const TONE = { deny: new THREE.Color(C.deny), hold: new THREE.Color(C.hold), ink: new THREE.Color(C.ink), allow: new THREE.Color(C.ink) };
  const ruleTone = (i) => (i < RULES.length ? tone(RULES[i].decision) : 'deny');
  // a refusal is the brightest light on the ring; a hold glows, and allowed work only catches the light
  const FLARE = { deny: 2.8, hold: 0.9, ink: 0.8, allow: 0.8 };
  // a refusal's spill on the rail stays a warm touch: brighter, and the steel rim round it read coral
  const SPILL = { deny: 2600, hold: 550, ink: 420, allow: 420 };

  // the scene: one rig for the whole scroll, fixed to the camera. The studio above for reflections; a warm key from
  // the upper left in front and a cool rim grazing in from the upper left behind, so the upper-left flange stands off
  // the dark ground; a cool edge light from the right behind for the right flank; a low rim from the lower left behind
  // for the lower flange; and a faint fill from the front right
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 10, 5000);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = studio();
  const env = pmrem.fromScene(room.scene, 0.02).texture;
  room.scene.traverse((n) => { n.geometry?.dispose(); n.material?.dispose(); });
  room.soft.dispose();
  scene.environment = env;
  scene.environmentIntensity = 0.7;
  const key = new THREE.DirectionalLight(0xfff0e2, 3.0); key.position.copy(KEY).multiplyScalar(700);
  const rim = new THREE.DirectionalLight(0xc4d0ff, 3.4); rim.position.set(-420, 380, -300);
  const edge = new THREE.DirectionalLight(0xd4ddff, 3.0); edge.position.copy(EDGE).multiplyScalar(700);
  const low = new THREE.DirectionalLight(0xc2ceff, 2.4); low.position.set(-420, -340, -260);
  const fill = new THREE.DirectionalLight(0xb8c4dc, 0.35); fill.position.set(300, -160, 500);
  scene.add(key, rim, edge, low, fill);

  const rig = new THREE.Group();   // tilt, lean and travel
  const spin = new THREE.Group();  // the turn about the axis
  rig.rotation.order = 'YXZ';
  rig.add(spin); scene.add(rig);

  const knurl = knurlMap(), grain = grainMap();
  knurl.anisotropy = grain.anisotropy = renderer.capabilities.getMaxAnisotropy();
  // graphite anodised body with a faint navy cast, cut steel, a matte knurled grip, the accent enamel, the dark well,
  // the hold tone anodised, satin steel collars. The anodised parts are satin metal with a turned grain: brushed across
  // the turning marks, so a highlight on a flat face runs out radially and one on the barrel runs along it, and the
  // satin rings read against the matte knurl
  const M = [];
  M[MAT.BODY] = new THREE.MeshPhysicalMaterial({ color: 0x2c3039, metalness: 1, roughness: 0.3, anisotropy: 0.5, anisotropyRotation: Math.PI / 2, vertexColors: true });
  M[MAT.CHAMFER] = new THREE.MeshPhysicalMaterial({ color: 0xc4cad3, metalness: 1, roughness: 0.27, vertexColors: true });
  M[MAT.KNURL] = new THREE.MeshPhysicalMaterial({ color: 0x24272d, metalness: 0.15, roughness: 0.74, roughnessMap: grain, normalMap: knurl, normalScale: new THREE.Vector2(0.85, 0.85), vertexColors: true });
  // the grip's specular antialiasing: where the mip levels average the diamonds' normals, the shortened normal widens
  // the highlight (Toksvig), so a distant grip goes satin instead of sparkling
  M[MAT.KNURL].onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', `{
    vec3 kn = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
    float kl = clamp(length(kn), 0.05, 1.0);
    roughnessFactor = min(1.0, sqrt(roughnessFactor * roughnessFactor + (1.0 - kl) / kl));
  }
  #include <lights_physical_fragment>`);
  };
  M[MAT.INLAY] = litEmissive(new THREE.MeshStandardMaterial({ color: 0x2a0b05, metalness: 0.2, roughness: 0.35, emissive: TONE.deny, emissiveIntensity: 1.6 }));
  M[MAT.WALL] = new THREE.MeshPhysicalMaterial({ color: 0x0b0e15, metalness: 0.5, roughness: 0.45, vertexColors: true });
  M[MAT.HOLD] = new THREE.MeshPhysicalMaterial({ color: TONE.hold.clone().multiplyScalar(0.42), metalness: 1, roughness: 0.3, anisotropy: 0.55, anisotropyRotation: Math.PI / 2, vertexColors: true });
  M[MAT.COLLAR] = new THREE.MeshPhysicalMaterial({ color: 0x9aa3b2, metalness: 1, roughness: 0.3, vertexColors: true });

  // the bezel, turned from one profile: the chamber wall and the ledge the glass seats on, the well wall, lip, face,
  // rail seat, outer chamfer, then the outer wall in three stages (a front ring, a turned groove, a deeper skirt), the
  // back shoulder, and the shadowed throat behind the flange where the barrel leaves it
  const { BODY, CHAMFER, WALL, COLLAR } = MAT;
  const B = S.bezel;
  const bezel = new THREE.Mesh(revolve([
    [S.chamber, S.floor, WALL, 0.2], [S.chamber, S.ledge - 0.6, CHAMFER, 0.55], [S.well, S.ledge, WALL, 0.4],
    [S.well, -3, CHAMFER, 0.95], [S.well + 3, 0, BODY, 1], [S.face, 0, CHAMFER, 1],
    [S.face + 1.5, S.seat, BODY, 1], [S.rail + 4, S.seat, CHAMFER, 1], [S.rail + 6, 0, CHAMFER, 1], [B - 1.5, -1.5, BODY, 1],
    [B - 1.5, -4.5, CHAMFER, 0.9], [B + 1.2, -5.2, BODY, 1], [B + 1.2, -7.2, WALL, 0.5], [B - 1, -7.6, WALL, 0.35],
    [B - 1, -8.6, CHAMFER, 0.8], [B + 1.2, -9.2, BODY, 1],
    [B + 1.2, S.back + 1.5, CHAMFER, 1], [B - 0.5, S.back, BODY, 0.75], [BARREL.R + 4, S.back, WALL, 0.35], [BARREL.core, S.back, WALL, 0.25],
  ], 192, 2.2), M);
  spin.add(bezel);

  // the chamber floor: the record engraved in light, 25 units under the face, lit like everything else (brighter on
  // the side the key falls on), under a curved coated glass that seats on the ledge
  const rec = document.createElement('canvas');
  rec.width = rec.height = matchMedia('(max-width: 899px)').matches ? 768 : 1024;
  const rc = rec.getContext('2d');
  const recTex = new THREE.CanvasTexture(rec);
  recTex.colorSpace = THREE.SRGBColorSpace;
  recTex.anisotropy = knurl.anisotropy;
  const recLight = { uC: { value: new THREE.Vector2() }, uR: { value: 1 } };
  const floorMat = new THREE.MeshPhysicalMaterial({ color: 0x03050a, metalness: 0, roughness: 0.3, emissive: 0xffffff, emissiveMap: recTex, emissiveIntensity: 1.45 });
  floorMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, recLight);
    sh.fragmentShader = 'uniform vec2 uC;\nuniform float uR;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance *= 0.45 + 0.75 * clamp(0.5 + 0.5 * dot((-vViewPosition.xy - uC) / uR, vec2(${(KEY.x / Math.hypot(KEY.x, KEY.y)).toFixed(4)}, ${(KEY.y / Math.hypot(KEY.x, KEY.y)).toFixed(4)})), 0.0, 1.0);`);
  };
  const floor = new THREE.Mesh(new THREE.CircleGeometry(S.chamber, 128), floorMat);
  floor.position.z = S.floor + 0.02;
  spin.add(floor);
  // the glass: a shallow dome with an anti-reflective coat (the faint violet and green of a coated lens), nearly clear
  // face on, turning to mirror at the edge, and showing every highlight it catches at its full strength
  const capR = 185, sag = capR - Math.sqrt(capR ** 2 - (S.well - 0.5) ** 2);
  // it reflects the studio only: a light's direct highlight on a dome this smooth is a pin-point, the stray dot the
  // fourth review found, so the glass shows the softbox and the long strip as one broad curved reflection instead
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a1222, metalness: 0, roughness: 0.08, envMapIntensity: 1.5, specularIntensity: 1,
    iridescence: 0.3, iridescenceIOR: 1.32, iridescenceThicknessRange: [260, 420], transparent: true, depthWrite: false,
  });
  glassMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  reflectedLight.directSpecular = vec3(0.0);`).replace('#include <opaque_fragment>', `#include <opaque_fragment>
  float fres = mix(0.05, 0.55, pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0));
  gl_FragColor.a = clamp(max(fres, max(max(gl_FragColor.r, gl_FragColor.g), gl_FragColor.b)), 0.0, 0.95);`);
  };
  const glass = new THREE.Mesh(new THREE.SphereGeometry(capR, 128, 12, 0, TAU, 0, Math.asin((S.well - 0.5) / capR)), glassMat);
  glass.geometry.rotateX(Math.PI / 2);
  glass.position.z = S.ledge + sag - capR; // the rim sits on the ledge; the crown stands proud of the face, as a front element does
  spin.add(glass);
  // the meniscus: where the glass meets its seat, a thin bright edge catches the light all the way round
  const meniscus = new THREE.Mesh(new THREE.TorusGeometry(S.well - 0.6, 0.42, 10, 192), new THREE.MeshPhysicalMaterial({ color: 0x0c1424, metalness: 0, roughness: 0.06, envMapIntensity: 2.2, specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0.05 }));
  meniscus.position.z = S.ledge + 0.35;
  spin.add(meniscus);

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
  // the notch: a flat enamel triangle inlaid in the seat, in the gap between the first rule and the last, pointing in
  const notch = new THREE.Mesh(new THREE.CircleGeometry(2.3, 3), new THREE.MeshStandardMaterial({ color: TONE.deny.clone().multiplyScalar(0.45), metalness: 0.2, roughness: 0.4, emissive: 0x000000 }));
  notch.rotation.z = -Math.PI / 2;
  notch.position.set(0, S.rail, S.seat + 0.06);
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

  // requests in flight: beads of light on the face, packed close enough that a trail reads as one stroke
  const MAXM = 48;
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 6),
    new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), MAXM * TRAIL);
  beads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  beads.frustumCulled = false;
  spin.add(beads);
  // each request's head is a solid bead in its tone: added light washes to white over bright steel, so only the tail glows
  const heads = new THREE.InstancedMesh(beads.geometry, new THREE.MeshBasicMaterial({ toneMapped: false }), MAXM);
  heads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  heads.frustumCulled = false;
  spin.add(heads);
  // the halt: a ring of light round a head that has reached its rule, bright as the answer lands, then steady while the
  // request stays there (a refusal stays, lodged in the accent)
  const halos = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.11, 6, 40),
    new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), MAXM);
  halos.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  halos.frustumCulled = false;
  spin.add(halos);
  const bc = new THREE.Color(), c2 = new THREE.Color();

  // the barrel, in the zones of a lens barrel, on a dark core. The grip is one knurled skin that is the record: each
  // entry owns a slot along it, newest at the bezel, and each refusal stands in its slot as a proud collar with an
  // accent inlay (barrelPlan). Behind it the scale stage steps down and carries a recessed channel with one
  // paint-filled mark per entry in its answer's tone, lit like the metal round it; behind that the rear mount steps
  // down again to a flange and three bayonet tabs. Rebuilt when the record changes; placed every frame, so the stages
  // can part on the threaded sleeve inside them and turn.
  const barrel = new THREE.Group();
  spin.add(barrel);
  const core = new THREE.Mesh(revolve([[BARREL.core, 0, WALL, 0.22], [BARREL.core, -1, WALL, 0.22]], 128, 4), M);
  const grip = new THREE.Group();
  const GRIP = BARREL.grip;
  grip.add(
    new THREE.Mesh(gripGeometry(R1, GRIP - 2.4, PITCH, matchMedia('(max-width: 899px)').matches), M),
    new THREE.Mesh(revolve([[FLOOR_IN, 0, BODY, 0.4], [R1 - 1.3, 0, CHAMFER, 0.8], [R1, -1.2, CHAMFER, 0.9], [R1 - 0.7, -1.2, BODY, 0.6]], 192, 2.2), M),
    new THREE.Mesh(revolve([[R1 - 0.7, -GRIP + 1.2, CHAMFER, 0.9], [R1, -GRIP + 1.2, CHAMFER, 0.9], [R1 - 1.3, -GRIP, BODY, 0.8], [FLOOR_IN, -GRIP, BODY, 0.4]], 192, 2.2), M),
  );
  grip.children[0].position.z = -1.2;
  // the scale stage: a front land, the channel (its lips chamfered, its walls dark, its floor anodised), a back land
  const f0 = -1.2 - CH.land - 0.7, f1 = f0 - CH.w;
  const scaleStage = new THREE.Mesh(revolve([
    [FLOOR_IN, 0, BODY, 0.4], [R2 - 1.2, 0, CHAMFER, 0.9], [R2, -1.2, BODY, 1], [R2, -1.2 - CH.land, CHAMFER, 0.8],
    [R2 - 0.7, f0, WALL, 0.45], [R2 - CH.depth, f0, BODY, 0.6], [R2 - CH.depth, f1, WALL, 0.45], [R2 - 0.7, f1, CHAMFER, 0.8],
    [R2, f1 - 0.7, BODY, 1], [R2, f1 - 0.7 - CH.land, CHAMFER, 0.9], [R2 - 1.2, -L2, BODY, 0.5], [FLOOR_IN, -L2, BODY, 0.4],
  ], 192, 2.2), M);
  // the rear mount: a satin ring, a bright flange, the bayonet ring and its machined back face, then the dark throat
  const mount = new THREE.Group();
  mount.add(new THREE.Mesh(revolve([
    [FLOOR_IN - 2, 0, BODY, 0.4], [R3 - 1, 0, CHAMFER, 0.9], [R3, -1, BODY, 1], [R3, -13, CHAMFER, 0.85], [R3 + 4.5, -13, COLLAR, 1],
    [R3 + 4.5, -16.5, BODY, 0.8], [R3 + 1.5, -16.5, BODY, 0.7], [R3 + 1.5, -L3, CHAMFER, 0.9], [R3 - 6, -L3, WALL, 0.4],
    [R3 - 6, -L3 + 3, WALL, 0.25], [40, -L3 + 3, WALL, 0.2],
  ], 192, 2.2), M));
  // three bayonet tabs, standing off the mount ring where a lens locks into its body
  const tabGeo = new THREE.BoxGeometry(2.4, 15, 4);
  tabGeo.clearGroups(); tabGeo.addGroup(0, tabGeo.index.count, MAT.CHAMFER);
  tabGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Array(tabGeo.attributes.position.count * 3).fill(0.9), 3));
  for (let i = 0; i < 3; i++) {
    const t = (i / 3) * TAU + 0.4, tab = new THREE.Mesh(tabGeo, M);
    tab.position.set((R3 + 2.6) * Math.cos(t), (R3 + 2.6) * Math.sin(t), -20.2); tab.rotation.z = t;
    mount.add(tab);
  }
  // the threaded sleeve the stages turn on: it rides with the mount, its back end inside the mount and its front end
  // inside the grip however far the stages part, so it is hidden while the barrel is closed and its lands show only in
  // the gaps once it parts
  const thread = [];
  for (let z = 0; z > -SLEEVE; z -= 2.4) thread.push([76.2, z, BODY, 0.35], [78, z - 0.9, CHAMFER, 0.7], [78, z - 1.4, BODY, 0.55]);
  const sleeve = new THREE.Mesh(revolve(thread, 160, 2.2), M);
  // the collars, one instanced ring per refusal, and the scale's marks: small paint fills, lit like the metal
  const collarMesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), M, 64);
  collarMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  collarMesh.frustumCulled = false;
  const paint = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0, roughness: 0.55 });
  const scaleMarks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), paint, 256);
  scaleMarks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scaleMarks.frustumCulled = false;
  barrel.add(core, grip, collarMesh, scaleStage, sleeve, mount, scaleMarks);
  let collarW = 0;
  let barrelDirty = true, builtAt = 0, plan = { bands: [], collars: [], marks: [], length: 0 };
  const lines = []; // one per signed entry, index = seq - 1
  const MARK = { allow: TONE.ink, hold: TONE.hold, deny: TONE.deny };
  const buildBarrel = () => {
    plan = barrelPlan(lines);
    const cw = plan.collars.length ? plan.collars[0].cw : 0;
    if (plan.collars.length && Math.abs(cw - collarW) > 1e-4) {
      collarMesh.geometry.dispose();
      collarMesh.geometry = revolve(collarProfile(cw), 128, PITCH);
      collarW = cw;
    }
    collarMesh.count = Math.min(64, plan.collars.length);
    const shown = plan.marks.slice(-256);
    shown.forEach((m, i) => scaleMarks.setColorAt(i, MARK[m.kind]));
    scaleMarks.count = shown.length;
    if (scaleMarks.instanceColor) scaleMarks.instanceColor.needsUpdate = true;
    barrelDirty = false; builtAt = performance.now();
  };
  // A, from 0 to 1 as the barrel turns: the scale stage and the rear mount part from the grip on the sleeve and turn,
  // each further than the one before, the collars step out, and the scale's marks, an index line at rest, wind round
  // the channel into a helix, the newest turned furthest
  let A = 0, barrelEnd = S.back - GRIP - L2 - L3;
  const placeBarrel = () => {
    const z0 = S.back, zS = z0 - GRIP - 1.2 - A * PART[0], zM = zS - L2 - 1.2 - A * PART[1];
    grip.position.z = z0; grip.rotation.z = A * TURN.grip;
    scaleStage.position.z = zS; scaleStage.rotation.z = A * TURN.scale;
    mount.position.z = zM; mount.rotation.z = A * TURN.mount;
    sleeve.position.z = zM - L3 + 4 + SLEEVE; sleeve.rotation.z = A * TURN.mount;
    barrelEnd = zM - L3;
    core.position.z = z0; core.scale.set(0.84, 0.84, Math.max(1, z0 - barrelEnd + 4));
    plan.collars.slice(0, 64).forEach((c, i) => {
      const r = 1 + A * 0.06;
      o.position.set(0, 0, z0 + c.z - (c.w - c.cw) / 2); o.rotation.set(0, 0, A * TURN.grip); o.scale.set(r, r, 1); o.updateMatrix();
      collarMesh.setMatrixAt(i, o.matrix);
    });
    collarMesh.instanceMatrix.needsUpdate = true;
    const n = scaleMarks.count, rad = R2 - CH.depth + 0.12, step = (CH.w - 2.4) / Math.max(1, n - 1), axial = Math.min(1.4, Math.max(0.25, step * 0.7));
    // the index line runs on the flank that faces the reader, wherever the turn has left it, and the helix winds
    // out from it as the stages turn
    v3.copy(camera.position); spin.worldToLocal(v3);
    const base = Math.atan2(v3.y, v3.x) - A * TURN.helix * 0.5;
    for (let i = 0; i < n; i++) {
      const u = n > 1 ? i / (n - 1) : 1, t = base + A * TURN.helix * u;
      o.position.set(rad * Math.cos(t), rad * Math.sin(t), zS + f1 + 1.2 + u * (CH.w - 2.4));
      o.rotation.set(0, 0, t); o.scale.set(0.6, 5, axial); o.updateMatrix();
      scaleMarks.setMatrixAt(i, o.matrix);
    }
    scaleMarks.instanceMatrix.needsUpdate = true;
  };

  // the record, drawn into the well floor's texture
  const scan = { at: -1, broken: -1 };
  const drawRecord = () => {
    const R = rec.width / 2, sc = R / S.chamber;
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
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  };

  // the pose: tilt, recede and extrude from the first pixel of scroll, fast at first and settling, so the turn starts
  // as the headline leaves; then the rings part as the barrel turns. It never leaves to the side: it rides up with the
  // page as the console rises over the lower half of the screen, so no screen stands empty between them.
  // Then, from 670 px, the barrel lifts and recedes as the console rises under it, so the two hand over without a gap.
  const view = { p: 0 };
  let E = 0, angled = false;
  const pose = (p) => {
    E = 1 - (1 - clamp01(p / 0.5)) ** 4; // out-quart: the first 30 px of scroll already tilt the face a fifth of the way
    A = smooth((p - 0.36) / 0.42);
    const H = smooth((p - 0.62) / 0.38), r0 = phone || angled ? REST34 : REST;
    rig.rotation.set(lerp(r0.rx, phone ? 1.0 : 0.98, E) + H * 0.08 - A * 0.16, lerp(r0.ry, phone ? -0.34 : -0.56, E) - H * 0.1 - A * 0.42, 0);
    spin.rotation.z = p * 1.5 * Math.PI;
    rig.position.set(phone ? 0 : lerp(0, -95, E) - H * 20, lerp(0, phone ? -30 : -100, E) + H * (phone ? 40 : 30), lerp(0, phone ? -190 : -250, E) - H * (phone ? 160 : 240));
    barrel.scale.z = lerp(r0.stub || 0.012, 1, E);
    barrel.visible = E > 0.0005 || !!r0.stub;
  };

  // the labels: an HTML list over the ring. Each name follows the object: its rule's place on the bezel's outer rim
  // is projected to the screen every frame, and the name stands out along that direction past the whole silhouette
  // (both rims of the bezel, and the barrel behind it) by a clearance, so a name never sits on the metal however the
  // ring is turned. On a phone the names are numbered badges round the same silhouette.
  const tags = labelList ? [...labelList.querySelectorAll('li')] : [];
  const v3 = new THREE.Vector3();
  const RIM = S.bezel + 1.2, LBL = { h: 18, badge: 13, clear: 12, clearPhone: 5 };
  const toScreen = (x, y, z) => { v3.set(x, y, z); spin.localToWorld(v3); v3.project(camera); return [(v3.x + 1) / 2 * W, (1 - v3.y) / 2 * H]; };
  const silhouette = () => {
    const out = [], zs = barrel.scale.z, back = (S.back - GRIP) * zs, end = barrelEnd * zs;
    for (let i = 0; i < 48; i++) {
      const t = (i / 48) * TAU, c = Math.cos(t), s = Math.sin(t);
      out.push(toScreen(RIM * c, RIM * s, S.seat), toScreen(RIM * c, RIM * s, S.back));
      if (barrel.visible) out.push(toScreen((R1 + 3) * c, (R1 + 3) * s, back), toScreen((R3 + 5) * c, (R3 + 5) * s, end));
    }
    return out;
  };
  // where label i stands, in page pixels, and on which side of its point the name runs
  const placeAt = (hull, i) => {
    const t = -(TOP + (i + 0.5) * (TAU / RULES.length));
    const [cx, cy] = toScreen(0, 0, 0), [px, py] = toScreen(RIM * Math.cos(t), RIM * Math.sin(t), 0);
    let dx = px - cx, dy = py - cy;
    const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    let reach = 0;
    for (const [hx, hy] of hull) reach = Math.max(reach, (hx - cx) * dx + (hy - cy) * dy);
    // a name runs away from the ring on the side its direction points to, so only its half height reaches back
    // towards the ring; a badge is centred on its point and reaches back its radius
    const side = dx >= 0 ? 'start' : 'end';
    const back = phone ? LBL.badge : (LBL.h / 2) * Math.abs(dy);
    const d = reach + (phone ? LBL.clearPhone : LBL.clear) + back;
    return [cx + dx * d, cy + dy * d, side];
  };
  const placeLabels = (fade) => {
    if (!labelList) return;
    const st = stage.getBoundingClientRect();
    const shift = Math.min(Math.max(-st.top, 0), Math.max(0, st.height - H));
    labelList.style.translate = `-50% calc(-50% + ${shift.toFixed(1)}px)`;
    labelList.style.opacity = String(fade);
    labelList.style.visibility = fade < 0.02 ? 'hidden' : 'visible';
    if (fade < 0.02) return;
    const hull = silhouette();
    tags.forEach((li, i) => {
      const [x, y, side] = placeAt(hull, i);
      li.style.left = `${(x - sL).toFixed(1)}px`; li.style.top = `${(y - sT).toFixed(1)}px`;
      if (!phone && li.dataset.side !== side) li.dataset.side = side;
    });
  };

  // the readout: the newest entry, its answer, the rule that gave it and the start of its hash. On a phone, where the
  // names around the ring are numbered badges, the badge of that rule lights with it. It holds still while the page
  // scrolls: an entry that lands mid-scroll is shown once the scroll has rested for a moment
  const ro = Object.fromEntries(['seq', 'answer', 'tick', 'rule', 'hash'].map((n) => [n, readout?.querySelector(`[data-ro-${n}]`)]));
  let scrolledAt = -1e9, pending = null;
  addEventListener('scroll', () => { scrolledAt = performance.now(); }, { passive: true });
  const say = (e) => {
    if (performance.now() - scrolledAt < 300) { pending = e; return; }
    pending = null;
    const ri = ruleAt(e.rule);
    tags.forEach((li, i) => li.toggleAttribute('data-on', i === ri));
    if (!ro.seq) return;
    ro.seq.textContent = String(e.seq);
    if (ro.tick) ro.tick.textContent = ri >= 0 ? String(ri + 1) : '';
    ro.answer.textContent = LABELS[e.decision] || e.decision;
    ro.answer.dataset.tone = tone(e.decision);
    // the default deny has no label on the ring, so the readout names it in words, beside the notch's own wedge
    const notch = e.rule === 'default-deny';
    ro.rule.textContent = notch ? readout.dataset.notch : e.rule;
    ro.rule.toggleAttribute('data-notch', notch);
    ro.hash.textContent = e.hash.slice(0, phone ? 8 : 16); // a phone shows the short hash, whole
  };

  // a new entry, from the ring or from the console: its line grows from the centre, the record re-centres, the dial
  // re-sets to its hash, rippling out from the rule that decided it, and the barrel gains its slot and its mark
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
  // each request runs in round the rail to its rule and halts there for a beat while its tail draws in and a ring
  // marks the answer: a refusal stays in the accent, a hold waits and fades, an allowed request then passes into the well
  const launch = (delay = 0, req = REQUESTS[next++ % REQUESTS.length]) => {
    const v = decide(req);
    const ri = ruleAt(v.rule), tn = tone(v.decision);
    const mk = { ang: angleOf(v.rule), row: 0, s: 0, tail: 1, alpha: 1, halo: 0, state: 'ink', lodged: false };
    marks.push(mk); flying++;
    mk.anim = animate(mk, { s: 1, duration: 1500, delay, ease: 'inOutSine', onComplete: async () => {
      const e = await gate.ask(req);
      flying--;
      animate(segs[ri < 0 ? RULES.length : ri], { flare: [1, 0], duration: 1400, ease: 'outExpo' });
      mk.state = tn === 'deny' ? 'deny' : tn === 'hold' ? 'hold' : 'ink';
      if (tn === 'deny') lodge(mk);
      mk.anim = animate(mk, { tail: 0, halo: [1, 0.35], duration: 650, ease: 'outQuad', onComplete: () => {
        if (tn === 'deny') return;
        if (tn === 'hold') { mk.anim = animate(mk, { alpha: 0, duration: 800, delay: 1900, ease: 'inQuad', onComplete: () => drop(mk) }); return; }
        mk.row = rowY(e.seq - 1, lines.length);
        mk.halo = 0;
        mk.anim = animate(mk, { s: 2, tail: [0, 0.6], duration: 650, ease: 'inQuad', onComplete: () => { mk.alpha = 0; drop(mk); } });
      } });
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
    // a rewrite stops the feed and marks nothing: until the record is checked nobody knows where it breaks, and a
    // change after a check withdraws that check's finding, as the console does
    if (type === 'tamper' || type === 'restore') {
      locked = d.edits > 0;
      if (lines.some((L) => L.broken)) { for (const L of lines) L.broken = false; barrelDirty = true; recDirty = true; }
    }
    if (type === 'check') {
      for (const L of lines) L.broken = false;
      const L = d ? lines[d.seq - 1] : null;
      if (L) { L.broken = true; animate(L, { flash: [0.6, 0], duration: 1200 }); }
      barrelDirty = true; recDirty = true;
    }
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
  const gateEl = stage.nextElementSibling;
  let opacity = 1;
  const frame = () => {
    // the pose runs over the first part of the pin; on a wide screen the pin then holds the open barrel for 30% of a
    // screen while the console rises under it, so the console stands whole under the band when the pin lets go
    const st = stage.getBoundingClientRect(), pr = clamp01(-st.top / Math.max(1, st.height - H - (phone ? 0 : HOLD * H)));
    // seeked from the stage's own position on every frame: anime's scroll observer let a jump (a link, a key, a
    // restored scroll) leave the pose where the last small scroll put it, so the timeline has no observer at all
    if (Math.abs(pr - view.p) > 0.0005) tl.seek(pr * 1000);
    // the drawing clears as the console comes up under it, so the barrel is gone before the console reaches the band
    // and never shows round it; a cleared drawing is not drawn
    const gy = gateEl ? gateEl.getBoundingClientRect().top : Infinity;
    const clear = phone ? clamp01((gy - 0.12 * H) / (0.3 * H)) : clamp01((gy - 0.1 * H) / (0.45 * H));
    if (clear !== opacity) { opacity = clear; canvas.style.opacity = String(clear); }
    if (clear < 0.01) return;
    if (pending && performance.now() - scrolledAt > 300) say(pending);
    pose(view.p);
    scene.updateMatrixWorld();
    if (barrelDirty && (E > 0.0005 || performance.now() - builtAt > 1200)) buildBarrel();
    if (barrel.visible) placeBarrel();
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
    const fade = 1 - clamp01(view.p / 0.04), hs = phone ? 1.5 : 1;
    let n = 0, h = 0, g = 0;
    if (fade > 0) for (const mk of marks) {
      bc.copy(mk.state === 'deny' ? TONE.deny : mk.state === 'hold' ? TONE.hold : TONE.ink);
      // the tail shortens as it draws in, its beads keep their spacing, so a halted request is a clean bead and ring
      const len = Math.round(TRAIL * Math.min(1, mk.tail));
      for (let j = 0; j <= len && n < MAXM * TRAIL; j++) {
        const s = mk.s - j * STEP;
        if (s < 0) break;
        const [x, y] = spiral(mk.ang, mk.row, s);
        const z = s <= 1 ? S.seat + S.tube * 2 + 1 : lerp(S.seat + S.tube * 2 + 1, S.floor + 1, smooth((s - 1.24) / 0.5)); // drops once inside the well
        o.position.set(x, -y, z); o.rotation.set(0, 0, 0);
        if (j === 0) {
          // the head fades by shrinking, so it keeps its true tone to the end
          if (h >= MAXM) continue;
          o.scale.setScalar((mk.lodged ? 2.0 : 2.2) * hs * mk.alpha * fade); o.updateMatrix();
          heads.setMatrixAt(h, o.matrix);
          heads.setColorAt(h++, bc);
          if (mk.halo > 0.01 && g < MAXM) {
            o.scale.setScalar(4.6 * hs); o.updateMatrix();
            halos.setMatrixAt(g, o.matrix);
            halos.setColorAt(g++, c2.copy(bc).multiplyScalar(mk.halo * mk.alpha * fade));
          }
          continue;
        }
        o.scale.setScalar(Math.max(0.4, 1.5 - j * 0.0075) * hs); o.updateMatrix();
        beads.setMatrixAt(n, o.matrix);
        // neighbouring beads overlap, and added light stacked at full strength sums to white, so each is dimmed
        beads.setColorAt(n++, c2.copy(bc).multiplyScalar(mk.alpha * fade * (1 - j / (TRAIL + 1)) ** 1.3 * 0.55));
      }
    }
    beads.count = n;
    heads.count = h;
    halos.count = g;
    for (const m of [beads, heads, halos]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    placeLabels(1 - smooth(view.p / 0.08));
    // the record's light falls off from the side the key comes from: its centre on screen, in the camera's space
    floor.updateWorldMatrix(true, false);
    v3.setFromMatrixPosition(floor.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    recLight.uC.value.set(v3.x, v3.y); recLight.uR.value = S.chamber;
    renderer.render(scene, camera);
  };

  // the scroll owns the pose: one timeline, seeked from the stage's position every frame, so every frame of it reverses
  // exactly
  const tl = createTimeline({ defaults: { ease: 'linear' }, autoplay: false });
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
    for (const m of [...M, floorMat, glassMat, tickMesh.material, paint, meniscus.material, beads.material, heads.material, halos.material, ...arcs.map((a) => a.material)]) m.dispose();
    for (const t of [knurl, grain, recTex, env]) t.dispose();
    pmrem.dispose(); renderer.dispose();
  }, { once: true });

  // review hooks: the resting frame as a poster, and where each label sits over it, as shares of the poster's box
  // with tq set, both draw the three-quarter rest the phone and the reduced-motion still show
  const poster = (type = 'image/webp', q = 0.92, tq = false) => {
    angled = tq; barrelDirty = true;
    frame();
    const d = renderer.getPixelRatio(), out = document.createElement('canvas');
    out.width = Math.round(sW * d); out.height = Math.round(sW * d);
    out.getContext('2d').drawImage(canvas, sL * d, sT * d, sW * d, sW * d, 0, 0, out.width, out.height);
    angled = false;
    return out.toDataURL(type, q);
  };
  const anchors = (tq = false) => {
    angled = tq; pose(view.p); placeBarrel(); scene.updateMatrixWorld(); angled = false;
    const hull = silhouette();
    const a = tags.map((_, i) => { const [x, y, side] = placeAt(hull, i); return [((x - sL) / sW) * 100, ((y - sT) / sW) * 100, side]; });
    pose(view.p); scene.updateMatrixWorld();
    return a;
  };
  return { view, poster, anchors, pause: (v = true) => { paused = v; }, busy: () => flying + marks.filter((m) => !m.lodged).length };
}
