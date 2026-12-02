// ring-geometry.js: the ring's numbers, shared by the live canvas (ring.js) and the still that scripts/build-site.mjs
// draws for a page with no JavaScript or with reduced motion. Pure functions of the gate's rules and an entry's hash,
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

// A request on its way in: s from 0 to 1 spirals from outside the ring to its rule; 1 to 2 passes into its row.
export function spiral(ang, row, s) {
  if (s <= 1) {
    const rad = U.arc * (1.5 - 0.5 * s), t = ang - (1 - s) * 1.1 * Math.PI;
    return [rad * Math.cos(t), rad * Math.sin(t)];
  }
  const q = s - 1, rad = U.arc * (1 - q) * 0.98, t = ang + q * 0.7 * Math.PI, w = q * q;
  return [rad * Math.cos(t) * (1 - w), rad * Math.sin(t) * (1 - w) + row * w];
}
