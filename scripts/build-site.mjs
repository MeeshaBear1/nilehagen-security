// build-site.mjs: writes index.html, terms/index.html, 404.html, sitemap.xml, robots.txt and the signed
// example record the page shows without JavaScript. Run from the repository root: node scripts/build-site.mjs
// Every visible sentence is the text of build/COPY.md; scripts/check-copy.mjs fails when one is not.
import { writeFileSync, mkdirSync } from 'node:fs';
import { RULES, REQUESTS, LABELS, decide, makeSigner, Ledger } from '../assets/gate.js';
import { TAU, TOP, U, TRAIL, STEP, dot, angleOf, arcSpan, bitsOf, rowY, tone, dashes, spiral } from '../assets/ring-geometry.js';

const ORIGIN = process.env.SITE_ORIGIN || 'https://nilehagen-security.vercel.app';
const EMAIL = 'nilehagen@gmail.com';
const GITHUB = 'https://github.com/MeeshaBear1';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const META = {
  title: 'Nile Hagen, AI engineer · Every agent answers to a rule',
  description: 'A working gate for AI agents. Each request meets a written rule, the answer is signed in your browser, and you can break the record to watch the check find it.',
  ogTitle: 'Know what every agent was allowed to do',
  ogAlt: 'The gate refusing an agent’s request to print a payment key, with the signed record below it.',
};

// The first screen and the console's new lines (build/COPY.md, section stage and console)
const H1 = 'Know what every agent was allowed to do.';
const STAGE_LINE = 'Eight written rules answer each request in your browser.';
const STILL_LABEL = 'The gate drawn as a ring of its eight rules. Two refused requests stop at the ring in red, and the signed record stands at its centre, one line for each entry.';
const CONSOLE_H2 = 'Run the gate, then rewrite its record';
const CONSOLE_LEDE = 'This page runs a small copy of the controls I build around AI agents. Pick a request and a written rule answers it, the answer is signed in your browser, and the record keeps it. Then rewrite an old entry and check the record. It names the entry you changed.';
const CONSOLE_TIE = 'Every request the ring above showed is an entry in this record.';
const CONSOLE_NOTE = 'The eight rules are written for this page, and each one is modelled on a control in my own systems, named beside its answer. The signing key is made in this browser and never leaves it.';

