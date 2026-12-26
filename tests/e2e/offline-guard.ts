import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
import type {Page} from '@playwright/test';

/** The fixed answer for specs that open the Lens: there is no local gateway. Refine it with a later page.route(). */
export const noLocalGateway = (page: Page) => page.route('http://127.0.0.1:8787/**', (route) => route.abort('connectionrefused'));

/**
 * On 127.0.0.1 the Lens points at a local gateway (:8787) that the offline suite never starts,
 * so a test without a fixed answer passes on one machine and fails on another (seen twice, 12-26).
 * This listener takes that port for the whole run. page.route() answers never reach it; anything
 * that does is dropped, as if nothing were listening, and fails the run by name.
 */
export async function startOfflineGuard(port = 8787) {
  const missed = new Set<string>();
  const server = createServer((request) => {
    const page = request.headers.referer ? ` from ${request.headers.referer}` : '';
    missed.add(`${request.method} ${request.url}${page}`);
    request.socket.destroy();
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', (error: NodeJS.ErrnoException) => reject(error.code === 'EADDRINUSE'
      ? new Error(`Port ${port} is in use. Stop the local gateway before running the offline suite.`) : error));
    server.listen(port, '127.0.0.1', resolve);
  });
  return {
    port: (server.address() as AddressInfo).port,
    async stop() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      if (missed.size) throw new Error(`Offline e2e called the local gateway without a fixed answer. Use noLocalGateway(page) or page.route() for:\n${[...missed].join('\n')}`);
    },
  };
}

export default async function globalSetup() {
  const guard = await startOfflineGuard();
  return () => guard.stop();
}
