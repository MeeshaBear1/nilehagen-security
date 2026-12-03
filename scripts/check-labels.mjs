// check-labels.mjs: the ring labels as many rules as gate.js holds, in its order, and the notch is labelled as the notch.
// node scripts/check-labels.mjs [page.html]   exit 0 clean, 1 with the difference.
import { readFileSync } from 'node:fs';
import { RULES } from '../assets/gate.js';

const page = process.argv[2] || 'index.html';
const html = readFileSync(page, 'utf8');
const list = (html.match(/<ol class="ring-labels"[\s\S]*?<\/ol>/) || [''])[0];
const items = [...list.matchAll(/<li\b([^>]*)>/g)].map((m) => m[1]);
const marks = items.filter((a) => !/class="notch"/.test(a));
const named = marks.map((a) => (a.match(/data-rule="([^"]+)"/) || [])[1]);
const want = RULES.map((r) => r.id);
const notches = items.length - marks.length;
const fail = [];
if (!list) fail.push(`${page} has no ring-labels list`);
if (marks.length !== want.length) fail.push(`${marks.length} labelled rule marks on the ring, ${want.length} rules in gate.js`);
if (named.join() !== want.join()) fail.push(`rule marks read ${named.map((n) => n || '(unnamed)').join(', ')}; gate.js holds ${want.join(', ')}`);
if (notches !== 1) fail.push(`${notches} notch marks; the ring has one notch`);
for (const f of fail) console.log(`FAIL ${f}`);
if (!fail.length) console.log(`PASS ${marks.length} rule marks for ${want.length} rules in gate.js, and one notch`);
process.exit(fail.length ? 1 : 0);