const CHAPTERS = [
  { h2: 'Every red flag quotes its clause', ps: [
    'Every red flag shows you the sentence it came from, word for word, in the document you uploaded. If the AI quotes something the document does not contain, that quote is removed before you see the result and the page tells you so. In contracts, a figure the document does not contain is blanked the same way.',
    'In testing it caught nine of every ten red flags and invented none, and the contracts it failed to read count against it.',
    'Personal data reaches an AI provider only after that provider has agreed not to train on it. The compliance product also replaces Social Security, card, phone and email patterns before anything leaves; the consumer product does not do that yet.',
    'You can try the consumer product at helpinplainsight.com.',
  ], tiles: [
    ['0', 'findings invented in 21 completed test agreements', 'Marque scorecard'],
    ['90%', 'of answer-key red flags caught', 'Marque scorecard'],
    ['100%', 'of quotes shown were found in the document', 'Marque scorecard'],
  ] },
  { h2: 'Money and production wait for a person', ps: [
    'Under these controls an AI agent does not move money, destroy production data or deploy without a person, with one narrow exception for security fixes, described below. Each request meets a written policy first. Where the policy says a person decides, the request waits, and the answer is signed into the same record as the request. Anything the policy does not mention is refused.',
    'After a person approves, you still have ten seconds to take it back. A late undo is refused, and so is a second person approving the same request.',
    'Small, low-risk agent work can run alone inside limits written down in advance. Each order costs $5 or less and finishes inside 45 minutes, and the day stops at ten orders or $60. A separate check must pass each result before it counts as done.',
  ], tiles: [
    ['10 s', 'to take back an approved action', 'Spine review queue'],
    ['101', 'gateway tests passing, run 28 Nov 2026', 'Writ'],
    ['$60', 'daily cap on agent work orders', 'Helm policy'],
  ] },
  { h2: 'A record anyone can check offline', ps: [
    'Every agent action is written into a signed record, and you can check that record without trusting me or my systems. Each entry carries the hash of the one before it, so changing any entry breaks every link after it. Each customer’s entries are signed with that customer’s own key, and only the public half of the key is published.',
    'The software that runs the product cannot rewrite its own record. It adds entries through one function and has no permission to change or delete them. The checker reads an exported copy against the public keys, and refuses to run if a database address is set where it runs.',
    'The record at the top of this page is built the same way. Download it and run <a href="/verify.mjs">verify.mjs</a> from this site’s public repository; it prints VERIFIED for a clean record and names the first broken entry in an altered one.',
  ], tiles: [
    ['8', 'signing formats held to one set of test vectors', 'fleet-attestation'],
    ['306', 'files hashed and signed in a public manifest', 'github.com/MeeshaBear1/vista-comprehension'],
    ['0', 'ways for the product’s own roles to rewrite a row', 'Spine grants'],
  ] },
  { h2: 'Every new table starts locked', ps: [
    'A new table starts closed to the public until a policy names who may read it. The database applies that default the moment the table is created, so it holds even when someone forgets the step.',
    'The default arrived in November. A provider flagged that tables without row-level security could be read with a site’s public browser key, and a sweep found open tables in 14 of 43 projects and locked them the same day. The provider flagged the risk first. Every change from that sweep is recorded with a script that reverses it.',
  ], tiles: [
    ['94', 'open tables locked the same day', 'incident record'],
    ['14 of 43', 'projects affected', 'incident record'],
    ['38', 'projects where every new table starts locked', 'incident record'],
  ] },
  { h2: 'A release waits for its checks', ps: [
    'A site I build does not launch until it passes 22 security checks against its code and its live address. One critical finding stops the launch, and a check that fails to run counts as failed.',
    'A security fix to a library merges without a person in one case only. The fix changes nothing but the pinned versions, it has been public for at least three days, its preview passes, and production is confirmed working before and after. Everything else waits for a person.',
    'When code goes to a second AI model for review, credential files stay on the machine and anything shaped like a key is replaced first. If that step fails, nothing is sent.',
    'No product here claims SOC 2. None has been audited, and a test fails the build if any page says otherwise.',
  ], tiles: [
    ['22', 'security checks before any launch', 'ShipSafe'],
    ['3 days', 'minimum age of a fix that merges on its own', 'automerge policy'],
    ['17', 'rules for reading an agent’s tools before install', 'Portcullis'],
  ] },
];

const PLAINLY = { h2: 'Did an AI build this?', ps: [
  'Much of the code was written by an AI coding assistant, under rules I wrote, and every change that ships is one I reviewed and answer for.',
  'Pick any control on this page and I’ll open its code with you on a call this week. Most of it lives in private repositories, and the public ones are on GitHub.',
  'The work is twelve months old and has not yet run inside an enterprise customer.',
], tiles: [
  ['160', 'sites and products live', 'each loaded 27 Nov 2026'],
  ['24,172', 'commits in twelve months', 'git history'],
] };

const PARTS = [
  ['The rules', 'A written policy answers every request.', 'policy'],
  ['The default deny', 'A request no rule mentions is refused.', 'default-deny'],
  ['The hash chain', 'Each entry carries the hash of the one before it.', 'hash-chain'],
  ['The signature', 'Each answer is signed with a key made in your browser.', 'digital-signature'],
  ['The offline check', 'The record and its public key are all a reviewer needs.', 'verify-offline'],
];

