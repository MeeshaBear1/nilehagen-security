// check-ring.mjs: the barrel tells the truth about the record it was built from. A signed record of 64 entries, the
// length the ring signs on its own, with one hold rejected by a person and one allowed entry rewritten by the reader,
// goes through the same plan ring.js draws. It fails when the collars carrying the accent differ from the refused or
// broken entries, when a collar is not proud of the grip with one inlay, when an entry lacks its one mark in the scale
// channel or the mark's tone differs from its answer, or when the slots do not fill the grip. It is shown failing
// first, on two controls: a barrel that collars every entry, the fault the second review found, and a scale that
// drops a mark.
import { REQUESTS, decide, makeSigner, Ledger } from '../assets/gate.js';
import { BARREL, barrelPlan, bandOf, collarProfile, inlays } from '../assets/ring-geometry.js';

const fail = (m) => { console.error('FAIL', m); process.exit(1); };
const L = new Ledger(await makeSigner());
for (let i = 0; i < 64; i++) { const r = REQUESTS[i % REQUESTS.length]; await L.append(r, decide(r), '2026-12-02T00:00:00Z'); }
const held = L.entries.find((e) => e.decision === 'hold');
await L.resolve(held.seq, false, 'you', '2026-12-02T00:00:01Z');
const lines = L.entries.map((e) => ({ seq: e.seq, decision: e.decision, broken: false }));
const allowed = L.entries.find((e) => e.decision === 'allow');
L.tamper(allowed.seq, 'decision', 'deny');
lines[allowed.seq - 1].broken = true;

const refused = new Set(lines.filter((l) => l.broken || l.decision === 'deny' || l.decision === 'rejected').map((l) => l.seq));
const problems = (plan) => {
  const out = [];
  const accent = plan.collars.filter((c) => inlays(collarProfile(c.cw)) > 0);
  if (accent.length !== refused.size || accent.some((c) => !refused.has(c.seq))) out.push(`${accent.length} collars carry the accent, and the record holds ${refused.size} refused or broken entries`);
  for (const c of plan.collars) {
    const pts = collarProfile(c.cw), top = Math.max(...pts.map((p) => p[0]));
    if (!(top > BARREL.R && inlays(pts) === 1)) out.push(`entry ${c.seq}: a collar must stand proud of the grip with one inlay`);
    const slot = plan.bands.find((b) => b.seq === c.seq);
    if (!slot || c.cw > slot.w + 1e-9) out.push(`entry ${c.seq}: its collar leaves its own slot`);
  }
  if (plan.marks.length !== lines.length) out.push(`the scale carries ${plan.marks.length} marks for ${lines.length} entries`);
  for (const l of lines) {
    const m = plan.marks.filter((x) => x.seq === l.seq);
    if (m.length !== 1 || m[0].kind !== bandOf(l)) out.push(`entry ${l.seq}: ${m.length} marks in the scale, tone ${m[0]?.kind}, answer ${bandOf(l)}`);
  }
  if (Math.abs(plan.length - BARREL.grip) > 1e-6) out.push(`the slots fill ${plan.length.toFixed(2)} of the grip's ${BARREL.grip}`);
  return out;
};

const plan = barrelPlan(lines);
const everyCollar = { ...plan, collars: plan.bands.map((b) => ({ ...b, cw: b.w })) };
const dropped = { ...plan, marks: plan.marks.slice(1) };
if (!problems(everyCollar).length) fail('the control, a barrel with a collar on every entry, was not caught');
if (!problems(dropped).length) fail('the control, a scale missing one mark, was not caught');
const found = problems(plan);
if (found.length) fail(found.join('; '));
console.log(`PASS ${lines.length} entries, ${refused.size} refused or broken, ${plan.collars.length} accent collars, ${plan.marks.length} scale marks in their tones; both controls were caught`);
