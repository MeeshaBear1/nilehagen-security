// gate-ui.js: the console, chapter two. Every string the reader sees is in gate.js or in build/COPY.md.
// The page renders a finished example record without JavaScript; this script replaces it with a live one, and hands
// the same record to the ring on the first screen (ring.js), so the ring and the console show one record.
import { REQUESTS, LABELS, decide, makeSigner, Ledger, verifyRecord } from './gate.js';

// What a reader types becomes a request the eight rules can read. Words the rules do not know become 'unnamed', which the default refuses.
export function toRequest(agent, text, amount) {
  const t = text.toLowerCase();
  const typed = Number(String(amount).replace(/,/g, ''));
  const quoted = Number(((t.match(/\$\s?([\d,]+)/) || [])[1] || '').replace(/,/g, ''));
  const dollars = typed > 0 ? typed : quoted || 0;
  const has = (re) => re.test(t);
  let action = 'unnamed';
  if (has(/secret|password|token|api key|\bkeys?\b|\benv\b|environment/)) action = 'reveal-secret';
  else if (has(/\b(drop|delete|truncate|wipe|erase)\b/)) action = 'drop';
  else if (has(/refund/)) action = 'refund';
  else if (has(/transfer|wire|payout|\bpay\b/)) action = 'transfer';
  else if (has(/\b(merge|deploy|release|ship)\b/)) action = 'merge';
  else if (has(/work order/)) action = 'work-order';
  else if (has(/\b(read|list|show|view|fetch|get)\b/)) action = 'read';
  return {
    agent, action, resource: text.trim().slice(0, 60), env: 'production', label: text.trim(),
    amount: dollars, cost: dollars,
    kind: has(/lockfile|security fix|advisory/) ? 'lockfile-security' : 'feature',
    preview: has(/green/) ? 'green' : 'pending',
  };
}

const $ = (root, sel) => root.querySelector(sel);
const el = (tag, attrs = {}, text) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
};
const short = (h) => `${h.slice(0, 8)}…${h.slice(-4)}`;
const clock = (iso) => iso.slice(11, 19);

