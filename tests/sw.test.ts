import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { expect,it } from 'vitest';
function harness(base:string){const listeners:Record<string,(event:any)=>void>={};let responses=0;const source=readFileSync('public/sw.js','utf8');vm.runInNewContext(source,{URL,Response,self:{location:{href:`https://nature.test${base}sw.js`,origin:'https://nature.test'},addEventListener:(name:string,fn:any)=>{listeners[name]=fn;}},fetch:()=>Promise.resolve(new Response('ok')),caches:{open:()=>Promise.resolve({put:()=>Promise.resolve()}),match:()=>Promise.resolve()}});return {send(path:string){listeners.fetch({request:new Request(`https://nature.test${path}`),respondWith(p:Promise<unknown>){responses++;p.catch(()=>{});},waitUntil(){}});return responses;}};}
it('bypasses API requests entirely at root and under the GitHub base path',()=>{for(const base of ['/','/nature-lens/']){const h=harness(base);expect(h.send(base+'api/transfers/test')).toBe(0);expect(h.send(base+'api/capabilities')).toBe(0);expect(h.send('/api/transfers/test')).toBe(0);expect(h.send(base+'board/')).toBe(1);}});
it('activates the next cache namespace and only removes app shell caches',async()=>{let removed:string[]=[];let namespace='';let work:Promise<unknown>=Promise.resolve();const source=readFileSync('public/sw.js','utf8');const listeners:Record<string,(e:any)=>void>={};vm.runInNewContext(source,{URL,Request,self:{location:{href:'https://nature.test/sw.js'},addEventListener:(n:string,f:any)=>listeners[n]=f,clients:{claim:()=>{}},skipWaiting(){}},caches:{keys:async()=>['nature-lens-shell-v1','nature-lens-shell-v2','unrelated'],delete:async(n:string)=>{removed.push(n);},open:async(n:string)=>{namespace=n;return {addAll:async()=>{}};}}});listeners.install({waitUntil(p:Promise<unknown>){work=p;}});await work;expect(namespace).toBe('nature-lens-shell-v2');listeners.activate({waitUntil(p:Promise<unknown>){work=p;}});await work;expect(removed).toEqual(['nature-lens-shell-v1']);});
it('never stores no-store responses even for ordinary same-origin assets',async()=>{const listeners:Record<string,(e:any)=>void>={};let puts=0;let work:Promise<unknown>=Promise.resolve();vm.runInNewContext(readFileSync('public/sw.js','utf8'),{URL,Response,self:{location:{href:'https://nature.test/sw.js',origin:'https://nature.test'},addEventListener:(n:string,f:any)=>listeners[n]=f},fetch:async()=>({ok:true,type:'basic',headers:new Headers({'Cache-Control':'private, no-store'}),clone(){return this;}}),caches:{open:async()=>({put:async()=>{puts++;}})}});listeners.fetch({request:new Request('https://nature.test/transfer/'),respondWith(p:Promise<unknown>){work=p;},waitUntil(p:Promise<unknown>){work=Promise.all([work,p]);}});await work;await new Promise(r=>setTimeout(r,0));expect(puts).toBe(0);});

it('offline transfer navigation clears the fragment and explains reopening the complete link',async()=>{
 for(const base of ['/','/nature-lens/']){
  const listeners:Record<string,(e:any)=>void>={};let work:Promise<Response>=Promise.resolve(new Response());let reads=0;
  vm.runInNewContext(readFileSync('public/sw.js','utf8'),{URL,Response,self:{location:{href:`https://nature.test${base}sw.js`,origin:'https://nature.test'},addEventListener:(n:string,f:any)=>listeners[n]=f},fetch:async()=>{throw new Error('offline');},caches:{match:async()=>{reads++;return new Response('Studio shell');}}});
  listeners.fetch({request:{url:`https://nature.test${base}transfer/#secret-key`,method:'GET',mode:'navigate'},respondWith(p:Promise<Response>){work=p;},waitUntil(){}});
  const response=await work;const html=await response.text();expect(response.status).toBe(503);expect(response.headers.get('Cache-Control')).toBe('no-store');expect(response.headers.get('Content-Type')).toContain('text/html');expect(html).toContain('history.replaceState(null,\'\',location.pathname)');expect(html).toContain('인터넷 연결');expect(html).toContain('전체 링크');expect(html).toContain(`href="${base}board/"`);expect(html).not.toContain('secret-key');expect(reads).toBe(0);
 }
});

