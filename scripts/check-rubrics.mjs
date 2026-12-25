#!/usr/bin/env node
// Behavioral rubric checks for Nature Lens agent work (no dependencies).
//
//   node scripts/check-rubrics.mjs [--base REF] [--target SPEC] [--no-baseline] [--strict-base] [--fast] [--json]
//        [--record --cycle ID --ticket ID [--verdict CHECK=confirmed|overruled ...]]
//   node scripts/check-rubrics.mjs --evolve [--write]
//
// Checks live in .harness2/rubrics/checks.json and point at specs in
// docs/agents/rubrics.json. A required check in state "active" blocks
// (exit 1) only when the failure is new: the same check passes on --base,
// or the check belongs to the --target spec of this ticket. A failure that
// also happens on --base is "preexisting" and reported, not blocking.
// "probation" only reports; "dormant"/"retired" are skipped.
// --record appends one line per run to .harness2/rubrics/ledger.jsonl.
// --evolve proposes state changes from that ledger; --write applies them.
// Workers (Codex/Gemini) must not edit checks.json, ledger.jsonl or this file.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const CHECKS = '.harness2/rubrics/checks.json';
const LEDGER = '.harness2/rubrics/ledger.jsonl';
const SPECS = 'docs/agents/rubrics.json';

export const RULES = {
  promoteMinRuns: 5,      // probation -> active: at least this many recorded runs
  promoteMinConfirmed: 1, // ...with at least one flag a reviewer confirmed
  dormantAfterRuns: 20,   // active -> dormant: this many runs with no flag at all
  retireOverruled: 2,     // any state -> retired (proposal): flags overruled this often
};

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : fallback;
}
const has = (name) => process.argv.includes(name);
function all(name) {
  const out = [];
  process.argv.forEach((v, i) => { if (v === name && process.argv[i + 1]) out.push(process.argv[i + 1]); });
  return out;
}

export function loadChecks(path = CHECKS) {
  const data = JSON.parse(readFileSync(path, 'utf8'));
  const specs = existsSync(SPECS) ? new Set(JSON.parse(readFileSync(SPECS, 'utf8')).map((s) => s.id)) : null;
  for (const c of data.checks) {
    if (!c.id || !c.check || !['probation', 'active', 'dormant', 'retired'].includes(c.state)) throw new Error(`bad check: ${c.id}`);
    if (specs && c.spec && !specs.has(c.spec)) throw new Error(`check ${c.id} points at unknown spec ${c.spec}`);
  }
  return data;
}

