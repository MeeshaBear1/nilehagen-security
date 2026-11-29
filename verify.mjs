#!/usr/bin/env node
// verify.mjs: checks a record downloaded from the gate, offline, with Node 20 or newer.
//   node verify.mjs gate-record.json
// Exit 0 when every link holds, 1 at the first broken link, 2 when the file cannot be read.
import { readFile } from 'node:fs/promises';
import { verifyRecord } from './assets/gate.js';

const file = process.argv[2];
if (!file) {
  console.error('Usage: node verify.mjs <gate-record.json>');
  process.exit(2);
}

let record;
try {
  record = JSON.parse(await readFile(file, 'utf8'));
} catch (err) {
  console.error(`Cannot read ${file}: ${err.message}. Download the record from the page again.`);
  process.exit(2);
}
if (record.format !== 'gate-record/1' || !Array.isArray(record.entries) || !record.publicKey) {
  console.error(`${file} is not a gate record: it needs format gate-record/1, a publicKey and an entries list.`);
  process.exit(2);
}

const broken = await verifyRecord(record);
if (broken) {
  console.log(`BROKEN at entry ${broken.seq}: ${broken.reason}.`);
  process.exit(1);
}
console.log(`VERIFIED ${record.entries.length} entries, signed with ${record.alg}, every link intact.`);