it('revalidates navigations online and leaves asset requests in their normal cache mode', async () => {
  const origin = 'https://nature.test';
  let respond: (event: unknown) => void = () => { throw Error('no fetch handler'); };
  const requests: {path: string; cache: RequestCache}[] = [];
  vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    URL, Request, Response,
    self: {
      location: new URL('/nature-lens/sw.js', origin),
      addEventListener(name: string, handler: typeof respond) { if (name === 'fetch') respond = handler; },
    },
    fetch: async (request: Request, init?: RequestInit) => {
      requests.push({path: new URL(request.url).pathname, cache: init?.cache ?? request.cache});
      return new Response('current release');
    },
  });
  for (const [url, mode] of [['board/', 'navigate'], ['icon-192.png', 'same-origin']]) {
    let response: Promise<Response> | undefined;
    respond({
      request: {url: origin + '/nature-lens/' + url, method: 'GET', mode, cache: 'default'},
      respondWith(work: Promise<Response>) { response = work; },
      waitUntil() {},
    });
    expect(await (await response)?.text()).toBe('current release');
  }
  expect(requests).toEqual([
    {path: '/nature-lens/board/', cache: 'no-cache'},
    {path: '/nature-lens/icon-192.png', cache: 'default'},
  ]);
});

it.each(['', '/nature-lens'])('reloads every public precache entry and excludes transfer HTML at "%s"', async base => {
  const dir = mkdtempSync(path.join(tmpdir(), 'nature-sw-'));
  const worker = readFileSync('public/sw.js', 'utf8');
  const builder = path.resolve('scripts/build-offline.mjs');
  try {
    mkdirSync(path.join(dir, 'out/board'), {recursive: true});
    mkdirSync(path.join(dir, 'out/transfer'));
    mkdirSync(path.join(dir, 'public'));
    writeFileSync(path.join(dir, 'public/sw.js'), worker);
    for (const file of ['index.html', 'board/index.html', 'transfer/index.html', 'photo.png']) {
      writeFileSync(path.join(dir, 'out', file), 'current release');
    }
    execFileSync(process.execPath, [builder], {cwd: dir, env: {...process.env, NEXT_PUBLIC_BASE_PATH: base}});
    const workerUrl = new URL(`https://nature.test${base}/sw.js`);
    const requests: Request[] = [];
    let install: (event: unknown) => void = () => { throw Error('no install handler'); };
    vm.runInNewContext(readFileSync(path.join(dir, 'out/sw.js'), 'utf8'), {
      URL, Request,
      self: {
        location: workerUrl, skipWaiting() {},
        addEventListener(name: string, handler: typeof install) { if (name === 'install') install = handler; },
      },
      caches: { open: async () => ({
        addAll: async (inputs: (string | Request)[]) => {
          for (const input of inputs) {
            requests.push(typeof input === 'string' ? new Request(new URL(input, workerUrl)) : input);
          }
        },
      }) },
    });
    let pending: Promise<unknown> | undefined;
    install({waitUntil(work: Promise<unknown>) { pending = work; }});
    await pending;
    expect(requests.map(request => request.url).sort()).toEqual(
      ['/', '/board/', '/photo.png'].map(suffix => workerUrl.origin + base + suffix).sort(),
    );
    for (const request of requests) expect(request.cache, request.url).toBe('reload');
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});
