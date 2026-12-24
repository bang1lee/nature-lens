// Project adapter for Antigravity's own /swarm. No independent task queue or scheduler.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { yearbookBrief } from './yearbook-brief.mjs';

class LocalSwarmError extends Error {}

const here = fileURLToPath(import.meta.url);
const root = resolve(dirname(here), '../..');

const sha = data => createHash('sha256').update(data).digest('hex');

export function planFor(id = randomUUID().slice(0, 8)) {
  return yearbookBrief(id);
}

export function launchBrief(plan, startedAt) {
  if (new Date(startedAt).toISOString() !== startedAt || plan.files.length) {
    throw new LocalSwarmError('가상 사례와 시작 시각을 확인하세요.');
  }
  return plan.command + ' 시작 ' + startedAt;
}

function checkRoute(settings, env) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)
    || ![undefined, false, 'off'].includes(settings.useG1Credits) || settings.gcp || settings.customModelsConfig
    || ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'ANTIGRAVITY_API_KEY', 'GOOGLE_GENAI_USE_VERTEXAI'].some(key => env[key])) {
    throw new LocalSwarmError('추가 결제 또는 별도 모델 경로를 배제하지 못했습니다.');
  }
}

export function checkSubscription(settings, buckets, env) {
  checkRoute(settings, env);
  const pct = {};
  for (const key of ['gemini-weekly', 'gemini-5h']) {
    const matching = buckets.filter(b => b.id === key);
    const fraction = matching[0]?.remaining_fraction;
    if (matching.length !== 1 || !Number.isFinite(fraction) || fraction < 0.05 || fraction > 1) {
      throw new LocalSwarmError('Gemini 구독 잔량을 확인할 수 없거나 5% 미만입니다.');
    }
    pct[key] = Math.floor(fraction * 100);
  }
  return pct;
}

function preflight(plan) {
  const settings = JSON.parse(readFileSync(join(homedir(), '.gemini/antigravity-cli/settings.json'), 'utf8'));
  checkRoute(settings, process.env);
  const query = (...args) => execFileSync('agy', args, {
    encoding: 'utf8', timeout: 35_000, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const usage = JSON.parse(query('usage', '--json'));
  const groups = usage.command?.data?.groups;
  const quota = checkSubscription(settings, groups?.find(g => g.name === 'Gemini Models')?.buckets ?? [], process.env);
  const models = new Set(query('models').split('\n').map(line => line.split(/\s+/)[0]));
  const required = [plan.coordinatorModel, ...plan.workerModels];
  for (const model of new Set(required)) {
    if (!models.has(model)) throw new LocalSwarmError('필수 모델을 찾지 못했습니다. ' + model);
  }
  return { version: query('--version').trim(), quota };
}

// Parse only visible board rows, never store a prompt, a model's text, a local path, or the message pane.
export function parseBoard(text) {
  const rows = text.split(/\r?\n/).map(row => row.trim());
  const header = /^Swarm board "([^"]{1,80})" · (\d+) posts?\b/.exec(rows[0]);
  if (!header) throw new LocalSwarmError('Antigravity의 /swarm board 전체 화면이 필요합니다.');
  const expected = { coordinator: 'Helium', observer: 'Helium', editor: 'Neon', verifier: 'Carbon' };
  const known = name => Object.hasOwn(expected, name);
  const total = Number(header[2]);
  const members = [];
  const posts = [];
  let rosterCount, waiting, postCount, section;
  for (const line of rows.slice(1)) {
    if (/^Message\s+·/.test(line)) break;
    const roster = /^Roster · (\d+) members?, (\d+) waiting/.exec(line);
    const count = /^Posts · (\d+) total/.exec(line);
    if (roster) {
      rosterCount = Number(roster[1]);
      waiting = Number(roster[2]);
      section = 'roster';
    } else if (count) {
      postCount = Number(count[1]);
      section = 'posts';
    } else if (section === 'roster') {
      const match = /^>?\s*(?:🐝\s*)?([\w-]+)\s+Gemini (?:4 )?(Neon|Carbon|Helium) \((XHigh|High)\)\s+.*?\b(working|waiting|killed)\b/.exec(line);
      if (match && known(match[1]) && match[3] === (match[2] === 'Helium' ? 'XHigh' : 'High')) {
        members.push({ role: match[1], model: match[2], state: match[4] });
      }
    } else if (section === 'posts') {
      // agy renders yesterday's posts with a month and day when the same board is resumed.
      const match = /^>?\s*#(\d+)\s+((?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(?:0?[1-9]|[12]\d|3[01])\s+)?(?:[01]\d|2[0-3]):[0-5]\d)\s+([\w-]+)\s+(.*)/.exec(line);
      if (match && known(match[3])) {
        const prefix = /^(?:@[\w-]+\s+)+/.exec(match[4])?.[0] ?? '';
        const to = Array.from(prefix.matchAll(/@([\w-]+)\b/g), m => m[1]).filter(known);
        posts.push({ number: Number(match[1]), time: match[2], role: match[3], to: [...new Set(to)], done: /^\[done\](?:\s|$)/.test(match[4].slice(prefix.length)) });
      }
    }
  }
  const allPresent = members.length === rosterCount && new Set(members.map(m => m.role)).size === rosterCount
    && Object.entries(expected).every(([role, model]) => members.some(m => m.role === role && m.model === model));
  const complete = total === postCount && total === posts.length && posts.every((p, i) => p.number === i + 1);
  const reported = /^NL yearbook [a-f0-9]{8}$/.test(header[1]) && complete && allPresent && waiting === rosterCount && members.every(m => m.state === 'waiting')
    && ['observer', 'editor', 'verifier'].every(role => {
      const assigned = posts.findLast(p => p.role === 'coordinator' && p.to.includes(role));
      return assigned && posts.some(p => p.role === role && p.done && p.to.includes('coordinator') && p.number > assigned.number);
    })
    && posts.at(-1)?.role === 'verifier'
    && posts.at(-1).done && posts.at(-1).to.includes('coordinator');
  return { total, members, posts, reported: Boolean(reported), titleHash: sha(header[1]) };
}

