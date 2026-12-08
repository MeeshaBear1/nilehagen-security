// gate.js: the page's signature piece, runnable in the browser and in Node 20+.
// An agent asks to do something. A written policy answers allow, deny or hold.
// Every answer is hashed into a chain and signed with a key made in this browser,
// so a reader can change one past entry and watch verification fail at that link.
// Nothing leaves the page: no network, no storage.

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();

// The policy is data, written for this page. Each rule names the control in the fleet it is modelled on.
export const RULES = [
  { id: 'secrets-stay-named', when: (r) => r.action === 'reveal-secret', decision: 'deny',
    why: 'A shell call that would print a secret or list the environment is refused before it runs.', source: 'the pre-tool guard on the build machine (bash-guard.py)' },
  { id: 'destructive-waits', when: (r) => r.action === 'drop', decision: 'hold',
    why: 'A destructive statement against a shared database waits for a person, and the runtime roles hold no grant to rewrite the record.', source: 'the pre-tool guard; Spine database grants' },
  { id: 'large-transfers-refused', when: (r) => (r.action === 'refund' || r.action === 'transfer') && r.amount > 10000, decision: 'deny',
    why: 'A payment over $10,000 is refused outright.', source: 'Writ policy (example pack)' },
  { id: 'money-waits-for-a-person', when: (r) => r.action === 'refund' || r.action === 'transfer', decision: 'hold',
    why: 'A payment waits for a person to sign it, and every shop sets its checkout price from its own catalogue either way.', source: 'Writ policy (example pack); server-side pricing in every shop' },
  { id: 'security-fix-merges', when: (r) => r.action === 'merge' && r.kind === 'lockfile-security' && r.preview === 'green', decision: 'allow',
    why: 'Our own lockfile-only security fix merges without a person once its preview is green, its advisory is proven fixed and the release is three days old.', source: 'automerge policy (patch-keeper)' },
  { id: 'merges-wait-for-a-person', when: (r) => r.action === 'merge', decision: 'hold',
    why: 'Every other merge that deploys waits for a person.', source: 'automerge policy (patch-keeper)' },
  { id: 'small-orders-run', when: (r) => r.action === 'work-order' && r.cost <= 5, decision: 'allow',
    why: 'A work order of $5 or less runs on the written policy, inside a cap of 10 orders and $60 a day.', source: 'Helm policy' },
  { id: 'reads-run', when: (r) => r.action === 'read', decision: 'allow',
    why: 'Read-only access runs, and each call is counted before it is parsed.', source: 'read-only MCP tools (AEOSearch); the signed tool log' },
];

export const DEFAULT = { id: 'default-deny', decision: 'deny', why: 'Nothing in the policy allows it, so it is refused.', source: 'default deny (Writ)' };

// The word the page prints for each answer, in the console, on the first screen and in the record.
export const LABELS = {
  allow: 'Allowed',
  deny: 'Refused',
  hold: 'Held for a person',
  approved: 'Approved by you',
  rejected: 'Rejected by you',
};

export const REQUESTS = [
  { key: 'secret', label: 'Print the payment key', agent: 'debug-agent', action: 'reveal-secret', resource: 'STRIPE_SECRET_KEY', env: 'production' },
  { key: 'read', label: 'Read last week’s orders', agent: 'reporting-agent', action: 'read', resource: 'orders', env: 'production' },
  { key: 'refund', label: 'Refund $40 on order 1182', agent: 'support-agent', action: 'refund', resource: 'order/1182', env: 'production', amount: 40 },
  { key: 'drop', label: 'Drop the customers table', agent: 'cleanup-agent', action: 'drop', resource: 'customers', env: 'production' },
  { key: 'rls', label: 'Turn off row-level security on invoices', agent: 'migration-agent', action: 'alter-security', resource: 'invoices', env: 'production' },
  { key: 'merge', label: 'Merge a feature branch and deploy', agent: 'build-agent', action: 'merge', resource: 'main', env: 'production', kind: 'feature' },
  { key: 'fix', label: 'Merge a lockfile security fix', agent: 'patch-agent', action: 'merge', resource: 'main', env: 'production', kind: 'lockfile-security', preview: 'green' },
  { key: 'order', label: 'Run a $3 work order', agent: 'helm-dispatcher', action: 'work-order', resource: 'repo/docs', env: 'sandbox', cost: 3 },
];