export const TERMS = [
  ['Agent', 'An AI model given tools it can use without a person typing each command, such as reading a table or merging code. The risk an agent carries is the reach of its tools, so every control on this page sits on the tools.'],
  ['Policy', 'The written rules that answer an agent’s request. The rules are data the code reads, so the rules a reviewer reads are the rules the code obeys.'],
  ['Allow, refuse, hold', 'The three answers a policy gives. Allowed work runs and is recorded. Refused work stops, and the record names the rule that stopped it. Held work waits for a named person, whose answer is signed as an entry of its own.'],
  ['Default deny', 'The answer when no rule matches. A request the rules never anticipated is refused, so a gap in the policy can only stop work.'],
  ['Hash', 'A fixed-length fingerprint of a piece of data; this page uses SHA-256. Changing one character changes the fingerprint completely, so a stored hash shows whether the data was altered.'],
  ['Digital signature', 'A mark only the holder of a private key can make, which anyone with the matching public key can check. This page signs with Ed25519, and with ECDSA P-256 in browsers that lack it.'],
  ['Grounding guard', 'A check that runs after the AI writes and before anyone reads the result. A quote, date or figure the source document does not contain is removed or blanked.'],
  ['Redaction', 'Replacing personal data, such as a Social Security or card number, with a marker before text leaves for an AI provider. The provider never receives what was replaced.'],
  ['Human review', 'A person approving an AI action before it takes effect. The approval carries the person’s name and a time, and it sits in the same record as the request it answers.'],
  ['Tool call', 'One request from an agent to use one of its tools, such as a database query or a payment. A permission gateway sees each call before the tool does.'],
  ['Work order', 'A unit of agent work with a stated cost and time limit. The limits decide whether the order runs alone or waits for a person.'],
  ['Hash chain', 'A record in which each entry carries the hash of the entry before it. An edited entry no longer matches its own hash, and the check names that entry.'],
  ['Verify offline', 'Checking a record with nothing but the record and its public key. No account, no network and no trust in the person who produced it are needed.'],
  ['Conformance vectors', 'Fixed inputs published with the exact outputs a correct implementation must produce. Every copy of the signing code has to reproduce them byte for byte.'],
  ['Row-level security', 'A database rule that decides, row by row, which records a signed-in user may read or change. Without it, the browser key every web page carries can read the whole table.'],
  ['Browser key', 'The database key a website’s own code carries, readable by anyone who opens the page; Supabase calls it the anon or publishable key. It is safe only while row-level security limits what it reaches.'],
  ['Fail closed', 'A check that cannot run counts as failed. A scanner that times out stops the release until a person looks.'],
  ['Dependency update', 'A new version of a library the code relies on, recorded in the lockfile that pins every version. Security fixes arrive this way, announced in a public advisory.'],
  ['Preview', 'A private copy of a site built from a proposed change and tested on real hosting before customers see it.'],
];
const TERMS_LEDE = 'Each technical word on this page is defined here once, in the order it appears. The definitions describe what the code does. Where a word names a control, the entry says what the control stops. A reviewer who skipped the sections above can start here.';

const DOORS = {
  email: `<a class="door primary" href="mailto:${EMAIL}">Email Nile</a>`,
  resume: '<a class="door" href="/nile-hagen-resume.pdf" download>Download the Resume</a>',
  code: `<a class="door" href="${GITHUB}" rel="me">See the Public Code</a>`,
};
const doors = () => `<ul class="doors"><li>${DOORS.email}</li><li>${DOORS.resume}</li><li>${DOORS.code}</li></ul>`;
const dockDoors = () => `<ul class="doors"><li>${DOORS.email}</li><li>${DOORS.resume}</li></ul>`;

