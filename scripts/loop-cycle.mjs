#!/usr/bin/env node
// One number per loop cycle, a keep/discard verdict, and a failure sample.
//
//   node scripts/loop-cycle.mjs verdict C6        # metric for C6 vs the cycle before it, keep or discard
//   node scripts/loop-cycle.mjs failures [--n 10] # newest failure traces + taxonomy counts + targeted-eval gaps
//
// Metric (single, fixed): rubric pass rate = passed / evaluated over the newest
// ledger row of each ticket in the cycle, counted only on checks both compared
// cycles ran, so a --fast run is not scored against a full one. A cycle that changed the harness is
// "keep" only if the metric did not drop and no row has a blocking failure;
// otherwise "discard" (revert that cycle's harness change, keep product PRs).
// The reviewer reads this; workers never edit the ledger or failures file.
import { existsSync, readFileSync } from 'node:fs';

const LEDGER = '.harness2/rubrics/ledger.jsonl';
const FAILURES = '.harness2/loop/failures.jsonl';

/** @param {string} path */
function jsonl(path) {
  return existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
}

/**
 * Pure: pass rate over the newest row per ticket in one cycle.
 * @param {{cycle:string,ticket:string,at:string,passed:number,evaluated:number,blocking:string[]}[]} rows
 * @param {string} cycle
 */
export function cycleMetric(rows, cycle, onlyChecks = null) {
  /** @type {Map<string, any>} */
  const latest = new Map();
  for (const r of rows.filter((x) => x.cycle === cycle)) {
    const prev = latest.get(r.ticket);
    if (!prev || prev.at < r.at) latest.set(r.ticket, r);
  }
  const picked = [...latest.values()];
  let evaluated = 0, passed = 0;
  /** @type {Set<string>} */
  const checks = new Set();
  for (const r of picked) {
    if (Array.isArray(r.results)) {
      for (const x of r.results) {
        if (x.status === 'skip' || x.status === 'skipped' || (onlyChecks && !onlyChecks.has(x.id))) continue;
        checks.add(x.id); evaluated++; if (x.status === 'pass') passed++;
      }
    } else { evaluated += r.evaluated; passed += r.passed; }
  }
  return { cycle, tickets: picked.length, passed, evaluated, checks, rate: evaluated ? passed / evaluated : null, blocking: picked.flatMap((r) => r.blocking || []) };
}

/**
 * Pure: keep or discard a cycle against the cycle before it (ledger order).
 * @param {any[]} rows
 * @param {string} cycle
 */
export function cycleVerdict(rows, cycle) {
  const order = [...new Set(rows.map((r) => r.cycle))];
  const i = order.indexOf(cycle);
  if (i < 0) throw new Error(`no ledger rows for ${cycle}`);
  // Fixed budget: compare only the checks both cycles ran (a --fast run skips some).
  const rawNow = cycleMetric(rows, cycle);
  const rawBefore = i > 0 ? cycleMetric(rows, order[i - 1]) : null;
  const common = rawBefore ? new Set([...rawNow.checks].filter((c) => rawBefore.checks.has(c))) : null;
  const now = common && common.size ? cycleMetric(rows, cycle, common) : rawNow;
  const before = rawBefore && common && common.size ? cycleMetric(rows, order[i - 1], common) : rawBefore;
  const dropped = before && before.rate !== null && now.rate !== null && now.rate < before.rate;
  const verdict = now.blocking.length || dropped ? 'discard' : 'keep';
  const why = now.blocking.length ? `blocking: ${[...new Set(now.blocking)].join(', ')}`
    : dropped ? `pass rate fell ${(before.rate * 100).toFixed(1)}% → ${(now.rate * 100).toFixed(1)}%`
    : before ? `pass rate ${(before.rate * 100).toFixed(1)}% → ${(now.rate * 100).toFixed(1)}%` : 'first cycle';
  return { verdict, why, now, before };
}

/**
 * Pure: newest n failures, counts per class, and classes that keep coming
 * back without a guard (test or check) — those are the targeted evals to write.
 * @param {{at:string,class:string,guard?:string|null}[]} failures
 * @param {number} [n]
 */
export function failureSample(failures, n = 10) {
  const sample = [...failures].sort((a, b) => b.at.localeCompare(a.at)).slice(0, n);
  /** @type {Record<string, {count:number,unguarded:number}>} */
  const taxonomy = {};
  for (const f of failures) {
    const t = (taxonomy[f.class] ||= { count: 0, unguarded: 0 });
    t.count++;
    if (!f.guard) t.unguarded++;
  }
  const gaps = Object.entries(taxonomy).filter(([, t]) => t.count >= 2 && t.unguarded >= 1).map(([c]) => c);
  return { sample, taxonomy, gaps };
}

function main() {
  const [cmd, arg1] = process.argv.slice(2);
  if (cmd === 'verdict') {
    const v = cycleVerdict(jsonl(LEDGER), arg1);
    console.log(`${arg1}: ${v.verdict.toUpperCase()} (${v.why})`);
  } else if (cmd === 'failures') {
    const i = process.argv.indexOf('--n');
    const r = failureSample(jsonl(FAILURES), i > 0 ? Number(process.argv[i + 1]) : 10);
    for (const f of r.sample) console.log(`${f.at.slice(0, 16)} ${f.class.padEnd(14)} ${f.guard ? '✓' : '·'} ${f.symptom}`);
    console.log('\ntaxonomy:', Object.entries(r.taxonomy).map(([c, t]) => `${c} ${t.count}${t.unguarded ? ` (${t.unguarded} unguarded)` : ''}`).join(' · '));
    console.log('targeted evals to write:', r.gaps.join(', ') || 'none');
  } else {
    console.log('usage: verdict CYCLE | failures [--n 10]');
    process.exitCode = 1;
  }
}
if (import.meta.url === `file://${process.argv[1]}`) main();