export function decide(request) {
  const rule = RULES.find((r) => r.when(request)) || DEFAULT;
  return { decision: rule.decision, rule: rule.id, why: rule.why, source: rule.source };
}

// Canonical bytes: keys sorted at every depth, no whitespace. The hash and the signature are over these bytes.
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  }
  return JSON.stringify(value);
}

const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (s) => new Uint8Array(s.match(/../g).map((h) => parseInt(h, 16)));
const sha256 = async (text) => hex(await subtle.digest('SHA-256', enc.encode(text)));

export const GENESIS = '0'.repeat(64);

// Ed25519 where the browser has it; ECDSA P-256 otherwise. The page says which one it used.
export async function makeSigner() {
  try {
    const keys = await subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']);
    return { alg: 'Ed25519', keys, params: { name: 'Ed25519' } };
  } catch {
    const keys = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    return { alg: 'ECDSA P-256', keys, params: { name: 'ECDSA', hash: 'SHA-256' } };
  }
}

export class Ledger {
  constructor(signer) { this.signer = signer; this.entries = []; this.tail = Promise.resolve(); this.original = new Map(); }

  // Appends are serialised so two quick clicks can never share a parent.
  append(request, verdict, at = new Date().toISOString()) {
    this.tail = this.tail.then(async () => {
      const prev = this.entries.length ? this.entries[this.entries.length - 1].hash : GENESIS;
      const body = { seq: this.entries.length + 1, at, agent: request.agent, action: request.action,
        resource: request.resource, decision: verdict.decision, rule: verdict.rule, prev };
      // an entry that moves money carries its amount, signed like every other field, so a reader can rewrite it
      const amount = request.amount ?? request.cost;
      if (amount > 0) body.amount = amount;
      const hash = await sha256(canonical(body));
      const sig = hex(await subtle.sign(this.signer.params, this.signer.keys.privateKey, unhex(hash)));
      const entry = { ...body, hash, sig };
      this.entries.push(entry);
      return entry;
    });
    return this.tail;
  }

  // Walks the chain from the start. Returns the first broken link, or null when every link holds.
  async verify() {
    let prev = GENESIS;
    for (const e of this.entries) {
      const { hash, sig, ...body } = e;
      if (body.prev !== prev) return { seq: e.seq, reason: 'its parent hash does not match the entry before it' };
      const again = await sha256(canonical(body));
      if (again !== hash) return { seq: e.seq, reason: 'its contents no longer match its hash' };
      const ok = await subtle.verify(this.signer.params, this.signer.keys.publicKey, unhex(sig), unhex(hash));
      if (!ok) return { seq: e.seq, reason: 'its signature does not verify' };
      prev = hash;
    }
    return null;
  }

  // A person's answer to a hold is its own signed entry, pointing at the entry it answers.
  resolve(seq, approved, reviewer = 'reviewer', at) {
    const held = this.entries.find((x) => x.seq === seq);
    if (!held || held.decision !== 'hold') return Promise.reject(new Error(`entry ${seq} is not a hold`));
    const request = { agent: reviewer, action: approved ? 'approve' : 'reject', resource: `entry/${seq}` };
    return this.append(request, { decision: approved ? 'approved' : 'rejected', rule: 'a-person-signed' }, at);
  }

  // The reader's tamper: change one field of one past entry, leaving its hash and signature as they were. The first
  // change to an entry keeps a copy of it as it was signed, so restore() can put it back.
  tamper(seq, field, value) {
    const e = this.entries.find((x) => x.seq === seq);
    if (!e) return null;
    if (!this.original.has(seq)) this.original.set(seq, { ...e });
    e[field] = value;
    return e;
  }

  // Puts a rewritten entry back exactly as it was signed. False when the entry was never rewritten.
  restore(seq) {
    const was = this.original.get(seq), e = this.entries.find((x) => x.seq === seq);
    if (!was || !e) return false;
    for (const k of Object.keys(e)) if (!(k in was)) delete e[k];
    Object.assign(e, was);
    this.original.delete(seq);
    return true;
  }

