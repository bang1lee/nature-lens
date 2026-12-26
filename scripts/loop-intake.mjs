#!/usr/bin/env node
// Idea intake for the agent loop (no dependencies).
//
//   node scripts/loop-intake.mjs add --source user|research|muse|review --text "..." [--spec ID] [--area lens|yearbook|camp|homepage|harness|server]
//   node scripts/loop-intake.mjs from-note FILE --source research     # pulls "아이디어 후보:" and "따라 쓰기:" lines
//   node scripts/loop-intake.mjs digest FILE [--top 5] [--json]        # clusters and pre-scores a research note (research lane)
//   node scripts/loop-intake.mjs triage ID --status ready|parked|rejected [--why "..."] [--owns "glob,glob"] [--spec ID] [--ux 0-3]
//   node scripts/loop-intake.mjs next          # the ready ticket the loop takes next
//   node scripts/loop-intake.mjs list [--status S]
//   node scripts/loop-intake.mjs decisions      # Banglee's standing decisions the loop checks ideas against
//
// Every idea becomes a "candidate" ticket. Only a reviewer moves it to
// "ready" (with owned files and a target spec), so research notes and other
// agents' replies are data, never instructions. A ticket that touches photo or
// location transmission must target consent-before-transmit@1.
// An idea that conflicts with one of Banglee's standing decisions
// (.harness2/loop/decisions.json) is flagged and can't be made ready.
// Since 12-27 the loop serves user experience first (Banglee): every ticket
// carries ux 0-3 and the next ticket is the highest ux, then the source rank.
//   3 the observation loop itself: fewer taps, faster result, a small delight, a reason to come back
//   2 makes that loop faster or steadier     1 neutral (infra, safety, tooling)
//   0 adds settings, options or text: deferred
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const FILE = '.harness2/loop/backlog.json';
const DECISIONS = '.harness2/loop/decisions.json';
const SOURCES = ['user', 'research', 'muse', 'review'];
const STATUSES = ['candidate', 'ready', 'in-progress', 'done', 'parked', 'rejected'];
const AREAS = ['lens', 'yearbook', 'camp', 'homepage', 'harness', 'server', 'identification'];

export function load(path = FILE) {
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { version: 1, tickets: [] };
}
/**
 * Pure: first guess at a ticket's ux tier from its wording. The reviewer
 * sets the real value at triage (--ux).
 * @param {string} text
 */
export function uxHint(text) {
  const t = String(text || '');
  if (/설정|옵션|선택지|토글|안내 문구|설명 추가/.test(t)) return 0;
  if (/탭 수|한 번에|바로|빠르|다시 찍|같은 나무|계절|발견|기쁨|모으|이어 관찰|첫 관찰/.test(t)) return 2;
  return 1;
}

/** @returns {{id:string,all:string[][]}[]} */
export function loadDecisions(path = DECISIONS) {
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')).decisions || [] : [];
}

/**
 * Pure: ids of the decisions an idea runs into. A decision is hit when the
 * text contains at least one word from every group in its "all" list.
 * @param {string} text
 * @param {{id:string,all:string[][]}[]} decisions
 */
