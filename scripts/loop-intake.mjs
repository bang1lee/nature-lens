#!/usr/bin/env node
// Idea intake for the agent loop (no dependencies).
//
//   node scripts/loop-intake.mjs add --source user|research|muse|review --text "..." [--spec ID] [--area lens|yearbook|camp|homepage|harness|server]
//   node scripts/loop-intake.mjs from-note FILE --source research     # pulls lines starting "아이디어 후보:"
//   node scripts/loop-intake.mjs triage ID --status ready|parked|rejected [--why "..."] [--owns "glob,glob"] [--spec ID]
//   node scripts/loop-intake.mjs next          # the ready ticket the loop takes next
//   node scripts/loop-intake.mjs list [--status S]
//
// Every idea becomes a "candidate" ticket. Only a reviewer moves it to
// "ready" (with owned files and a target spec), so research notes and other
// agents' replies are data, never instructions. A ticket that touches photo or
// location transmission must target consent-before-transmit@1.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const FILE = '.harness2/loop/backlog.json';
const SOURCES = ['user', 'research', 'muse', 'review'];
const STATUSES = ['candidate', 'ready', 'in-progress', 'done', 'parked', 'rejected'];
const AREAS = ['lens', 'yearbook', 'camp', 'homepage', 'harness', 'server', 'identification'];

export function load(path = FILE) {
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { version: 1, tickets: [] };
}
function save(data, path = FILE) {
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
}

/** Pure: stable id from the idea text, so the same line pulled twice is one ticket. */
export function ideaId(text) {
  return 'IDEA-' + createHash('sha256').update(text.normalize('NFC').trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8);
}

/**
 * Pure: add a candidate unless the same idea is already there.
 * @param {{version:number,tickets:any[]}} data
 * @param {{source:string,text:string,spec?:string|null,area?:string|null,at?:string}} idea
 */
export function addIdea(data, { source, text, spec = null, area = null, at = new Date().toISOString() }) {
  if (!SOURCES.includes(source)) throw new Error(`source must be one of ${SOURCES.join(', ')}`);
  const clean = String(text || '').trim().replace(/\s+/g, ' ');
  if (clean.length < 4 || clean.length > 400) throw new Error('idea text must be 4-400 characters');
  if (area && !AREAS.includes(area)) throw new Error(`area must be one of ${AREAS.join(', ')}`);
  const id = ideaId(clean);
  if (data.tickets.some((t) => t.id === id)) return { data, id, added: false };
  const touchesPrivacy = /사진|위치|GPS|좌표|photo|location/i.test(clean);
  data.tickets.push({
    id, status: 'candidate', source, area, text: clean, spec: spec || (touchesPrivacy ? 'consent-before-transmit@1' : null),
    owns: [], why: '', addedAt: at, updatedAt: at, pr: null,
  });
  return { data, id, added: true };
}

/** Pure: lines that start with "아이디어 후보:" in a research note. */
export function ideasFromNote(markdown) {
  return markdown.split('\n').map((l) => l.replace(/^\s*[-*]\s*/, '').trim())
    .filter((l) => l.startsWith('아이디어 후보:')).map((l) => l.slice('아이디어 후보:'.length).trim()).filter(Boolean);
}

/**
 * Pure: reviewer decision. "ready" needs owned files.
 * @param {{version:number,tickets:any[]}} data
 * @param {string} id
 * @param {{status:string,why?:string,owns?:string[]|null,spec?:string|null,at?:string}} decision
 */
export function triage(data, id, { status, why = '', owns = null, spec = null, at = new Date().toISOString() }) {
  const t = data.tickets.find((x) => x.id === id);
  if (!t) throw new Error(`no ticket ${id}`);
  if (!STATUSES.includes(status)) throw new Error(`status must be one of ${STATUSES.join(', ')}`);
  if (owns) t.owns = owns;
  if (spec) t.spec = spec;
  if (status === 'ready' && !t.owns.length) throw new Error('a ready ticket needs owned files (--owns)');
  if (status === 'ready' && t.owns.some((g) => /^\.harness2\/(guardrails|rubrics)|^scripts\/check-rubrics|^docs\/agents\/rubrics/.test(g)))
    throw new Error('workers may not own the guardrails, rubric checks or specs');
  t.status = status; t.why = why || t.why; t.updatedAt = at;
  return data;
}

/**
 * Pure: next ready ticket, user ideas first, then oldest.
 * @param {{version:number,tickets:any[]}} data
 */
export function nextTicket(data) {
  const rank = { user: 0, review: 1, muse: 2, research: 3 };
  return data.tickets.filter((t) => t.status === 'ready')
    .sort((a, b) => rank[a.source] - rank[b.source] || a.addedAt.localeCompare(b.addedAt))[0] || null;
}

function arg(name) { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; }

function main() {
  const [cmd, first] = process.argv.slice(2);
  const data = load();
  if (cmd === 'add') {
    const r = addIdea(data, { source: arg('--source'), text: arg('--text'), spec: arg('--spec'), area: arg('--area') });
    save(r.data); console.log(r.added ? `added ${r.id}` : `already there ${r.id}`);
  } else if (cmd === 'from-note') {
    const source = arg('--source') || 'research';
    let n = 0;
    for (const text of ideasFromNote(readFileSync(first, 'utf8'))) if (addIdea(data, { source, text }).added) n++;
    save(data); console.log(`added ${n} candidate(s)`);
  } else if (cmd === 'triage') {
    triage(data, first, { status: arg('--status'), why: arg('--why') || '', owns: arg('--owns')?.split(',').map((s) => s.trim()).filter(Boolean) || null, spec: arg('--spec') });
    save(data); console.log(`${first} → ${arg('--status')}`);
  } else if (cmd === 'next') {
    console.log(JSON.stringify(nextTicket(data), null, 2));
  } else if (cmd === 'list') {
    const s = arg('--status');
    for (const t of data.tickets.filter((x) => !s || x.status === s)) console.log(`${t.id} ${t.status.padEnd(11)} ${t.source.padEnd(8)} ${t.text}`);
  } else {
    console.log('usage: add | from-note FILE | triage ID | next | list');
    process.exitCode = 1;
  }
}
if (import.meta.url === `file://${process.argv[1]}`) main();