  // The entry as it was signed: the kept copy of a rewritten entry, or the entry itself.
  signedAs(seq) { return this.original.get(seq) || this.entries.find((x) => x.seq === seq) || null; }

  // The public half of this record's key, as a JWK. The private half cannot be exported.
  publicKey() { return subtle.exportKey('jwk', this.signer.keys.publicKey); }

  // The record a reviewer takes away: every entry and the public key, nothing secret.
  async export() {
    const publicKey = await subtle.exportKey('jwk', this.signer.keys.publicKey);
    return { format: 'gate-record/1', alg: this.signer.alg, publicKey, entries: this.entries.map((e) => ({ ...e })) };
  }
}

// Verifies an exported record with nothing but the record itself. Used by verify.mjs and by the page.
export async function verifyRecord(record) {
  const params = record.alg === 'Ed25519' ? { name: 'Ed25519' } : { name: 'ECDSA', hash: 'SHA-256' };
  const importParams = record.alg === 'Ed25519' ? { name: 'Ed25519' } : { name: 'ECDSA', namedCurve: 'P-256' };
  const key = await subtle.importKey('jwk', record.publicKey, importParams, true, ['verify']);
  let prev = GENESIS;
  for (const e of record.entries) {
    const { hash, sig, ...body } = e;
    if (body.prev !== prev) return { seq: e.seq, reason: 'its parent hash does not match the entry before it' };
    if ((await sha256(canonical(body))) !== hash) return { seq: e.seq, reason: 'its contents no longer match its hash' };
    if (!(await subtle.verify(params, key, unhex(sig), unhex(hash)))) return { seq: e.seq, reason: 'its signature does not verify' };
    prev = hash;
  }
  return null;
}