// the example record, signed now with a key made in this process
async function exampleRecord() {
  const signer = await makeSigner();
  const L = new Ledger(signer);
  const at = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  // the gate's eight requests three times over, then the payment key asked for again, so the record the still
  // draws ends on a refusal, as the live ring does most of the time
  for (const r of [...REQUESTS, ...REQUESTS, ...REQUESTS, REQUESTS[0]]) await L.append(r, decide(r), at);
  const first = REQUESTS[0];
  return { record: await L.export(), first, verdict: decide(first), alg: signer.alg };
}
const short = (h) => `${h.slice(0, 8)}…${h.slice(-4)}`;
const f1 = (n) => Math.round(n * 100) / 100;

// The still: the same drawing ring.js makes live, from the record signed above, for a page read with no JavaScript
// or with reduced motion. Every number comes from ring-geometry.js.
function ringStill(entries) {
  const n = entries.length;
  const last = entries[n - 1];
  const bits = bitsOf(last.hash);
  const ticks = bits.map((b, i) => {
    const t = TOP + (i / 256) * TAU, c = Math.cos(t), s = Math.sin(t), r1 = U.tick + 1.2 + 4.6 * b;
    return `M${f1(U.tick * c)} ${f1(U.tick * s)}L${f1(r1 * c)} ${f1(r1 * s)}`;
  }).join('');
  const arcs = RULES.map((r, i) => {
    const [t0, t1] = arcSpan(i);
    return `<path class="arc a${i + 1}" d="M${f1(U.arc * Math.cos(t0))} ${f1(U.arc * Math.sin(t0))}A${U.arc} ${U.arc} 0 0 1 ${f1(U.arc * Math.cos(t1))} ${f1(U.arc * Math.sin(t1))}"/>`;
  }).join('');
  const rows = entries.map((e, i) => {
    const y = rowY(i, n);
    const d = dashes(e.hash, y).map(([a, b]) => `M${f1(a)} ${f1(y)}H${f1(b)}`).join('');
    return `<path class="row row-${tone(e.decision)}" d="${d}"/>`;
  }).join('');
  // two refusals stopped at the ring, each with the trail of its spiral: the payment key at its rule, and a request
  // no rule names at the notch
  const mark = (rule) => Array.from({ length: TRAIL }, (_, j) => {
    const [x, y] = spiral(angleOf(rule), 0, 1 - j * STEP);
    return `<circle class="mark" cx="${f1(x)}" cy="${f1(y)}" r="${f1(dot(j))}" opacity="${f1(1 - j / (TRAIL + 1))}"/>`;
  }).join('');
  const tag = (rule, text) => {
    const ang = angleOf(rule), rad = U.arc + 13, c = Math.cos(ang);
    const anchor = c > 0.3 ? 'start' : c < -0.3 ? 'end' : 'middle';
    return `<text class="tag" x="${f1(rad * c)}" y="${f1(rad * Math.sin(ang) + (rule === 'default-deny' ? -2 : 1.5))}" text-anchor="${anchor}">${text}</text>`;
  };
  return `<svg class="ring-still" viewBox="${-U.view} ${-U.view} ${2 * U.view} ${2 * U.view}" role="img" aria-label="${esc(STILL_LABEL)}">
      <defs><filter id="ring-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
      <circle class="plate" r="${U.plate}"/><circle class="disc" r="${U.disc}"/>
      <path class="ticks" d="${ticks}"/>
      <g class="glow">${arcs}</g>
      <path class="notch" d="M0 ${-(U.arc - 5)}V${-(U.arc + 5)}"/>
      <g>${rows}</g>
      <g>${mark(RULES[0].id)}${mark('default-deny')}</g>
      ${tag(RULES[0].id, RULES[0].id)}${tag('default-deny', 'default-deny')}
    </svg>`;
}