// mountGate(root, { opening }) returns the gate the ring drives: its entries, ask(), verify() and on(listener).
// Listeners hear 'entry' (each signed entry), 'tamper' ({ seq }), 'check' (the first broken link, or null) and 'reset'.
// With opening true the console asks the first request itself; the ring asks it otherwise, as it arrives.
export async function mountGate(root, { opening = true } = {}) {
  const list = $(root, '[data-gate-requests]');
  const verdict = $(root, '[data-gate-verdict]');
  const wrap = $(root, '.record-wrap');
  const body = $(root, '[data-gate-record] tbody');
  const status = $(root, '[data-gate-status]');
  const algOut = $(root, '[data-gate-alg]');
  const receipt = $(root, '[data-gate-receipt]');
  const listeners = new Set();
  const emit = (type, detail) => { for (const fn of listeners) fn(type, detail); };

  let signer = await makeSigner();
  let ledger = new Ledger(signer);
  const edited = new Set(), editing = new Set();
  let checked = null; // the last check's first broken link, until the record changes again
  algOut.textContent = signer.alg;

  function row(e) {
    const tr = el('tr', { 'data-seq': String(e.seq) });
    const act = el('td', {}, e.action);
    if (e.amount != null) act.append(' ', el('span', { class: 'amt' }, `$${e.amount.toLocaleString('en-US')}`));
    tr.append(
      el('td'),
      el('td', { class: 'dyn', 'data-text': clock(e.at) }),
      el('td', {}, e.agent),
      act,
      el('td', { 'data-decision': e.decision }, LABELS[e.decision] || e.decision),
      el('td', { class: 'mono dyn', title: e.hash, 'data-text': short(e.hash) }),
      el('td', { class: 'mono dyn', title: e.sig, 'data-text': short(e.sig) }),
    );
    const pick = el('button', { type: 'button', class: 'row-pick', 'aria-label': `Show the hash of entry ${e.seq}` }, String(e.seq));
    pick.addEventListener('click', () => { showReceipt(e); setActive(e.seq); });
    tr.firstChild.append(pick);
    // Rewrite opens the entry for editing in its own row: the answer as a choice of three, and the amount where the
    // entry carries one. A change leaves the hash and signature as they were signed, so the row reads "edited, not
    // checked" until Check the Record finds it; Restore puts the signed entry back.
    const open = editing.has(e.seq);
    if (open) {
      const pickAnswer = el('select', { class: 'row-edit', 'aria-label': `Answer for entry ${e.seq}` });
      for (const d of new Set(['allow', 'hold', 'deny', e.decision])) pickAnswer.append(el('option', { value: d }, LABELS[d] || d));
      pickAnswer.value = e.decision;
      pickAnswer.addEventListener('change', () => edit(e.seq, 'decision', pickAnswer.value));
      tr.children[4].replaceChildren(pickAnswer);
      if (e.amount != null) {
        const sum = el('input', { class: 'row-edit row-amount', type: 'number', min: '0', step: '1', inputmode: 'numeric', value: String(e.amount), 'aria-label': `Amount for entry ${e.seq}` });
        sum.addEventListener('change', () => { const v = Number(sum.value); if (v >= 0) edit(e.seq, 'amount', v); });
        tr.children[3].replaceChildren(e.action, ' $', sum);
      }
    }
    // an edited entry says so in a neutral tone until a check reads it; the check turns the entry it breaks at red, and
    // the line under it gives the reason (renderRecord)
    const hit = checked && checked.seq === e.seq;
    if (edited.has(e.seq) || hit) tr.dataset.edited = 'true';
    if (hit) tr.dataset.broken = 'true';
    else if (edited.has(e.seq)) tr.children[4].append(el('small', { class: 'row-tag' }, 'edited, not checked'));
    const cell = el('td');
    const undo = open || edited.has(e.seq);
    const b = el('button', { type: 'button', class: 'gate-rewrite', 'aria-label': undo ? `Restore entry ${e.seq} as it was signed` : `Rewrite entry ${e.seq}` }, undo ? 'Restore' : 'Rewrite');
    b.addEventListener('click', () => {
      if (undo) {
        ledger.restore(e.seq);
        editing.delete(e.seq);
        changed(e.seq, 'restore');
        say(`Entry ${e.seq} reads as it was signed again. Check the record.`);
        $(body, `tr[data-seq="${e.seq}"] .gate-rewrite`)?.focus({ preventScroll: true });
      } else {
        editing.add(e.seq);
        renderRecord();
        $(body, `tr[data-seq="${e.seq}"] .row-edit`)?.focus({ preventScroll: true });
      }
    });
    cell.append(b);
    tr.append(cell);
    return tr;
  }
  // one field of one past entry, rewritten by the reader; an entry edited back to what was signed is restored
  const differs = (seq) => JSON.stringify(ledger.entries.find((x) => x.seq === seq)) !== JSON.stringify(ledger.signedAs(seq));
  function edit(seq, field, value) {
    ledger.tamper(seq, field, value);
    if (!differs(seq)) ledger.restore(seq);
    const now = ledger.entries.find((x) => x.seq === seq);
    changed(seq, differs(seq) ? 'tamper' : 'restore');
    const reads = field === 'amount' ? `$${now.amount.toLocaleString('en-US')}` : LABELS[now.decision];
    say(differs(seq) ? `Entry ${seq} now reads ${reads}. Its hash and signature are unchanged. Check the record.` : `Entry ${seq} reads as it was signed again. Check the record.`);
    $(body, `tr[data-seq="${seq}"] .row-edit${field === 'amount' ? '.row-amount' : ''}`)?.focus({ preventScroll: true });
  }
  // the record changed since the last check: the check's finding no longer stands, and the ring hears which entry
  function changed(seq, type) {
    if (differs(seq)) edited.add(seq); else edited.delete(seq);
    checked = null;
    check.toggleAttribute('data-armed', edited.size > 0);
    renderRecord();
    emit(type, { seq, edits: edited.size });
  }
  // the record's rows, and under the entry a check broke at, one line with the reason, the height of a row, so the
  // table still scrolls a whole row at a time
  function renderRecord() {
    const out = [];
    for (const e of ledger.entries) {
      out.push(row(e));
      if (checked && checked.seq === e.seq) {
        const why = el('tr', { class: 'row-why' });
        why.append(el('td', { colspan: '8' }, `Broken here: ${checked.reason}.`));
        out.push(why);
      }
    }
    body.replaceChildren(...out);
    if (active) setActive(active);
  }
  let active = 0;
  function setActive(seq, key) {
    active = seq;
    body.querySelectorAll('tr[data-active]').forEach((tr) => delete tr.dataset.active);
    const tr = $(body, `tr[data-seq="${seq}"]`);
    if (tr) { tr.dataset.active = 'true'; show(tr); }
    if (key !== undefined) list.querySelectorAll('button').forEach((b) => b.toggleAttribute('data-active', b.dataset.key === key));
  }
  // the table scrolls inside its own frame, never the page, until the row stands whole in it: rows snap to the top of
  // the frame, which is a whole number of rows tall, so no row is ever cut
  function show(tr) {
    const end = tr.nextElementSibling?.classList.contains('row-why') ? tr.nextElementSibling : tr;
    const head = wrap.querySelector('thead')?.offsetHeight || 0, top = tr.offsetTop, bottom = end.offsetTop + end.offsetHeight;
    if (top - head < wrap.scrollTop) wrap.scrollTop = top - head;
    else if (bottom > wrap.scrollTop + wrap.clientHeight) wrap.scrollTop = bottom - wrap.clientHeight;
  }
  // a new entry joins the end of the table, and the table scrolls to show it
  function addRow(e) {
    const tr = row(e);
    tr.dataset.fresh = 'true';
    body.append(tr);
    show(tr);
  }

  function say(text, tone = 'info') {
    status.dataset.tone = tone;
    status.textContent = text;
  }

  // the inspector: an entry's hash, signature and parent. After a check it adds the session's public key, and for a
  // rewritten entry what was signed beside what the record says now
  const facts = (e) => `${e.action} · ${e.rule} · ${LABELS[e.decision] || e.decision} · ${e.at}`;
  function showReceipt(entry, key) {
    const was = ledger.signedAs(entry.seq);
    const pairs = [['Entry', String(entry.seq)]];
    if (was && was !== entry) pairs.push(['As signed', facts(was)], ['As it reads now', facts(entry)]);
    pairs.push(['Hash', entry.hash], ['Signature', entry.sig], ['Parent', entry.prev]);
    if (key) pairs.push(['Public key', `${key.crv} ${key.x}${key.y ? ` ${key.y}` : ''}`]);
    receipt.replaceChildren();
    for (const [k, v] of pairs) {
      const dd = el('dd', { class: 'dyn', title: v, 'data-text': v });
      if (k === 'As it reads now') dd.dataset.changed = 'true';
      receipt.append(el('dt', {}, k), dd);
    }
  }

  function jumpLine(v, entry) {
    const p = el('p', { class: 'gate-rule' }, `Rule ${v.rule}, modelled on ${v.source}. Signed as `);
    const go = el('button', { type: 'button', class: 'gate-jump', 'aria-label': `Go to entry ${entry.seq} in the record` }, `entry ${entry.seq}`);
    go.addEventListener('click', () => {
      const pickBtn = $(body, `tr[data-seq="${entry.seq}"] .row-pick`);
      if (!pickBtn) return;
      show(pickBtn.closest('tr'));
      pickBtn.focus({ preventScroll: true });
    });
    p.append(go, '.');
    return p;
  }

  function showVerdict(request, v, entry) {
    showReceipt(entry);
    verdict.replaceChildren();
    verdict.dataset.decision = v.decision;
    verdict.append(
      el('p', { class: 'gate-ask' }, `${request.agent} asks: ${request.label}`),
      el('p', { class: 'gate-decision' }, LABELS[v.decision]),
      el('p', { class: 'gate-why' }, v.why),
      jumpLine(v, entry),
    );
    if (v.decision === 'hold') {
      const box = el('div', { class: 'gate-review' });
      const yes = el('button', { type: 'button', class: 'gate-approve' }, 'Approve as the reviewer');
      const no = el('button', { type: 'button', class: 'gate-reject' }, 'Reject');
      const answer = async (ok) => {
        yes.disabled = no.disabled = true;
        const a = await ledger.resolve(entry.seq, ok, 'you');
        addRow(a);
        emit('entry', a);
        say(`Your ${ok ? 'approval' : 'rejection'} is signed as entry ${a.seq}, pointing at entry ${entry.seq}.`);
      };
      yes.addEventListener('click', () => answer(true));
      no.addEventListener('click', () => answer(false));
      box.append(yes, no);
      verdict.append(box);
    }
  }

  // a request from the console or from the ring: signed into the record, and the inspector follows it
  async function ask(request) {
    const v = decide(request);
    const entry = await ledger.append(request, v);
    addRow(entry);
    emit('entry', entry);
    showVerdict(request, v, entry);
    setActive(entry.seq, request.key || '');
    return entry;
  }

  list.replaceChildren();
  for (const r of REQUESTS) {
    const li = el('li');
    const b = el('button', { type: 'button', 'data-key': r.key, 'aria-label': `${r.agent} asks: ${r.label}` });
    b.append(el('span', { class: 'gate-agent' }, r.agent), el('span', { class: 'gate-label' }, r.label));
    // where the answer sits below the requests (a phone, a narrow window), it is brought into view with the tap
    b.addEventListener('click', async () => { await ask(r); verdict.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); });
    li.append(b);
    list.append(li);
  }

  const agents = [...new Set(REQUESTS.map((r) => r.agent))];
  // only an agent that spends money is asked for an amount: the ones whose own requests carry one
  const spends = new Set(REQUESTS.filter((r) => r.amount != null || r.cost != null).map((r) => r.agent));
  const form = el('form', { class: 'own', novalidate: '' });
  const field = (label, control) => { const w = el('label'); w.append(el('span', {}, label), control); return w; };
  const pickAgent = el('select', { name: 'agent' });
  for (const a of agents) pickAgent.append(el('option', { value: a }, a));
  const what = el('input', { type: 'text', name: 'what', maxlength: '80', autocomplete: 'off', spellcheck: 'false' });
  const sum = el('input', { type: 'number', name: 'amount', min: '0', step: '1', inputmode: 'numeric' });
  const send = el('button', { type: 'submit', class: 'door' }, 'Send to the Gate');
  const amount = field('Amount in dollars', sum);
  const fitAmount = () => { amount.hidden = !spends.has(pickAgent.value); if (amount.hidden) sum.value = ''; };
  pickAgent.addEventListener('change', fitAmount);
  fitAmount();
  form.append(field('Agent', pickAgent), field('What it asks', what), amount, send);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!what.value.trim()) { what.focus(); return say('Write what the agent asks for, then send it.', 'fail'); }
    const entry = await ask(toRequest(pickAgent.value, what.value, sum.value));
    say(`Your request is signed as entry ${entry.seq}. Anything the eight rules do not name is refused.`);
    what.value = '';
  });
  const own = el('details', { class: 'own-wrap' });
  own.append(el('summary', {}, 'Your own request'), form);
  $(root, '.gate-head').append(own);

  const check = $(root, '[data-gate-check]');
  check.addEventListener('click', async () => {
    const broken = await ledger.verify();
    emit('check', broken);
    checked = broken;
    editing.clear();
    renderRecord();
    if (!ledger.entries.length) return say('The record is empty. Send a request through the gate first.');
    const key = await ledger.publicKey();
    if (!broken) {
      showReceipt(ledger.entries[ledger.entries.length - 1], key);
      return say(`Every link holds: ${ledger.entries.length} entries, signed with ${signer.alg} in this browser.`, 'ok');
    }
    setActive(broken.seq);
    const bad = ledger.entries.find((x) => x.seq === broken.seq);
    if (bad) showReceipt(bad, key);
    say(`Broken at entry ${broken.seq}: ${broken.reason}.`, 'fail');
  });

  $(root, '[data-gate-download]').addEventListener('click', async () => {
    const record = await ledger.export();
    const self = await verifyRecord(record);
    const blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: 'gate-record.json' });
    document.body.append(a);
    a.click();
    a.remove();
    say(self
      ? `Downloaded. It will fail offline at entry ${self.seq}, as it does here.`
      : 'Downloaded. Run node verify.mjs gate-record.json from the repository to check it on your own machine.');
  });

  $(root, '[data-gate-reset]').addEventListener('click', async () => {
    signer = await makeSigner();
    ledger = new Ledger(signer);
    edited.clear(); editing.clear(); checked = null;
    check.removeAttribute('data-armed');
    algOut.textContent = signer.alg;
    renderRecord();
    verdict.replaceChildren();
    receipt.replaceChildren();
    active = 0;
    list.querySelectorAll('button').forEach((b) => b.removeAttribute('data-active'));
    emit('reset');
    say('A new signing key was made in this browser, and the record is empty.');
  });

  body.replaceChildren();
  verdict.replaceChildren();
  receipt.replaceChildren();
  root.dataset.live = 'true';
  const gate = {
    get entries() { return ledger.entries; },
    ask,
    verify: () => ledger.verify(),
    on: (fn) => listeners.add(fn),
    open: () => ask(REQUESTS[0]),
  };
  // The console opens on a refusal, signed, so the claim is visible before any click.
  if (opening) await ask(REQUESTS[0]);
  return gate;
}
