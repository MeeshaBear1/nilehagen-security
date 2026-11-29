// check-copy.mjs: every sentence the pages print is a sentence of build/COPY.md (CODE.md rule 4, derived lists).
// node scripts/check-copy.mjs   exit 0 clean, 1 with the lines that are not in the deck.
import { readFileSync } from 'node:fs';

const norm = (s) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim().toLowerCase();
const deck = norm(readFileSync('build/COPY.md', 'utf8'));
// Page furniture that is a URL, a name or a label of the chrome rather than prose.
const FREE = /^(nile hagen|menu|skip to the gate|chapters|↓|↓ five parts, one record|github\.com\/meeshabear1|nilehagen@gmail\.com|n|#|time|agent|action|answer|hash|signature|rewrite|entry|parent)$/;
let bad = 0, seen = 0;
for (const page of ['index.html', 'terms/index.html', 'privacy/index.html', '404.html']) {
  const html = readFileSync(page, 'utf8').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<head>[\s\S]*?<\/head>/, '').replace(/<tbody>[\s\S]*?<\/tbody>/, '').replace(/<dl class="receipt"[\s\S]*?<\/dl>/, '').replace(/<ol data-gate-requests[\s\S]*?<\/ol>/, '').replace(/<div data-gate-verdict[\s\S]*?<\/div>/, '').replace(/<output[\s\S]*?<\/output>/, '');
  for (const m of html.matchAll(/<(p|h1|h2|h3|li|a|b|span|small|button|th|caption)\b[^>]*>([^<]*(?:<a [^>]*>[^<]*<\/a>[^<]*)*)<\/\1>/g)) {
    const text = norm(m[2].replace(/<[^>]+>/g, ''));
    if (!text || FREE.test(text)) continue;
    seen++;
    if (!deck.includes(text)) { bad++; console.log(`not in COPY.md (${page}): ${text.slice(0, 110)}`); }
  }
}
console.log(bad ? `FAIL ${bad} of ${seen} strings` : `PASS ${seen} strings are all in build/COPY.md`);
process.exit(bad ? 1 : 0);
