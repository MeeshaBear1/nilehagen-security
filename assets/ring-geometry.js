// ring-geometry.js: the ring's numbers, shared by the live canvas (ring.js), the labels scripts/build-site.mjs places
// over the poster, and the barrel check (scripts/check-ring.mjs). Pure functions of the gate's rules and an entry's hash,
// so the still and the live ring are the same drawing. Units: the ring of rules has a radius of 100.
import { RULES } from './gate.js';

export const TAU = Math.PI * 2;
export const SEG = TAU / RULES.length;
export const GAP = 0.04;
export const TOP = -Math.PI / 2; // twelve o'clock: the notch where a request no rule names is refused
export const U = { arc: 100, plate: 104, tick: 83, disc: 78, stack: 68, row: 3.6, fill: 118, view: 132 };
export const CAP = 64; // the ring signs no more than this many entries on its own; the reader can add more below

export const ruleAt = (id) => RULES.findIndex((r) => r.id === id);
export const angleOf = (id) => { const i = ruleAt(id); return i < 0 ? TOP : TOP + (i + 0.5) * SEG; };
export const arcSpan = (i) => [TOP + i * SEG + GAP / 2, TOP + (i + 1) * SEG - GAP / 2];
export const bitsOf = (hash) => [...hash].flatMap((c) => { const n = parseInt(c, 16); return [(n >> 3) & 1, (n >> 2) & 1, (n >> 1) & 1, n & 1]; });
// the record fills the stack as it grows: a few entries stand apart, a full record packs to the reference's density
export const rowY = (i, n) => (i - (n - 1) / 2) * Math.min(U.row, U.fill / Math.max(1, n));

// The colour family of an answer: refusals take the accent, holds the hold tone, allowed work the ink.
export const tone = (decision) => ({ deny: 'deny', rejected: 'deny', hold: 'hold', approved: 'allow' }[decision] || 'ink');

// One entry's line: the chord of the stack disc at its row, scaled by hash digits 17 and 18, cut into sixteen dashes
// by digits 1 to 16 (a digit under 2 leaves a gap). Two entries never draw the same line.
export function dashes(hash, y) {
  const chord = 2 * Math.sqrt(Math.max(0, U.stack ** 2 - y * y));
  const len = chord * (0.46 + 0.54 * (parseInt(hash.slice(16, 18), 16) / 255));
  const out = [];
  for (let k = 0; k < 16; k++) if (parseInt(hash[k], 16) >= 2) out.push([-len / 2 + (k / 16) * len, -len / 2 + ((k + 0.9) / 16) * len]);
  return out;
}

// A request's trail: TRAIL dots behind its head, STEP apart in s, the head RAD units across.
export const TRAIL = 22, STEP = 0.022, RAD = 1.3;
export const dot = (j) => Math.max(0.5, RAD - j * 0.035);

// A request on its way in: s from 0 to 1 runs round the outside of the rail, inside the ring of names, and settles into
// its rule, so a light never crosses a label; 1 to 2 passes into its row.
export function spiral(ang, row, s) {
  if (s <= 1) {
    const rad = U.arc * (1.12 - 0.12 * s * s), t = ang - (1 - s) * 1.1 * Math.PI;
    return [rad * Math.cos(t), rad * Math.sin(t)];
  }
  const q = s - 1, rad = U.arc * (1 - q) * 0.98, t = ang + q * 0.7 * Math.PI, w = q * q;
  return [rad * Math.cos(t) * (1 - w), rad * Math.sin(t) * (1 - w) + row * w];
}

// The barrel: one ring per signed entry, newest at the bezel. An allowed entry is a flush knurled band, a held one a
// band sunk below the body in the hold tone, and a refusal, or an entry the reader rewrote, a proud collar carrying an
// accent inlay. ring.js builds the live barrel from these two functions and scripts/check-ring.mjs checks them against
// a signed record, so the barrel cannot show an accent the record does not hold.
export const MAT = { BODY: 0, CHAMFER: 1, KNURL: 2, INLAY: 3, WALL: 4, HOLD: 5, COLLAR: 6 };
export const BARREL = { R: 94, core: 80, len: 210 };
export const bandOf = (e) => (e.broken || tone(e.decision) === 'deny' ? 'deny' : tone(e.decision) === 'hold' ? 'hold' : 'allow');
const WEIGHT = { allow: 1.35, hold: 1, deny: 0.95 };

export function barrelPlan(entries, len = BARREL.len) {
  const kinds = entries.map(bandOf);
  const unit = len / Math.max(1, kinds.reduce((s, k) => s + WEIGHT[k], 0));
  const bands = [];
  let z = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    const w = unit * WEIGHT[kinds[i]];
    bands.push({ seq: entries[i].seq, kind: kinds[i], z, w });
    z -= w;
  }
  return { unit, bands, length: -z };
}

// One band as a profile of [radius, z, material, ambient occlusion] points from z 0 back to -w. Each band stands on
// its own walls, which run down into the core, so bands can part and collars lift without opening a hole at the foot.
export function bandProfile(kind, w, R = BARREL.R) {
  const { BODY, CHAMFER, KNURL, INLAY, HOLD, COLLAR } = MAT;
  const D = BARREL.core - 3, g = Math.min(0.45, w * 0.07), c = Math.min(1.1, w * 0.15);
  if (kind === 'deny') return [
    [D, -g, BODY, 0.3], [R + 1.4, -g, CHAMFER, 0.55], [R + 3, -g - c, COLLAR, 1], [R + 3, -w * 0.36, INLAY, 1],
    [R + 3, -w * 0.64, COLLAR, 1], [R + 3, -w + g + c, CHAMFER, 1], [R + 1.4, -w + g, BODY, 0.55], [D, -w + g, BODY, 0.3],
  ];
  if (kind === 'hold') return [
    [D, -g, BODY, 0.3], [R - 3.2, -g, HOLD, 0.5], [R - 3.2, -w / 2, HOLD, 0.85], [R - 3.2, -w + g, BODY, 0.5], [D, -w + g, BODY, 0.3],
  ];
  return [
    [D, -g, BODY, 0.3], [R - 1.3, -g, CHAMFER, 0.55], [R, -g - c, KNURL, 0.9], [R, -w + g + c, CHAMFER, 0.9], [R - 1.3, -w + g, BODY, 0.55], [D, -w + g, BODY, 0.3],
  ];
}

// The accent a profile carries: the number of its edges cut in the inlay
export const inlays = (pts) => pts.slice(0, -1).filter((p) => p[2] === MAT.INLAY).length;