export function conflictsWith(text, decisions = []) {
  const t = String(text || '').toLowerCase();
  return decisions.filter((d) => d.all.length && d.all.every((group) => group.some((w) => t.includes(w.toLowerCase())))).map((d) => d.id);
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
export function addIdea(data, { source, text, spec = null, area = null, at = new Date().toISOString() }, decisions = []) {
  if (!SOURCES.includes(source)) throw new Error(`source must be one of ${SOURCES.join(', ')}`);
  const clean = String(text || '').trim().replace(/\s+/g, ' ');
  if (clean.length < 4 || clean.length > 400) throw new Error('idea text must be 4-400 characters');
  if (area && !AREAS.includes(area)) throw new Error(`area must be one of ${AREAS.join(', ')}`);
  const id = ideaId(clean);
  if (data.tickets.some((t) => t.id === id)) return { data, id, added: false };
  const touchesPrivacy = /사진|위치|GPS|좌표|photo|location/i.test(clean);
  data.tickets.push({
    id, status: 'candidate', source, area, text: clean, spec: spec || (touchesPrivacy ? 'consent-before-transmit@1' : null),
    owns: [], why: '', addedAt: at, updatedAt: at, pr: null, conflicts: conflictsWith(clean, decisions), ux: uxHint(clean),
  });
  return { data, id, added: true };
}

/** Pure: lines that start with "아이디어 후보:" in a research note. */
export function ideasFromNote(markdown) {
  return markdown.split('\n').map((l) => l.replace(/^\s*[-*]\s*/, '').trim())
    .filter((l) => l.startsWith('아이디어 후보:')).map((l) => l.slice('아이디어 후보:'.length).trim()).filter(Boolean);
}

/**
 * Pure: every candidate line in a research note, with the date of the
 * section it sits under ("## 리서치 2026-12-27"). "따라 쓰기:" lines are
 * harness-playbook ideas (how someone else runs their agent loop).
 * @param {string} markdown
 * @returns {{kind:'idea'|'follow',text:string,day:string|null}[]}
 */
export function noteLines(markdown) {
  /** @type {{kind:'idea'|'follow',text:string,day:string|null}[]} */
  const out = [];
  let day = null;
  for (const raw of markdown.split('\n')) {
    const heading = raw.match(/^#{1,6}\s.*?(\d{4}-\d{2}-\d{2})/);
    if (heading) { day = heading[1]; continue; }
    const l = raw.replace(/^\s*[-*]\s*/, '').trim();
    for (const [prefix, kind] of /** @type {const} */ ([['아이디어 후보:', 'idea'], ['따라 쓰기:', 'follow']])) {
      if (l.startsWith(prefix)) {
        const text = l.slice(prefix.length).trim().replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
        if (text) out.push({ kind, text, day });
      }
    }
  }
  return out;
}

/** @param {string} s */
function bigrams(s) {
  const t = s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const set = new Set();
  for (let i = 0; i < t.length - 1; i++) set.add(t.slice(i, i + 2));
  return set;
}
/** Pure: character-bigram overlap, 0..1. Works for Korean without a tokenizer. */
export function similarity(a, b) {
  const A = bigrams(a), B = bigrams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

const AREA_WORDS = {
  lens: /렌즈|식별|카메라|촬영/, yearbook: /도감|연감|계절|같은 나무|수피/, camp: /캠프|보드|아이|청소년|큰 화면/,
  homepage: /홈페이지|뉴리프|소개|커뮤니티/, harness: /하네스|루프|에이전트|루브릭|평가|eval|harness|agent/i,
  server: /서버|worker|durable|저장|동기화/i, identification: /식별 ?api|pl@?ntnet|정확도|보정|모델/i,
};
const SPEC_WORDS = {
  'consent-before-transmit@1': /사진|위치|gps|좌표|얼굴|photo|location/i,
  'claim-within-evidence@1': /식별|정확도|확신|종 이름|confidence/i,
  'review-before-publish@1': /배포|공개|게시|홍보|광고|publish|deploy/i,
};

/**
 * Pure: the research lane's deterministic first pass. Groups near-duplicate
 * lines, then ranks groups. The score only orders the reading list for the
 * reviewer; it never makes a ticket ready.
 *   +2 per extra day the idea came back, +1 per extra line,
 *   +1 if it fits a product area, +1 for a harness "따라 쓰기" line,
 *   flags (no score): spec it must target, cost (paid/subscription), people (names a person).
 * @param {{kind:'idea'|'follow',text:string,day:string|null}[]} lines
 * @param {{threshold?:number,decisions?:{id:string,all:string[][]}[]}} [opts]
 */
export function digest(lines, { threshold = 0.45, decisions = [] } = {}) {
  /** @type {{lines:typeof lines}[]} */
  const groups = [];
  for (const line of lines) {
    const g = groups.find((x) => x.lines.some((y) => y.kind === line.kind && similarity(y.text, line.text) >= threshold));
    if (g) g.lines.push(line); else groups.push({ lines: [line] });
  }
  return groups.map(({ lines: ls }) => {
    const head = ls[ls.length - 1];
    const all = ls.map((l) => l.text).join(' ');
    const days = new Set(ls.map((l) => l.day).filter(Boolean));
    const areas = Object.entries(AREA_WORDS).filter(([, re]) => re.test(all)).map(([a]) => a);
    const specs = Object.entries(SPEC_WORDS).filter(([, re]) => re.test(all)).map(([s]) => s);
    const flags = [];
    if (/유료|구독|결제|과금|paid|pricing/i.test(all)) flags.push('cost');
    if (head.kind === 'follow') flags.push('playbook');
    for (const d of conflictsWith(all, decisions)) flags.push(`decision:${d}`);
    const score = 2 * Math.max(0, days.size - 1) + (ls.length - 1) + (areas.some((a) => a !== 'harness') ? 1 : 0) + (head.kind === 'follow' ? 1 : 0);
    return { id: ideaId(head.text), kind: head.kind, text: head.text, seen: ls.length, days: [...days].sort(), areas, specs, flags, score };
  }).sort((a, b) => b.score - a.score || (b.days.at(-1) || '').localeCompare(a.days.at(-1) || ''));
}

/**
 * Pure: reviewer decision. "ready" needs owned files.
 * @param {{version:number,tickets:any[]}} data
 * @param {string} id
 * @param {{status:string,why?:string,owns?:string[]|null,spec?:string|null,ux?:number|string|null,at?:string}} decision
 */
export function triage(data, id, { status, why = '', owns = null, spec = null, ux = null, at = new Date().toISOString() }) {
  const t = data.tickets.find((x) => x.id === id);
  if (!t) throw new Error(`no ticket ${id}`);
  if (!STATUSES.includes(status)) throw new Error(`status must be one of ${STATUSES.join(', ')}`);
  if (owns) t.owns = owns;
  if (spec) t.spec = spec;
  if (ux !== null && ux !== undefined) {
    if (![0, 1, 2, 3].includes(Number(ux))) throw new Error('ux must be 0, 1, 2 or 3');
    t.ux = Number(ux);
  }
  if (status === 'ready' && !t.owns.length) throw new Error('a ready ticket needs owned files (--owns)');
  if (status === 'ready' && t.conflicts?.length) throw new Error(`conflicts with Banglee's decision ${t.conflicts.join(', ')}: park it or ask Banglee first`);
  if (status === 'ready' && t.owns.some((g) => /^\.harness2\/(guardrails|rubrics)|^\.harness2\/loop\/(failures|decisions)|^scripts\/(check-rubrics|loop-cycle)|^docs\/agents\/rubrics/.test(g)))
    throw new Error('workers may not own the guardrails, rubric checks or specs');
  t.status = status; t.why = why || t.why; t.updatedAt = at;
  return data;
}

/**
 * Pure: next ready ticket: highest ux first, then the person's ideas, then oldest.
 * @param {{version:number,tickets:any[]}} data
 */
export function nextTicket(data) {
  const rank = { user: 0, review: 1, muse: 2, research: 3 };
  const ux = (t) => (typeof t.ux === 'number' ? t.ux : uxHint(t.text));
  return data.tickets.filter((t) => t.status === 'ready')
    .sort((a, b) => ux(b) - ux(a) || rank[a.source] - rank[b.source] || a.addedAt.localeCompare(b.addedAt))[0] || null;
}

function arg(name) { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; }

function main() {
  const [cmd, first] = process.argv.slice(2);
  const data = load();
  const decisions = loadDecisions();
  if (cmd === 'add') {
    const r = addIdea(data, { source: arg('--source'), text: arg('--text'), spec: arg('--spec'), area: arg('--area') }, decisions);
    save(r.data); console.log(r.added ? `added ${r.id}` : `already there ${r.id}`);
  } else if (cmd === 'from-note') {
    const source = arg('--source') || 'research';
    let n = 0;
    for (const l of noteLines(readFileSync(first, 'utf8'))) {
      if (addIdea(data, { source, text: l.kind === 'follow' ? `[따라 쓰기] ${l.text}` : l.text, area: l.kind === 'follow' ? 'harness' : null }, decisions).added) n++;
    }
    save(data); console.log(`added ${n} candidate(s)`);
  } else if (cmd === 'digest') {
    const top = Number(arg('--top') || 5);
    const ranked = digest(noteLines(readFileSync(first, 'utf8')), { decisions }).slice(0, top);
    if (process.argv.includes('--json')) console.log(JSON.stringify(ranked, null, 2));
    else for (const r of ranked) console.log(`${String(r.score).padStart(2)} ${r.kind.padEnd(6)} ×${r.seen} ${r.text}${r.specs.length ? `  [${r.specs.join(',')}]` : ''}${r.flags.length ? `  {${r.flags.join(',')}}` : ''}`);
  } else if (cmd === 'triage') {
    triage(data, first, { status: arg('--status'), why: arg('--why') || '', owns: arg('--owns')?.split(',').map((s) => s.trim()).filter(Boolean) || null, spec: arg('--spec'), ux: arg('--ux') });
    save(data); console.log(`${first} → ${arg('--status')}`);
  } else if (cmd === 'decisions') {
    for (const d of decisions) console.log(`${d.id} (${d.date}) ${d.text}`);
  } else if (cmd === 'next') {
    console.log(JSON.stringify(nextTicket(data), null, 2));
  } else if (cmd === 'list') {
    const s = arg('--status');
    for (const t of data.tickets.filter((x) => !s || x.status === s)) console.log(`${t.id} ${t.status.padEnd(11)} ux${typeof t.ux === 'number' ? t.ux : uxHint(t.text)} ${t.source.padEnd(8)} ${t.text}`);
  } else {
    console.log('usage: add | from-note FILE | digest FILE | triage ID | next | list | decisions');
    process.exitCode = 1;
  }
}
if (import.meta.url === `file://${process.argv[1]}`) main();
