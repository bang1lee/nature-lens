import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const args = process.argv.slice(2);
const roundIdx = args.indexOf('--round');
const round = roundIdx >= 0 ? Number(args[roundIdx + 1]) || 1 : 1;
const skipLegacy = args.includes('--skip-legacy');
const runDir = path.join(root, '.harness2', 'runs', `round-${round}`);
const shotsDir = path.join(runDir, 'screenshots');
mkdirSync(shotsDir, { recursive: true });

function runStep(name, cmd, envExtra = {}) {
  const started = Date.now();
  const res = spawnSync(cmd, {
    cwd: root,
    shell: true,
    encoding: 'utf8',
    env: { ...process.env, ...envExtra },
    maxBuffer: 20 * 1024 * 1024,
  });
  return {
    name,
    cmd,
    passed: res.status === 0,
    exitCode: res.status ?? 1,
    durationMs: Date.now() - started,
    stdoutTail: (res.stdout || '').slice(-2500),
    stderrTail: (res.stderr || '').slice(-1500),
  };
}

const results = [];
results.push(runStep('verify_local', 'npm run verify:local'));

if (existsSync(path.join(root, 'tests', 'lens-vault-rls.mjs'))) {
  results.push(runStep('vault_rls_pglite', 'node tests/lens-vault-rls.mjs'));
}

const e2eMetricsPath = path.join(runDir, 'e2e-metrics.json');
if (existsSync(path.join(root, 'tests', 'lens-v2.playwright.config.ts'))) {
  results.push(
    runStep('lens_v2_e2e_axe', 'npx playwright test -c tests/lens-v2.playwright.config.ts', {
      HARNESS2_ROUND_DIR: runDir,
      HARNESS2_METRICS_PATH: e2eMetricsPath,
    }),
  );
}

if (!skipLegacy) {
  results.push(runStep('legacy_guest', 'npm run test:guest'));
  results.push(runStep('legacy_member', 'npm run test:member'));
}

let e2eMetrics = null;
if (existsSync(e2eMetricsPath)) {
  try {
    e2eMetrics = JSON.parse(readFileSync(e2eMetricsPath, 'utf8'));
  } catch {
    e2eMetrics = { parseError: true };
  }
}

const byName = Object.fromEntries(results.map((r) => [r.name, r]));
const invariants = {
  'INV-01': Boolean(e2eMetrics?.zeroCheckboxes === true),
  'INV-02': Boolean(e2eMetrics?.vaultRoundtripAndDelete === true),
  'INV-03': Boolean(e2eMetrics?.deepDiveAndQa === true),
  'INV-04': Boolean(e2eMetrics?.safetyClaimBlocked === true),
  'INV-05': Boolean(byName.verify_local?.passed),
  'INV-06': Boolean(byName.vault_rls_pglite?.passed ?? false),
  'INV-07': e2eMetrics?.axeViolations === 0,
  'INV-08': e2eMetrics?.maxOverflowPx === 0,
  'INV-09': Boolean(byName.verify_local?.passed),
  'INV-10': skipLegacy
    ? null
    : Boolean(byName.legacy_guest?.passed && byName.legacy_member?.passed),
};

const evaluated = Object.values(invariants).filter((v) => v !== null);
const passedCount = evaluated.filter(Boolean).length;

const probe = {
  round,
  timestamp: new Date().toISOString(),
  steps: results.map(({ name, passed, exitCode, durationMs }) => ({
    name,
    passed,
    exitCode,
    durationMs,
  })),
  e2eMetrics,
  invariants,
  invariantsPassed: passedCount,
  invariantsEvaluated: evaluated.length,
  overallPassed: results.every((r) => r.passed) && passedCount === evaluated.length,
};

writeFileSync(path.join(runDir, 'probe.json'), JSON.stringify(probe, null, 2) + '\n', 'utf8');
writeFileSync(path.join(runDir, 'step-logs.json'), JSON.stringify(results, null, 2) + '\n', 'utf8');
console.log(JSON.stringify(probe, null, 2));
if (!probe.overallPassed) process.exitCode = 1;