function chrome(chapterLinks, label, dock = false) {
  const links = chapterLinks.map(([text, href, id]) => `<li><a href="${href}" data-link="${id || ''}">${esc(text)}</a></li>`).join('');
  return `<a class="skip" href="#gate">Skip to the gate</a>
<header>
  <div class="pill">
    <a class="pill-name" href="/">Nile Hagen</a>
    <span class="pill-label" data-pill-label>${esc(label)}</span>
    <button type="button" popovertarget="chapters" aria-expanded="false" aria-controls="chapters">Menu</button>
    <div class="progress" aria-hidden="true"></div>
  </div>
  <nav class="menu" id="chapters" popover aria-labelledby="chapters-h">
    <h2 id="chapters-h">Chapters</h2>
    <ul aria-labelledby="chapters-h">${links}</ul>
    ${doors()}
  </nav>
  ${dock ? `<div class="dock">${dockDoors()}</div>` : ''}
</header>`;
}

const head = ({ title, description, path, ld, noindex }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${ORIGIN}${path}">
${noindex ? '<meta name="robots" content="noindex">' : '<meta name="robots" content="index, follow, max-image-preview:large">'}
<meta name="theme-color" content="#070b14">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Nile Hagen">
<meta property="og:title" content="${esc(path === '/' ? META.ogTitle : title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${ORIGIN}${path}">
<meta property="og:image" content="${ORIGIN}/assets/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(META.ogAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(path === '/' ? META.ogTitle : title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${ORIGIN}/assets/og.png">
<meta name="twitter:image:alt" content="${esc(META.ogAlt)}">
<link rel="preload" href="/assets/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>
<link rel="icon" href="/assets/favicon.png" type="image/png">
<link rel="stylesheet" href="/assets/tokens.css">
<link rel="stylesheet" href="/assets/site.css">
${ld ? `<script type="application/ld+json">${JSON.stringify(ld)}</script>` : ''}
</head>`;

const footer = `<footer class="site-foot">
  <p>Nile Hagen, Portland, Oregon. This site sets no cookies and loads no trackers, and its source is public.</p>
  <p><a href="${GITHUB}" rel="me">github.com/MeeshaBear1</a> · <a href="/terms/">The terms, defined</a> · <a href="/privacy/">Privacy</a></p>
  <p>© 2026 Nile Hagen</p>
</footer>`;

const tiles = (arr, label) => `<div class="strip"><ul aria-label="${esc(label)}">${arr.map(([n, l, s]) => `<li class="tile"><b>${esc(n)}</b><span>${esc(l)}</span><small>${esc(s)}</small></li>`).join('')}</ul></div>`;
const para = (p) => `<p>${p.includes('<a ') ? p : esc(p)}</p>`;
const section = (c, cls = '') => {
  const id = slug(c.h2);
  return `<section class="chapter ${cls}" data-chapter="${esc(c.h2)}" data-h="${id}" aria-labelledby="${id}">
  <div class="chapter-inner">
    <div class="chapter-head"><h2 id="${id}" data-split>${esc(c.h2)}</h2></div>
    <div class="chapter-body">${c.ps.map(para).join('\n      ')}</div>
    ${tiles(c.tiles, 'The numbers behind this chapter')}
  </div>
</section>`;
};

async function main() {
  const { record, first, verdict, alg } = await exampleRecord();
  mkdirSync('terms', { recursive: true });
  writeFileSync('assets/example-record.json', JSON.stringify(record, null, 2) + '\n');

  const rows = record.entries.map((e) => `<tr data-seq="${e.seq}"><td>${e.seq}</td><td>${e.at.slice(11, 19)}</td><td>${esc(e.agent)}</td><td>${esc(e.action)}</td><td data-decision="${e.decision}">${LABELS[e.decision]}</td><td class="mono" title="${e.hash}">${short(e.hash)}</td><td class="mono" title="${e.sig}">${short(e.sig)}</td><td></td></tr>`).join('\n          ');
  const reqItems = REQUESTS.map((r) => `<li><span class="static-req"><span class="gate-agent">${esc(r.agent)}</span><span class="gate-label">${esc(r.label)}</span></span></li>`).join('');
  const e1 = record.entries[0];
  const last = record.entries[record.entries.length - 1];
  const receiptHtml = [['Entry', String(e1.seq)], ['Hash', e1.hash], ['Signature', e1.sig], ['Parent', e1.prev]].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  const staticVerdict = `<p class="gate-ask">${esc(first.agent)} asks: ${esc(first.label)}</p>
      <p class="gate-decision">${LABELS[verdict.decision]}</p>
      <p class="gate-why">${esc(verdict.why)}</p>
      <p class="gate-rule">Rule ${verdict.rule}, modelled on ${esc(verdict.source)}. Signed as entry 1.</p>`;

  const nav = [
    ['The gate', '#top', 'top'],
    [CONSOLE_H2, '#gate', 'gate'],
    ['Five parts, one record', '#five-parts-one-record', 'five-parts-one-record'],
    ...CHAPTERS.map((c) => [c.h2, `#${slug(c.h2)}`, slug(c.h2)]),
    [PLAINLY.h2, `#${slug(PLAINLY.h2)}`, slug(PLAINLY.h2)],
    ['The terms, defined', '#the-terms-defined', 'the-terms-defined'],
    ['Talk to Nile', '#talk-to-nile', 'talk-to-nile'],
  ];

  const person = {
    '@context': 'https://schema.org', '@type': 'Person', '@id': `${ORIGIN}/#nile`, name: 'Nile Hagen', jobTitle: 'AI engineer',
    url: `${ORIGIN}/`, email: `mailto:${EMAIL}`, sameAs: [GITHUB],
    address: { '@type': 'PostalAddress', addressLocality: 'Portland', addressRegion: 'OR', addressCountry: 'US' },
    knowsAbout: ['AI agent controls', 'signed audit records', 'row-level security', 'release gates'],
  };
  const site = { '@context': 'https://schema.org', '@type': 'WebSite', '@id': `${ORIGIN}/#site`, url: `${ORIGIN}/`, name: 'Nile Hagen, AI engineer', description: META.description, inLanguage: 'en', publisher: { '@id': `${ORIGIN}/#nile` } };

  const index = `${head({ title: META.title, description: META.description, path: '/', ld: [person, site] })}
<body>
${chrome(nav, 'The gate', true)}
<main>
<section class="stage" id="top" data-chapter="The gate" data-h="top" aria-labelledby="${slug(H1)}">
  <div class="stage-copy">
    <h1 id="${slug(H1)}">${esc(H1)}</h1>
    <p class="stage-line">${esc(STAGE_LINE)}</p>
  </div>
  ${ringStill(record.entries)}
  <div class="stage-pin" aria-hidden="true">
    <canvas class="ring-live" aria-hidden="true"></canvas>
    <svg class="ring-tags" aria-hidden="true"></svg>
    <p class="readout" aria-hidden="true"><span>Entry</span><output data-ro-seq>${last.seq}</output><output data-ro-answer data-tone="${tone(last.decision)}">${LABELS[last.decision]}</output><output data-ro-rule>${last.rule}</output><code data-ro-hash>${last.hash.slice(0, 16)}</code></p>
  </div>
</section>

<section class="gate" id="gate" data-chapter="${esc(CONSOLE_H2)}" data-h="gate" aria-labelledby="${slug(CONSOLE_H2)}">
  <div class="gate-intro">
    <h2 id="${slug(CONSOLE_H2)}" data-split>${esc(CONSOLE_H2)}</h2>
    <p class="lede">${esc(CONSOLE_LEDE)}</p>
    <p class="gate-note">${esc(CONSOLE_TIE)}</p>
  </div>
  <div class="gate-frame">
  <div class="gate-grid">
    <div class="gate-head">
      <div class="gate-requests">
        <h3 id="requests">Requests</h3>
        <ol data-gate-requests aria-labelledby="requests">${reqItems}</ol>
      </div>
    </div>
    <div class="gate-instrument">
      <div data-gate-verdict aria-live="polite" data-decision="${verdict.decision}">
      ${staticVerdict}
      </div>
      <dl class="receipt" data-gate-receipt>${receiptHtml}</dl>
      <div class="record-wrap" role="region" aria-label="The record, newest last" tabindex="0">
        <table data-gate-record>
          <thead><tr><th scope="col">#</th><th scope="col">Time</th><th scope="col">Agent</th><th scope="col">Action</th><th scope="col">Answer</th><th scope="col">Hash</th><th scope="col">Signature</th><th scope="col">Rewrite</th></tr></thead>
          <tbody>
          ${rows}
          </tbody>
        </table>
      </div>
      <div class="gate-foot">
        <p class="signing">Signed with <output data-gate-alg>${alg}</output></p>
        <div class="gate-controls doors">
          <button type="button" class="door" data-gate-check>Check the Record</button>
          <button type="button" class="door" data-gate-download>Download the Record</button>
          <button type="button" class="door" data-gate-reset>Start Over</button>
        </div>
        <a class="door static-only" href="/assets/example-record.json" download="gate-record.json">Download the Record</a>
      </div>
      <p data-gate-status aria-live="polite"></p>
      <p class="gate-note static-only">This record was signed when the page was built. With JavaScript on, the gate runs live in your browser.</p>
      <p class="gate-note">${esc(CONSOLE_NOTE)}</p>
    </div>
  </div>
  </div>
</section>

<section class="chapter light" data-chapter="Five parts, one record" data-h="five-parts-one-record" aria-labelledby="five-parts-one-record">
  <div class="chapter-inner">
    <div class="chapter-head"><h2 id="five-parts-one-record" data-split>Five parts, one record</h2></div>
    <div class="chapter-body"><p>The gate above has five parts. Each one stops something, and each is defined in the terms.</p></div>
    <ol class="parts">${PARTS.map(([t, d, term]) => `<li><h3 id="${slug(t)}"><a href="/terms/#${term}">${esc(t)}</a></h3><p>${esc(d)}</p></li>`).join('')}</ol>
  </div>
</section>

${CHAPTERS.map((c) => section(c)).join('\n\n')}

${section(PLAINLY)}

<section class="chapter light" data-chapter="The terms, defined" data-h="the-terms-defined" aria-labelledby="the-terms-defined">
  <div class="chapter-inner">
    <div class="chapter-head"><h2 id="the-terms-defined" data-split>The terms, defined</h2></div>
    <div class="chapter-body"><p>${esc(TERMS_LEDE)}</p></div>
    <div class="chapter-body"><ul class="doors"><li><a class="door" href="/terms/">Read the Terms</a></li></ul></div>
  </div>
</section>

<section class="chapter close" data-chapter="Talk to Nile" data-h="talk-to-nile" aria-labelledby="talk-to-nile">
  <div class="chapter-inner">
    <div class="chapter-head"><h2 id="talk-to-nile" data-split>Talk to Nile</h2></div>
    <div class="chapter-body">
      <p>Email <a href="mailto:${EMAIL}">${EMAIL}</a> and I’ll reply the same day. Before software I ran a bookstore in Portland for eleven years and developed real estate for six, and the two-page resume has the rest.</p>
      ${doors()}
    </div>
  </div>
</section>
</main>
${footer}
<script type="module" src="/assets/app.js"></script>
</body>
</html>
`;
  writeFileSync('index.html', index);

  const termsPage = `${head({ title: 'The terms, defined · Nile Hagen', description: TERMS_LEDE.split('. ').slice(0, 2).join('. ') + '.', path: '/terms/', ld: [{ '@context': 'https://schema.org', '@type': 'DefinedTermSet', name: 'The terms, defined', hasDefinedTerm: TERMS.map(([t, d]) => ({ '@type': 'DefinedTerm', name: t, description: d, url: `${ORIGIN}/terms/#${slug(t)}` })) }] })}
