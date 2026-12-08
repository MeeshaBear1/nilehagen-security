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

// A request's trail: TRAIL beads behind its head, STEP apart in s, close enough to overlap into one stroke of light.
export const TRAIL = 150, STEP = 0.003;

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

// The barrel: the record laid along a lens barrel, newest at the bezel. Its zones are those of a lens: one wide knurled
// grip, a recessed scale channel, and a rear mount. Each signed entry owns a slot along the grip. A refusal, or an entry
// the reader rewrote and the check broke at, is a proud collar standing in its slot with an accent inlay; allowed and
// held work leave the knurl whole. Every entry, whatever its answer, has one paint-filled mark in the scale channel in
// its answer's tone. ring.js draws the barrel from these functions and scripts/check-ring.mjs checks them against a
// signed record, so the barrel cannot show an accent the record does not hold.
export const MAT = { BODY: 0, CHAMFER: 1, KNURL: 2, INLAY: 3, WALL: 4, HOLD: 5, COLLAR: 6 };
export const BARREL = { R: 94, core: 80, grip: 118 };
export const bandOf = (e) => (e.broken || tone(e.decision) === 'deny' ? 'deny' : tone(e.decision) === 'hold' ? 'hold' : 'allow');
const WEIGHT = { allow: 1.35, hold: 1, deny: 0.95 };

export function barrelPlan(entries, len = BARREL.grip) {
  const kinds = entries.map(bandOf);
  const unit = len / Math.max(1, kinds.reduce((s, k) => s + WEIGHT[k], 0));
  const bands = [];
  let z = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    const w = unit * WEIGHT[kinds[i]];
    bands.push({ seq: entries[i].seq, kind: kinds[i], z, w });
    z -= w;
  }
  // the collars: refusals only, each a narrow ring centred in its own slot, so the grip still reads as one band
  const collars = bands.filter((b) => b.kind === 'deny').map((b) => ({ ...b, cw: Math.min(b.w * 0.9, 4) }));
  // the scale: one mark per entry, oldest first, in its answer's tone
  const marks = entries.map((e, i) => ({ seq: e.seq, kind: kinds[i] }));
  return { unit, bands, collars, marks, length: -z };
}

// A collar as a profile of [radius, z, material, ambient occlusion] points from z 0 back to -w. It stands on its own
// walls, which run down into the grip, so it can lift as the barrel turns without opening a hole at its foot.
export function collarProfile(w, R = BARREL.R) {
  const { BODY, CHAMFER, INLAY, COLLAR } = MAT;
  const D = R - 8, c = Math.min(0.8, w * 0.15);
  return [
    [D, 0, BODY, 0.3], [R + 0.9, 0, CHAMFER, 0.55], [R + 2, -c, COLLAR, 1], [R + 2, -w * 0.3, INLAY, 1],
    [R + 2, -w * 0.7, COLLAR, 1], [R + 2, -w + c, CHAMFER, 1], [R + 0.9, -w, BODY, 0.55], [D, -w, BODY, 0.3],
  ];
}

// The accent a profile carries: the number of its edges cut in the inlay
export const inlays = (pts) => pts.slice(0, -1).filter((p) => p[2] === MAT.INLAY).length;