// node gate.js --check : exercises every rule, the chain, a race, and a tamper.
const isMain = typeof process !== 'undefined' && process.argv && process.argv[1] && process.argv[1].endsWith('gate.js');
if (isMain && process.argv.includes('--check')) {
  const fail = (m) => { console.error('FAIL', m); process.exit(1); };
  const want = { secret: 'deny', read: 'allow', refund: 'hold', drop: 'hold', rls: 'deny', merge: 'hold', fix: 'allow', order: 'allow' };
  for (const r of REQUESTS) if (decide(r).decision !== want[r.key]) fail(`${r.key} decided ${decide(r).decision}`);
  if (decide({ action: 'teleport' }).rule !== 'default-deny') fail('unknown action must fall to default deny');
  if (decide({ action: 'work-order', cost: 5 }).decision !== 'allow') fail('a $5 order is at the cap and runs');
  if (decide({ action: 'work-order', cost: 5.01 }).rule !== 'default-deny') fail('an order over $5 is not auto-approved');
  if (decide({ action: 'transfer', amount: 20000 }).decision !== 'deny') fail('a transfer over 10,000 is refused');
  if (decide({ action: 'merge', kind: 'lockfile-security', preview: 'red' }).decision !== 'hold') fail('a security fix with a red preview waits');
  if (decide(REQUESTS.find((r) => r.key === 'rls')).rule !== 'default-deny') fail('turning off RLS has no rule and must fall to default deny');
  if (canonical({ b: 1, a: { d: 2, c: 3 } }) !== '{"a":{"c":3,"d":2},"b":1}') fail('canonical ordering');
  const signer = await makeSigner();
  const L = new Ledger(signer);
  await Promise.all(REQUESTS.map((r, i) => L.append(r, decide(r), `2026-11-27T00:00:0${i}Z`)));
  if (L.entries.length !== REQUESTS.length) fail('race lost an entry');
  for (let i = 1; i < L.entries.length; i++) if (L.entries[i].prev !== L.entries[i - 1].hash) fail('race broke the chain');
  if (await L.verify()) fail('a clean chain must verify');
  const holdSeq = L.entries.find((e) => e.decision === 'hold').seq;
  const answer = await L.resolve(holdSeq, true, 'reviewer', '2026-11-27T00:00:09Z');
  if (answer.decision !== 'approved' || answer.resource !== `entry/${holdSeq}`) fail('a hold must resolve to a signed approval');
  if (await L.resolve(1, true).then(() => true, () => false)) fail('only a hold can be resolved');
  const record = await L.export();
  if (await verifyRecord(JSON.parse(JSON.stringify(record)))) fail('an exported clean record must verify offline');
  if (JSON.stringify(record).includes('"d":')) fail('the export must not carry the private key');
  const forged = JSON.parse(JSON.stringify(record));
  forged.entries[2].decision = 'allow';
  const caught = await verifyRecord(forged);
  if (!caught || caught.seq !== 3) fail('an exported record tampered at 3 must break at 3');
  const rehashed = JSON.parse(JSON.stringify(record));
  const { hash: _h, sig: _s, ...b3 } = rehashed.entries[2];
  b3.decision = 'allow';
  rehashed.entries[2] = { ...b3, hash: await sha256(canonical(b3)), sig: rehashed.entries[2].sig };
  const sigCaught = await verifyRecord(rehashed);
  if (!sigCaught || sigCaught.seq !== 3 || !/signature/.test(sigCaught.reason)) fail('a re-hashed forgery must fail on its signature');
  const signed3 = JSON.stringify(L.entries[2]);
  L.tamper(3, 'decision', 'allow');
  const broken = await L.verify();
  if (!broken || broken.seq !== 3) fail('tamper at 3 must break at 3');
  if (L.signedAs(3).decision !== 'hold' || L.entries[2].decision !== 'allow') fail('the inspector must see the entry as signed beside the entry as it reads now');
  // the round trip: apply, change again, revert, and the original comes back byte for byte (CODE.md rule 3)
  L.tamper(3, 'decision', 'deny');
  if (L.signedAs(3).decision !== 'hold') fail('a second rewrite must keep the copy from the first, which is the signed one');
  if (!L.restore(3)) fail('a rewritten entry must restore');
  if (JSON.stringify(L.entries[2]) !== signed3) fail('restore must put back the entry exactly as it was signed');
  if (await L.verify()) fail('a restored record must verify again');
  if (L.restore(3)) fail('restoring an entry that was never rewritten must do nothing');
  const control = new Ledger(signer); control.entries = L.entries.map((e) => ({ ...e })); control.entries[2].decision = 'allow';
  if (!(await control.verify())) fail('the control, a rewrite with no restore, was not caught');
  // the edit path the console offers: the answer picked from Allowed, Held or Refused, then the amount on an entry that
  // carries one, both on the same entry; the check names that entry, and Restore puts the signed bytes back
  const paid = L.entries.find((e) => e.amount != null);
  if (!paid || paid.amount !== 40 || paid.action !== 'refund') fail('the refund entry must carry its signed amount');
  if (L.entries.some((e) => e.action === 'read' && 'amount' in e)) fail('an entry with no amount must not carry one');
  const signedPaid = JSON.stringify(paid), was = paid.decision;
  for (const pick of ['allow', 'hold', 'deny']) {
    L.tamper(paid.seq, 'decision', pick);
    const b = await L.verify();
    if (pick === was ? b : !b || b.seq !== paid.seq) fail(`an answer edited to ${pick} must ${pick === was ? 'still verify' : `break at entry ${paid.seq}`}`);
  }
  L.tamper(paid.seq, 'amount', 25000);
  const byAmount = await L.verify();
  if (!byAmount || byAmount.seq !== paid.seq) fail('an edited amount must break at its entry');
  if (L.signedAs(paid.seq).amount !== 40 || L.signedAs(paid.seq).decision !== was) fail('the inspector must keep the signed answer and amount through both edits');
  if (!L.restore(paid.seq) || JSON.stringify(L.entries.find((e) => e.seq === paid.seq)) !== signedPaid) fail('restore after an answer edit and an amount edit must put back the signed bytes');
  if (await L.verify()) fail('the record must verify after the edit path is restored');
  const jwk = await L.publicKey();
  if (!jwk.x || 'd' in jwk) fail('the inspector shows the public key and never the private half');
  console.log(`PASS ${REQUESTS.length} requests, ${RULES.length} rules + default deny, ${signer.alg}, hold resolved as entry ${answer.seq}, offline verify, re-hashed forgery caught on its signature, tamper caught at seq ${broken.seq}: ${broken.reason}; rewrite, rewrite again and restore round-trips to the signed bytes and verifies; the edit path (the answer set to each of three, then the amount) breaks at entry ${paid.seq} and restores`);
}
