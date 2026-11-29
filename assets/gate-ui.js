// gate-ui.js: wires the gate to the page. Every string the reader sees is in LABELS or in gate.js.
// The page renders a finished example record without JavaScript; this script replaces it with a live one.
import { REQUESTS, decide, makeSigner, Ledger, verifyRecord } from './gate.js';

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

// 64 cells, one per hex digit of a hash. Colour comes from data-n in the stylesheet; order from --i, set through the CSSOM so the page's style-src stays strict.
const paint = (box, hash, mode) => {
  box.dataset.mode = mode || '';
  box.replaceChildren(...[...hash].map((c, i) => {
    const n = el('i', { 'data-n': c });
    n.style.setProperty('--i', String(i));
    n.style.setProperty('--d', String((i % 16) + (i >> 4)));
    return n;
  }));
};

const LABELS = {
  allow: 'Allowed',
  deny: 'Refused',
  hold: 'Held for a person',
  approved: 'Approved by you',
  rejected: 'Rejected by you',
};

const $ = (root, sel) => root.querySelector(sel);
const el = (tag, attrs = {}, text) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
};
const short = (h) => `${h.slice(0, 8)}…${h.slice(-4)}`;
const clock = (iso) => iso.slice(11, 19);

export async function mountGate(root) {
  const list = $(root, '[data-gate-requests]');
  const verdict = $(root, '[data-gate-verdict]');
  const body = $(root, '[data-gate-record] tbody');
  const status = $(root, '[data-gate-status]');
  const algOut = $(root, '[data-gate-alg]');
  const receipt = $(root, '[data-gate-receipt]');
  const grid = $(root, '[data-gate-grid]');
  const pill = document.querySelector('.pill');
  let pillText = null, pillCells = null;
  if (pill) {
    pillText = el('span', { class: 'dyn' });
    pillCells = el('span', { class: 'pill-cells' });
    const live = el('span', { class: 'pill-live', 'aria-hidden': 'true' });
    live.append(pillText, pillCells);
    pill.append(live);
  }
  const rail = el('aside', { class: 'rail', 'aria-hidden': 'true', 'data-on': 'false' });
  document.body.append(rail);
  const drawRail = () => {
    rail.replaceChildren(...ledger.entries.slice(-3).map((e) => {
      const row = el('div', { class: 'rail-row', 'data-seq': String(e.seq) });
      const grid = el('span', { class: 'rail-grid' });
      paint(grid, e.hash, '');
      row.append(el('span', { class: 'dyn', 'data-text': `Entry ${e.seq}` }), grid);
      return row;
    }));
  };
  const pulse = (e) => {
    drawRail();
    if (!pill) return;
    pillText.dataset.text = `Entry ${e.seq} · ${e.hash.slice(0, 8)}`;
    paint(pillCells, e.hash, '');
  };

  let lastTouch = 0;
  let dirty = false;
  const touched = () => { lastTouch = Date.now(); if (dirty) { dirty = false; renderRecord(); } };
  let signer = await makeSigner();
  let ledger = new Ledger(signer);
  const edited = new Set();
  algOut.textContent = signer.alg;

  function renderRecord() {
    body.replaceChildren();
    for (const e of ledger.entries) {
      const tr = el('tr', { 'data-seq': String(e.seq) });
      if (edited.has(e.seq)) tr.dataset.edited = 'true';
      tr.append(
        el('td'),
        el('td', { class: 'dyn', 'data-text': clock(e.at) }),
        el('td', {}, e.agent),
        el('td', {}, e.action),
        el('td', { 'data-decision': e.decision }, LABELS[e.decision] || e.decision),
        el('td', { class: 'mono dyn', title: e.hash, 'data-text': short(e.hash) }),
        el('td', { class: 'mono dyn', title: e.sig, 'data-text': short(e.sig) }),
      );
      const pick = el('button', { type: 'button', class: 'row-pick', 'aria-label': `Show the hash of entry ${e.seq}` }, String(e.seq));
      pick.addEventListener('click', () => { touched(); showReceipt(e, 'in'); });
      tr.firstChild.append(pick);
      const cell = el('td');
      const flip = e.decision === 'allow' || e.decision === 'approved' ? 'deny' : 'allow';
      const b = el('button', { type: 'button', class: 'gate-rewrite', 'aria-label': `Rewrite entry ${e.seq} as ${LABELS[flip].toLowerCase()}` }, 'Rewrite');
      b.addEventListener('click', () => {
        touched();
        ledger.tamper(e.seq, 'decision', flip);
        edited.add(e.seq);
        renderRecord();
        say(`Entry ${e.seq} now reads ${LABELS[flip]}. Its hash and signature are unchanged. Check the record.`);
      });
      cell.append(b);
      tr.append(cell);
      body.append(tr);
    }
  }

  function say(text, tone = 'info') {
    status.dataset.tone = tone;
    status.textContent = text;
  }

  function showReceipt(entry, mode = 'in') {
    if (grid) paint(grid, entry.hash, mode);
    if (!receipt) return;
    receipt.replaceChildren();
    for (const [k, v] of [['Entry', String(entry.seq)], ['Hash', entry.hash], ['Signature', entry.sig], ['Parent', entry.prev]]) {
      receipt.append(el('dt', {}, k), el('dd', { class: 'dyn', title: v, 'data-text': v }));
    }
  }

  function jumpLine(v, entry) {
    const p = el('p', { class: 'gate-rule' }, `Rule ${v.rule}, modelled on ${v.source}. Signed as `);
    const go = el('button', { type: 'button', class: 'gate-jump', 'aria-label': `Go to entry ${entry.seq} in the record` }, `entry ${entry.seq}`);
    go.addEventListener('click', () => {
      const pickBtn = $(body, `tr[data-seq="${entry.seq}"] .row-pick`);
      const row = pickBtn && pickBtn.closest('tr');
      if (!row) return;
      row.scrollIntoView({ block: 'nearest' });
      row.dataset.fresh = 'true';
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
      const row = el('div', { class: 'gate-review' });
      const yes = el('button', { type: 'button', class: 'gate-approve' }, 'Approve as the reviewer');
      const no = el('button', { type: 'button', class: 'gate-reject' }, 'Reject');
      const answer = async (ok) => {
        yes.disabled = no.disabled = true;
        const a = await ledger.resolve(entry.seq, ok, 'you');
        renderRecord();
        say(`Your ${ok ? 'approval' : 'rejection'} is signed as entry ${a.seq}, pointing at entry ${entry.seq}.`);
      };
      yes.addEventListener('click', () => answer(true));
      no.addEventListener('click', () => answer(false));
      row.append(yes, no);
      verdict.append(row);
    }
  }

  async function ask(request, quiet = false) {
    const v = decide(request);
    const entry = await ledger.append(request, v);
    if (quiet) dirty = true; else renderRecord();
    pulse(entry);
    if (!quiet) showVerdict(request, v, entry);
    const row = $(body, `tr[data-seq="${entry.seq}"]`);
    if (row) row.dataset.fresh = 'true';
    return entry;
  }

  list.replaceChildren();
  for (const r of REQUESTS) {
    const li = el('li');
    const b = el('button', { type: 'button', 'data-key': r.key, 'aria-label': `${r.agent} asks: ${r.label}` });
    b.append(el('span', { class: 'gate-agent' }, r.agent), el('span', { class: 'gate-label' }, r.label));
    b.addEventListener('click', () => { touched(); ask(r); });
    li.append(b);
    list.append(li);
  }

  const agents = [...new Set(REQUESTS.map((r) => r.agent))];
  const form = el('form', { class: 'own', novalidate: '' });
  const field = (label, control) => { const w = el('label'); w.append(el('span', {}, label), control); return w; };
  const pickAgent = el('select', { name: 'agent' });
  for (const a of agents) pickAgent.append(el('option', { value: a }, a));
  const what = el('input', { type: 'text', name: 'what', maxlength: '80', autocomplete: 'off', spellcheck: 'false' });
  const sum = el('input', { type: 'number', name: 'amount', min: '0', step: '1', inputmode: 'numeric' });
  const send = el('button', { type: 'submit', class: 'door' }, 'Send to the Gate');
  form.append(el('p', { class: 'own-legend' }, 'Your own request'), field('Agent', pickAgent), field('What it asks', what), field('Amount in dollars', sum), send);
  form.addEventListener('focusin', touched);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    touched();
    if (!what.value.trim()) { what.focus(); return say('Write what the agent asks for, then send it.', 'fail'); }
    const entry = await ask(toRequest(pickAgent.value, what.value, sum.value));
    say(`Your request is signed as entry ${entry.seq}. Anything the eight rules do not name is refused.`);
    what.value = '';
  });
  $(root, '.gate-foot').before(form);

  $(root, '[data-gate-check]').addEventListener('click', async () => {
    touched();
    const broken = await ledger.verify();
    body.querySelectorAll('tr').forEach((tr) => delete tr.dataset.broken);
    if (!ledger.entries.length) return say('The record is empty. Send a request through the gate first.');
    if (!broken) {
      showReceipt(ledger.entries[ledger.entries.length - 1], 'in');
      return say(`Every link holds: ${ledger.entries.length} entries, signed with ${signer.alg} in this browser.`, 'ok');
    }
    const tr = $(body, `tr[data-seq="${broken.seq}"]`);
    if (tr) tr.dataset.broken = 'true';
    const bad = ledger.entries.find((x) => x.seq === broken.seq);
    if (bad) showReceipt(bad, 'ripple');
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
    edited.clear();
    algOut.textContent = signer.alg;
    renderRecord();
    drawRail();
    verdict.replaceChildren();
    say('A new signing key was made in this browser, and the record is empty.');
  });

  root.dataset.live = 'true';
  // The first screen opens on a refusal, signed, so the claim is visible before any click.
  await ask(REQUESTS.find((r) => r.key === 'secret'));
  // the instruction lives in the How the gate works disclosure, so the first screen carries fewer words

  // The record keeps growing while the page is open: every two seconds the gate receives a new agent request, decides it
  // and signs it, and the pill carries the newest entry. The first screen stays still at rest, so the hero is the frame
  // the studio round judged; the feed runs once the reader has scrolled past it, after the page has been still for a
  // moment. It stops under reduced motion, in a hidden tab, once the reader rewrites an entry, and at 60 entries.
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const feed = REQUESTS.filter((r) => r.key !== 'secret' && decide(r).decision !== 'hold');
  let turn = 0, lastScroll = 0;
  for (const t of ['scroll', 'wheel', 'touchmove']) addEventListener(t, () => { lastScroll = Date.now(); }, { passive: true });
  const timer = setInterval(() => {
    if (edited.size || calm.matches || document.hidden || ledger.entries.length >= 60) return;
    if (scrollY <= 120 || Date.now() - lastScroll < 2200) return;
    ask(feed[turn++ % feed.length], true);
  }, 2000);
  // rows signed out of view reach the table once the reader is back at the top and the page has been still for three seconds
  setInterval(() => { if (dirty && scrollY <= 120 && Date.now() - lastScroll > 3000) { dirty = false; renderRecord(); } }, 500);
  calm.addEventListener('change', () => { if (calm.matches) clearInterval(timer); });

  // The rail shows from the second screen on, so the first screen never changes. Every 600 ms the sweep lights the next
  // link; at the top of each pass the whole chain is verified for real, and a broken chain stops the sweep on the broken link.
  let filling = false;
  // the first time the rail shows, the gate signs the requests that came in while the reader read, so the chain on view holds four links
  const fill = async () => {
    if (filling) return;
    filling = true;
    while (ledger.entries.length < 3 && !edited.size && !calm.matches) await ask(feed[turn++ % feed.length], true);
    filling = false;
  };
  const showRail = () => { const on = scrollY > 700; rail.dataset.on = String(on); if (pill) pill.dataset.live = String(on); };
  addEventListener('scroll', showRail, { passive: true });
  showRail();
  let lit = -1, passOk = true;
  const sweep = setInterval(async () => {
    if (rail.dataset.on !== 'true' || edited.size || calm.matches || document.hidden) return;
    if (ledger.entries.length < 3 && Date.now() - lastScroll > 2300) { fill(); return; }
    const rows = [...rail.children];
    if (!rows.length) return;
    if (lit < 0 || lit >= rows.length - 1) {
      lit = -1;
      passOk = !(await ledger.verify());
      if (!passOk) return;
    }
    if (!passOk) return;
    rows.forEach((x) => delete x.dataset.lit);
    rows[++lit].dataset.lit = 'true';
    // the hash cells shift one step with every tick, so the whole chain reads as live
    for (const c of rail.querySelectorAll('.rail-grid i')) c.style.setProperty('--k', String((+c.style.getPropertyValue('--k') + 5) % 16));
  }, 560);
  calm.addEventListener('change', () => { if (calm.matches) clearInterval(sweep); });
}
