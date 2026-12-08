// check-labels.mjs: the ring's perimeter carries exactly one text label per rule in gate.js, in its order, and no other
// words. The notch at twelve is a mark without words; its key sits under the subhead, off the perimeter.
// node scripts/check-labels.mjs [page.html]   exit 0 clean, 1 with the difference.
import { readFileSync } from 'node:fs';
import { RULES } from '../assets/gate.js';

const page = process.argv[2] || 'index.html';
const html = readFileSync(page, 'utf8');
const list = (html.match(/<ol class="ring-labels"[\s\S]*?<\/ol>/) || [''])[0];
const texts = [...list.matchAll(/<li\b([^>]*)>([\s\S]*?)<\/li>/g)].filter(([, , inner]) => inner.replace(/<[^>]+>/g, '').trim());
const named = texts.map(([, a]) => (a.match(/data-rule="([^"]+)"/) || [])[1]);
const want = RULES.map((r) => r.id);
const key = (html.match(/<p class="stage-key">([^<]+)<\/p>/) || [])[1];
const fail = [];
if (!list) fail.push(`${page} has no ring-labels list`);
if (texts.length !== want.length) fail.push(`${texts.length} text labels on the ring's perimeter, ${want.length} rules in gate.js`);
if (named.join() !== want.join()) fail.push(`perimeter labels read ${named.map((n) => n || '(not a rule)').join(', ')}; gate.js holds ${want.join(', ')}`);
if (!key) fail.push('no key for the notch under the subhead');
for (const f of fail) console.log(`FAIL ${f}`);
if (!fail.length) console.log(`PASS ${texts.length} text labels on the perimeter for ${want.length} rules in gate.js; the notch is a mark, keyed under the subhead: "${key}"`);
process.exit(fail.length ? 1 : 0);
