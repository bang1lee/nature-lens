const CACHE='nature-lens-shell-v2';
const BASE=new URL('./',self.location.href).pathname;
const precacheUrls=[BASE,BASE+'manifest.webmanifest',BASE+'icon-192.png',BASE+'icon-512.png'];
self.addEventListener('install', event => {
  // Each release must populate its shell from the current deployment, including stable HTML URLs.
  const requests = precacheUrls.map(url => new Request(new URL(url, self.location.href), { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(requests)).then(() => self.skipWaiting()));
});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('nature-lens-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/api/') || url.pathname === '/api' ||
      url.pathname.startsWith(BASE + 'api/') || url.pathname === BASE + 'api') return;
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;
  // Revalidate HTML even if the previous release still has time left in the HTTP cache.
  const options = event.request.mode === 'navigate' ? { cache: 'no-cache' } : undefined;
  event.respondWith(fetch(event.request, options).then(response=>{if(response.ok&&response.type==='basic'&&!/\bno-store\b/i.test(response.headers.get('Cache-Control')||'')){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(c=>c.put(event.request,copy)));}return response;}).catch(async()=>{if(event.request.mode==='navigate'&&(url.pathname===BASE+'transfer/'||url.pathname===BASE+'transfer')){return new Response(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>인터넷 연결이 필요합니다 · Nature Lens</title><script>history.replaceState(null,'',location.pathname)</script><style>body{margin:0;background:#f5f2e9;color:#213d32;font:16px/1.9 system-ui,sans-serif;padding:64px 24px;word-break:keep-all}main{max-width:560px;margin:auto}h1{font:normal 30px/1.5 Georgia,serif}a{color:#254f3b;display:inline-block;margin-top:20px;padding:12px 0}</style></head><body><main><p>Nature Lens · 안전한 기록 전달</p><h1>인터넷 연결이 필요합니다</h1><p>전달받은 기록은 인터넷에 연결한 뒤 받을 수 있습니다. 연결을 확인하고 전달받은 전체 링크를 다시 열어주세요.</p><a href="${BASE}board/">내 관찰 보드로 돌아가기</a></main></body></html>`,{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});}const cached=await caches.match(event.request);if(cached)return cached;if(event.request.mode==='navigate'){const normalizedPath=url.pathname.endsWith('/')?url.pathname:url.pathname+'/';const routeMatch=(await caches.match(url.pathname))||(await caches.match(normalizedPath));if(routeMatch)return routeMatch;const shell=await caches.match(BASE);if(shell)return shell;}return new Response('Offline',{status:503});}));});
