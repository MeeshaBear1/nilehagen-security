// check-ring.mjs: the barrel tells the truth about the record it was built from. A signed record of 64 entries, the
// length the ring signs on its own, with one hold rejected by a person and one allowed entry rewritten by the reader,
// goes through the same plan and profiles ring.js draws. The check fails when the count of collars carrying the accent
// differs from the count of refused or broken entries, or when a band's shape does not match its answer. It is shown
// failing first, on a barrel that puts the accent on every band, the fault the second review found.
import { REQUESTS, decide, makeSigner, Ledger } from '../assets/gate.js';
import { BARREL, barrelPlan, bandProfile, inlays } from '../assets/ring-geometry.js';

const fail = (m) => { console.error('FAIL', m); process.exit(1); };
const L = new Ledger(await makeSigner());
for (let i = 0; i < 64; i++) { const r = REQUESTS[i % REQUESTS.length]; await L.append(r, decide(r), '2026-12-02T00:00:00Z'); }
const held = L.entries.find((e) => e.decision === 'hold');
await L.resolve(held.seq, false, 'you', '2026-12-02T00:00:01Z');
const lines = L.entries.map((e) => ({ seq: e.seq, decision: e.decision, broken: false }));
const allowed = L.entries.find((e) => e.decision === 'allow');
L.tamper(allowed.seq, 'decision', 'deny');
lines[allowed.seq - 1].broken = true;

const refused = lines.filter((l) => l.broken || l.decision === 'deny' || l.decision === 'rejected').length;
const accent = (plan) => plan.bands.filter((b) => inlays(bandProfile(b.kind, b.w)) > 0).length;

const plan = barrelPlan(lines);
const control = { bands: plan.bands.map((b) => ({ ...b, kind: 'deny' })) };
if (accent(control) === refused) fail('the control, a barrel with the accent on every band, was not caught');
if (plan.bands.length !== lines.length) fail(`the barrel has ${plan.bands.length} bands for ${lines.length} entries`);
if (accent(plan) !== refused) fail(`${accent(plan)} collars carry the accent, and the record holds ${refused} refused or broken entries`);
for (const b of plan.bands) {
  const pts = bandProfile(b.kind, b.w), top = Math.max(...pts.map((p) => p[0])), n = inlays(pts);
  if (b.kind === 'deny' && !(top > BARREL.R && n === 1)) fail(`entry ${b.seq}: a refusal must be a proud collar with one inlay`);
  if (b.kind === 'allow' && !(top === BARREL.R && n === 0)) fail(`entry ${b.seq}: allowed work must be a flush band with no accent`);
  if (b.kind === 'hold' && !(top < BARREL.R && n === 0)) fail(`entry ${b.seq}: a hold must be a sunk band with no accent`);
}
if (Math.abs(plan.length - BARREL.len) > 1e-6) fail(`the bands fill ${plan.length.toFixed(2)} of ${BARREL.len}`);
console.log(`PASS ${lines.length} entries, ${refused} refused or broken, ${accent(plan)} accent collars; the all-accent control was caught`);