<body>
${chrome([['The gate', '/', ''], ['The terms, defined', '#the-terms-defined', 'the-terms-defined'], ['Talk to Nile', '/#talk-to-nile', '']], 'The terms, defined')}
<main class="terms-page" id="gate" data-chapter="The terms, defined" data-h="the-terms-defined" aria-labelledby="the-terms-defined">
  <h1 id="the-terms-defined" data-split>The terms, defined</h1>
  <p class="lede">${esc(TERMS_LEDE)}</p>
  <p class="updated">Last updated 29 November 2026.</p>
  ${TERMS.map(([t, d]) => `<article><h3 id="${slug(t)}">${esc(t)}</h3><p>${esc(d)}</p></article>`).join('\n  ')}
  <ul class="doors" style="margin-top:3rem"><li><a class="door primary" href="/">Back to the Gate</a></li><li>${DOORS.email.replace('door primary', 'door')}</li></ul>
</main>
${footer}
<script type="module" src="/assets/app.js"></script>
</body>
</html>
`;
  writeFileSync('terms/index.html', termsPage.replace(' style="margin-top:3rem"', ''));

  mkdirSync('privacy', { recursive: true });
  const priv = `${head({ title: 'Privacy · Nile Hagen', description: 'This site sets no cookies, loads no trackers and stores nothing about you.', path: '/privacy/' })}