export function readLedger(path = LEDGER) {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

/**
 * Pure: is this failure blocking?
 * @param {{state:string,required?:boolean,status:string,baseStatus?:string,spec?:string|null}} r
 * @param {string|null} [target]
 */
export function classify({ state, required, status, baseStatus, spec }, target) {
  if (status !== 'fail') return status;
  if (state !== 'active' || !required) return 'flag';
  if (target && spec === target) return 'blocking';
  return baseStatus === 'fail' ? 'preexisting' : 'blocking';
}

/** Check out --base in a throwaway worktree so diff-free checks can run there. */
function withBaseTree(base, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'rubric-base-'));
  const add = spawnSync('git', ['worktree', 'add', '--detach', '-f', dir, base], { encoding: 'utf8' });
  if (add.status !== 0) { rmSync(dir, { recursive: true, force: true }); return null; }
  try {
    if (existsSync('node_modules')) { try { symlinkSync(resolve('node_modules'), join(dir, 'node_modules')); } catch {} }
    return fn(dir);
  } finally {
    spawnSync('git', ['worktree', 'remove', '--force', dir]);
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Pure: propose lifecycle changes from ledger rows. */
export function proposeEvolution(checks, rows, rules = RULES) {
  const changes = [];
  for (const c of checks) {
    const runs = rows.map((r) => r.results?.find((x) => x.id === c.id)).filter((x) => x && x.status !== 'skipped');
    const flags = runs.filter((x) => x.status === 'fail');
    // Count distinct findings: the same flag seen again on the next run is not new evidence.
    const distinct = (list) => new Set(list.map((x) => (x.detail || '').trim() || `${x.id}`)).size;
    const confirmed = distinct(flags.filter((x) => x.verdict === 'confirmed'));
    const overruled = distinct(flags.filter((x) => x.verdict === 'overruled'));
    if (c.state !== 'retired' && overruled >= rules.retireOverruled) {
      changes.push({ id: c.id, from: c.state, to: 'retired', why: `${overruled} flags overruled by review` });
    } else if (c.state === 'probation' && runs.length >= rules.promoteMinRuns && confirmed >= rules.promoteMinConfirmed && overruled === 0) {
      changes.push({ id: c.id, from: 'probation', to: 'active', why: `${runs.length} runs, ${confirmed} distinct confirmed finding(s), 0 overruled` });
    } else if (c.state === 'active' && runs.length >= rules.dormantAfterRuns && flags.length === 0 && c.layer !== 'type') {
      changes.push({ id: c.id, from: 'active', to: 'dormant', why: `${runs.length} runs without a flag` });
    }
  }
  return changes;
}

function run(c, base, cwd = process.cwd()) {
  const started = Date.now();
  const r = spawnSync('bash', ['-c', c.check], { cwd, env: { ...process.env, NL_BASE: base }, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  const out = `${r.stdout || ''}${r.stderr || ''}`.trim().split('\n').slice(-6).join('\n');
  return { status: r.status === 0 ? 'pass' : 'fail', ms: Date.now() - started, detail: r.status === 0 ? '' : out.slice(0, 600) };
}

function main() {
  const data = loadChecks();
  if (has('--evolve')) {
    const changes = proposeEvolution(data.checks, readLedger());
    console.log(JSON.stringify({ rules: RULES, changes }, null, 2));
    if (has('--write') && changes.length) {
      for (const ch of changes) data.checks.find((c) => c.id === ch.id).state = ch.to;
      writeFileSync(CHECKS, `${JSON.stringify(data, null, 2)}\n`);
      console.error(`wrote ${changes.length} state change(s) to ${CHECKS}`);
    }
    return;
  }
  const base = arg('--base', process.env.NL_BASE || 'origin/main');
  const fast = has('--fast');
  const verdicts = Object.fromEntries(all('--verdict').map((v) => v.split('=')));
  const target = arg('--target');
  const results = [];
  for (const c of data.checks) {
    if (c.state === 'dormant' || c.state === 'retired' || (fast && (c.layer === 'test' || c.layer === 'type'))) {
      results.push({ id: c.id, spec: c.spec, state: c.state, status: 'skipped' });
      continue;
    }
    const r = run(c, base);
    results.push({ id: c.id, spec: c.spec, state: c.state, required: c.required, ...r, ...(verdicts[c.id] ? { verdict: verdicts[c.id] } : {}) });
  }
  // A blocking-candidate failure is re-run on --base to tell new from old.
  const candidates = results.filter((r) => r.status === 'fail' && r.state === 'active' && r.required && r.spec !== target);
  if (candidates.length && !has('--no-baseline')) {
    withBaseTree(base, (dir) => {
      for (const r of candidates) {
        const c = data.checks.find((x) => x.id === r.id);
        // Diff-based checks compare base with itself there, so they pass; that is correct (the change is new).
        r.baseStatus = run(c, base, dir).status;
      }
    });
  }
  for (const r of results) r.outcome = classify(r, target);
  const blocking = results.filter((r) => r.outcome === 'blocking');
  const report = results.filter((r) => r.outcome === 'flag');
  const preexisting = results.filter((r) => r.outcome === 'preexisting');
  const head = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
  const baseSha = spawnSync('git', ['rev-parse', '--short', base], { encoding: 'utf8' }).stdout.trim();
  // A branch that lacks commits of --base is judged against code it does not
  // contain: "preexisting" can then hide a real regression. Report it.
  const behind = Number(spawnSync('git', ['rev-list', '--count', `HEAD..${base}`], { encoding: 'utf8' }).stdout.trim() || 0);
  const summary = {
    at: new Date().toISOString(), head, base, baseSha, behindBase: behind,
    cycle: arg('--cycle'), ticket: arg('--ticket'),
    passed: results.filter((r) => r.status === 'pass').length,
    evaluated: results.filter((r) => r.status !== 'skipped').length,
    target, blocking: blocking.map((r) => r.id), preexisting: preexisting.map((r) => r.id), probationFlags: report.map((r) => r.id),
    results,
  };
  if (has('--record')) appendFileSync(LEDGER, `${JSON.stringify(summary)}\n`);
  if (has('--json')) console.log(JSON.stringify(summary, null, 2));
  else {
    for (const r of results) console.log(`${(r.outcome || r.status).padEnd(11)} ${r.state.padEnd(9)} ${r.id}${r.detail ? `\n         ${r.detail.replace(/\n/g, '\n         ')}` : ''}`);
    if (behind) console.log(`\nWARNING: HEAD is ${behind} commit(s) behind ${base} (${baseSha}). Merge ${base} first; results below may be wrong.`);
    console.log(`\n${summary.passed}/${summary.evaluated} passed · blocking: ${summary.blocking.join(', ') || 'none'} · preexisting: ${summary.preexisting.join(', ') || 'none'} · probation flags: ${summary.probationFlags.join(', ') || 'none'}`);
  }
  process.exitCode = blocking.length || (behind && has('--strict-base')) ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) main();