const runDir = id => join(root, '.harness2/runs', 'google-' + id);
const stamp = () => new Date().toISOString();
const save = (path, obj) => writeFileSync(path, JSON.stringify(obj, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

function start(plan) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new LocalSwarmError('전용 대화형 터미널에서 실행하세요.');
  const { version, quota } = preflight(plan);
  const dir = runDir(plan.id);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const copy = mkdtempSync(join(tmpdir(), 'nl-google-'));
  try {
    const startedAt = stamp();
    const brief = launchBrief(plan, startedAt);
    const { command, ...manifest } = plan;
    save(join(dir, 'input.json'), {
      ...manifest, startedAt, head: git('rev-parse', 'HEAD'), branch: git('branch', '--show-current'), version, quota,
    });
    console.log('기획 전용 · 파일 전달 없음', plan.title);
    const child = spawnSync('agy', ['--model', plan.coordinatorModel, '--mode', 'plan', '-i', brief], {
      cwd: copy, stdio: 'inherit',
    });
    if (child.error || child.status !== 0) throw new LocalSwarmError('Antigravity 실행이 중단되었습니다. 같은 게시판 상태부터 확인하세요.');
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

function main(args) {
  const [mode = 'plan', id] = args;
  if (mode === 'record' && args.length === 2) {
    const plan = planFor(id);
    const dir = runDir(id);
    const input = JSON.parse(readFileSync(join(dir, 'input.json'), 'utf8'));
    const result = parseBoard(readFileSync(0, 'utf8'));
    if (input.id !== id || input.scope !== plan.scope || result.titleHash !== sha(plan.title)
      || input.fingerprint !== plan.fingerprint || input.head !== git('rev-parse', 'HEAD') || input.branch !== git('branch', '--show-current')) {
      throw new LocalSwarmError('다른 게시판이거나 입력 파일 또는 Git 기준이 바뀌었습니다.');
    }
    save(join(dir, 'board-' + Date.now() + '.json'), { ...result, recordedAt: stamp(), fingerprint: input.fingerprint });
    console.log('공개 글', result.total, '건 ·', result.reported ? '보고 수신. 독립 검사 필요' : '불완전. 게시판과 대조 필요');
    if (!result.reported) process.exitCode = 2;
    return;
  }
  if (args.length > 1 || !['plan','preflight','inspect','start'].includes(mode)) {
    throw new LocalSwarmError('사용법: plan | preflight | inspect | start | record <id>');
  }
  if (mode === 'inspect') {
    const result = parseBoard(readFileSync(0, 'utf8'));
    console.log(JSON.stringify(result, null, 2));
    if (!result.reported) process.exitCode = 2;
    return;
  }
  const plan = planFor();
  if (mode === 'preflight') return console.log(JSON.stringify(preflight(plan)));
  if (mode === 'start') return start(plan);
  console.log(JSON.stringify(plan, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === here) {
  try { main(process.argv.slice(2)); }
  catch (error) {
    console.error(error instanceof LocalSwarmError
      ? error.message : '로컬 Google CLI, 지정한 파일과 실행 번호를 확인하세요.');
    process.exitCode = 1;
  }
}