<body>
${chrome([['The gate', '/', '']], 'Privacy')}
<main class="notfound" id="gate">
  <h1 id="privacy">Privacy</h1>
  <p>This site sets no cookies, loads no trackers and stores nothing about you. The gate on the home page runs in your browser, and the key it signs with is made there and never sent anywhere.</p>
  <p>When you email ${EMAIL}, I read the message and reply from the same address. I keep the thread for as long as the conversation lasts and do not share it.</p>
  <p>The site is hosted on Vercel, which keeps standard server logs of requests.</p>
  <p>Those logs hold the address a request came from, the page asked for and the time. I do not read them to learn who you are, and I do not join them to anything else.</p>
  <p>The gate asks your browser to make a signing key when you press a button. The key lives in memory for as long as the tab is open. Close the tab and it is gone, because nothing writes it to disk, to a cookie or to a server.</p>
  <p>The rewrite you make in the record is held the same way. It is checked on your machine, and nothing about it leaves the page.</p>
  <p>The fonts, the scripts and the images all come from this site's own address. The page asks no other site for anything, so no other site learns that you visited.</p>
  <p>I do not run advertising, analytics, a newsletter list or a contact form. The only way to reach me is the email address above, and the only thing I keep is the mail you send.</p>
  <p>You can ask me to delete a thread at any time by writing to the same address. I will do it and confirm by reply.</p>
  <p>If this page changes, the date below changes with it.</p>
  <p>Last updated 29 November 2026.</p>
</main>
${footer}
<script type="module" src="/assets/app.js"></script>
</body>
</html>
`;
  writeFileSync('privacy/index.html', priv);
  const nf = `${head({ title: 'No page at this address · Nile Hagen', description: 'The gate is on the home page, and it runs in your browser.', path: '/404', noindex: true })}
<body>
${chrome([['The gate', '/', '']], 'No page at this address')}
<main class="notfound" id="gate">
  <h1 id="no-page-at-this-address">No page at this address</h1>
  <p>The gate is on the home page, and it runs in your browser.</p>
  <ul class="doors"><li><a class="door primary" href="/">Back to the Gate</a></li></ul>
</main>
${footer}
<script type="module" src="/assets/app.js"></script>
</body>
</html>
`;
  writeFileSync('404.html', nf);
  writeFileSync('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${ORIGIN}/</loc></url>\n  <url><loc>${ORIGIN}/terms/</loc></url>\n  <url><loc>${ORIGIN}/privacy/</loc></url>\n</urlset>\n`);
  writeFileSync('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);
  console.log(`built index, terms, 404 and a ${alg} example record of ${record.entries.length} entries`);
}
main();
