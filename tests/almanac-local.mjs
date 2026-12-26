// Real local Worker + SQLite with a new disposable storage directory for each suite.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';

export const EXPORT_TOKEN = 'test-operator-export-token-0123456789abcdef';

export async function localBook({ assets = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'nl-book-'));
  const config = JSON.parse(await readFile('wrangler.yearbook.jsonc', 'utf8'));
  config.main = resolve(config.main);
  if (assets) {
    config.assets.directory = resolve(config.assets.directory);
    const doc = await readFile(join(config.assets.directory, 'index.html'), 'utf8');
    if (!doc.includes('yb-shell')) throw Error('Run npm run build:yearbook before the browser suite.');
  } else delete config.assets;
  // Disposable test secret for the operator-only export.
  config.vars = { ...(config.vars || {}), ADMIN_EXPORT_TOKEN: EXPORT_TOKEN };
  await writeFile(join(dir, 'wrangler.json'), JSON.stringify(config));
  const portProbe = createServer();
  await new Promise((done) => portProbe.listen(0, '127.0.0.1', done));
  const { port } = portProbe.address();
  await new Promise((done) => portProbe.close(done));
  const base = 'http://127.0.0.1:' + port;
  const child = spawn(
    process.execPath,
    [
      resolve('node_modules/wrangler/bin/wrangler.js'),
      'dev',
      '--local',
      '--port',
      String(port),
      '--ip',
      '127.0.0.1',
      '--inspector-port',
      '0',
      '--persist-to',
      join(dir, 'db'),
      '--config',
      join(dir, 'wrangler.json'),
    ],
    {
      cwd: dir,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
    },
  );
  let logs = '';
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (d) => {
      logs = (logs + d).slice(-3000);
    });
  const close = async () => {
    if (child.exitCode === null && !child.signalCode) {
      const closed = new Promise((done) => child.once('exit', done));
      child.kill('SIGTERM');
      await Promise.race([closed, wait(4000, undefined, { ref: false })]);
      if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
    }
    await rm(dir, { recursive: true, force: true });
  };
  for (let i = 0; i < 100 && child.exitCode === null; i++) {
    const ok = await fetch(base + '/api/book/health')
      .then((r) => r.ok)
      .catch(() => false);
    if (ok) return { base, close };
    await wait(200);
  }
  await close();
  throw new Error('Local worker did not start. ' + logs.slice(-1200));
}
