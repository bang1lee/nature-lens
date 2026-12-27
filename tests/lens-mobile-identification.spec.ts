import {expect,test} from '@playwright/test';

for (const outcome of ['candidates','uncertain','offline','held','fresh-guest'] as const) {
 test(`/lens uses consent and the mobile plant gateway: ${outcome}`,async({page})=>{
  let sent=0, signups=0, otherWrites=0;
  const positive=outcome==='candidates'||outcome==='fresh-guest';
  const expires=Math.floor(Date.now()/1000)+3600;
  const token=`${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({sub:'fictional-guest',exp:expires})).toString('base64url')}.test`;
  const guest={access_token:token,refresh_token:'fictional',expires_in:3600,expires_at:expires,token_type:'bearer',user:{id:'fictional-guest',aud:'authenticated',role:'authenticated',is_anonymous:true,app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}};
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.route('https://mock.supabase.co/**',route=>{
    if(new URL(route.request().url()).pathname==='/auth/v1/signup'){signups++; return route.fulfill({json:guest});}
    if(route.request().method()!=='GET')otherWrites++;
    return route.fulfill({json:{}});
  });
  if(outcome==='fresh-guest')await page.addInitScript(()=>{
    const any = Object.getOwnPropertyDescriptor(AbortSignal,'any');
    const timeout = Object.getOwnPropertyDescriptor(AbortSignal,'timeout');
    Object.defineProperty(AbortSignal, 'any', {value:undefined, configurable:true});
    Object.defineProperty(AbortSignal, 'timeout', {value:undefined, configurable:true});
    Object.assign(window,{restoreAbortFixture:() => {
      if(any) Object.defineProperty(AbortSignal,'any',any);
      if(timeout) Object.defineProperty(AbortSignal,'timeout',timeout);
    }});
  });
  if(outcome!=='fresh-guest')await page.addInitScript(()=>{
    const now=Math.floor(Date.now()/1000),token=`${btoa('{"alg":"none"}')}.${btoa(JSON.stringify({sub:'fictional-user',exp:now+3600}))}.test`;
    localStorage.setItem('sb-mock-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:now+3600,token_type:'bearer',user:{id:'fictional-user',aud:'authenticated',role:'authenticated',is_anonymous:false,app_metadata:{},user_metadata:{}}}));
  });
  await page.route('https://mock.identify.test/identify',route=>{
    sent++;if(outcome==='fresh-guest')expect(route.request().headers().authorization).toBe(`Bearer ${token}`);const payload=route.request().postDataJSON();
    expect(payload).toMatchObject({taxonGroup:'plant',transmissionConsent:true,noPeople:true});
    expect(payload.photo).toMatch(/^data:image\/jpeg;base64,/);
    expect(payload).not.toHaveProperty('fileName');
    if(outcome==='offline')return route.abort();
    // A sleeping free server often holds the request open instead of failing fast (seen live 12-27).
    if(outcome==='held')return new Promise<void>(()=>{});
    return route.fulfill({json:{state:positive?'candidates':outcome,provider:'plantnet',modelVersion:'fixture',needsHumanReview:true,candidates:positive?[
      {scientificName:'Monstera deliciosa',commonName:'몬스테라',score:0.85},
      {scientificName:'Poa pratensis',commonName:'왕포아풀',score:0.11},
      {scientificName:'Acer amoenum',commonName:'가상 별칭 후보',score:0.03},
    ]:[]}});
  });
  await page.goto('/lens/');
  await page.getByRole('button',{name:'사진 찍고 바로 알아보기',exact:true}).first().click();
  await page.getByLabel('앨범에서 사진 고르기').setInputFiles('public/icon-192.png');
  // One start consent at first use: nothing leaves the device until the person taps start.
  const start=page.getByRole('button',{name:'시작하고 식물 찾기 · 만 14세 이상'});
  await expect(start).toBeVisible();
  await expect(page.getByRole('button',{name:'식물 이름 후보 찾기',exact:true})).toHaveCount(0);
  expect(sent).toBe(0);expect(signups).toBe(0);
  await start.click();
  if(positive){
    await expect(page.getByRole('heading',{name:'몬스테라',exact:true})).toBeVisible();
    await expect(page.getByText(/AI가 사진에서 찾은 후보/)).toBeVisible();
    await expect(page.getByText('한눈에 알아보는 핵심 단서')).toBeVisible();
    await expect(page.getByText('미보관 · 저장하기')).toBeVisible();
    if (outcome==='fresh-guest') {
      await page.evaluate(() => (window as unknown as {restoreAbortFixture():void}).restoreAbortFixture());
      let guestRequests = 0, saves = 0;
      let finish!: () => void;
      const hold = new Promise<void>((resolve) => { finish = resolve; });
      await page.route(/^https:\/\/mock\.lens\.test\/lens\/vault(?:\b|\/)/, route => {
        if(route.request().method() !== 'GET') saves++;
        return route.fulfill({json:{records:[]}});
      });
      await page.route('https://mock.lens.test/lens/session/guest', async route => {
        guestRequests++;
        await hold;
        await route.fulfill({json:{mode:'guest-name',ownerId:'fictional-lens-guest',displayName:'가상 관찰자',token:'fictional-lens-token',issuedAt:new Date().toISOString()}});
      });
      try {
        await page.getByText('미보관 · 저장하기').click();
        await page.getByLabel('별명 또는 캠프 이름 (2~24자)').fill('가상 관찰자');
        await page.getByRole('button',{name:'아이디 만들고 바로 저장하기'}).click();
        await expect.poll(() => guestRequests).toBe(1);
        await page.getByRole('button',{name:'계정 창 닫기'}).click();
        const reply = page.waitForResponse(response => response.url().endsWith('/lens/session/guest'));
        finish();
        await (await reply).finished();
        await expect(page.getByText('미보관 · 저장하기')).toBeVisible();
        expect(await page.evaluate(() => localStorage.getItem('nature-lens:v2-guest-session'))).toBeNull();
        expect(saves).toBe(0);
      } finally { finish(); }
    }
    await page.getByRole('button',{name:/왕포아풀/}).click();
    await expect(page.getByRole('heading',{name:'왕포아풀',exact:true})).toBeVisible();
    await expect(page.getByText('이 종과 정확히 일치하는 도감 자료를 찾지 못했어요.')).toBeVisible();
    await expect(page.getByText('한눈에 알아보는 핵심 단서')).toHaveCount(0);
    await page.getByRole('button',{name:/가상 별칭 후보/}).click();
    await expect(page.getByRole('heading',{name:'가상 별칭 후보',exact:true})).toBeVisible();
    await expect(page.getByText('이 종과 정확히 일치하는 도감 자료를 찾지 못했어요.')).toBeVisible();
    await expect(page.getByText('한눈에 알아보는 핵심 단서')).toHaveCount(0);
  }else{
    if(outcome==='offline'){
      // A sleeping server looks like a network failure: the app counts down and retries instead of failing at once.
      await expect(page.getByRole('status').filter({hasText:'식별 서버를 깨우는 중이에요'})).toContainText(/\d+초 뒤 다시 시도/);
      await expect.poll(()=>sent,{timeout:15_000}).toBeGreaterThanOrEqual(2);
    }else if(outcome==='held'){
      // The countdown must appear while the first request is still pending, long before the 25 s deadline.
      await expect(page.getByRole('status').filter({hasText:'식별 서버를 깨우는 중이에요'})).toBeVisible({timeout:10_000});
      expect(sent).toBe(1);
    }else{
      await expect(page.getByRole('region',{name:'식물 바로 촬영 및 식별'}).getByRole('alert')).toContainText('뚜렷한 후보를 찾지 못했어요');
    }
    await expect(page.getByAltText('확인할 식물 사진')).toBeVisible();
    await expect(page.getByText('한눈에 알아보는 핵심 단서')).toHaveCount(0);
  }
  if(outcome==='offline')expect(sent).toBeGreaterThanOrEqual(2);else expect(sent).toBe(1);expect(signups).toBe(outcome==='fresh-guest'?1:0);expect(otherWrites).toBe(0);
 });
}

test('the renewal reads same-origin old records without creating or rewriting a collection',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
 await page.goto('/lens/?tab=vault');
 const legacy=page.getByRole('region',{name:'기존 모바일 관찰 기록'});
 await legacy.getByRole('button',{name:'기존 기록 보기',exact:true}).click();
 await expect(legacy.getByRole('status')).toContainText('저장된 기존 관찰이 없어요');
 expect(await page.evaluate(async()=> (await indexedDB.databases()).some(db=>db.name==='nature-lens-v1'))).toBe(false);
 const observation={id:'fixture-o1',title:'가상 잎 관찰',species:'몬스테라',scientificName:'Monstera deliciosa',date:'2026-12-01',notes:'fixture-private-note',photo:'fixture-photo'};
 const location={lat:20,lng:30};
 await page.evaluate(({observation,location})=>new Promise<void>((resolve,reject)=>{
  const open=indexedDB.open('nature-lens-v1',2);
  open.onupgradeneeded=()=>{open.result.createObjectStore('observations',{keyPath:'id'});open.result.createObjectStore('collections',{keyPath:'id'});open.result.createObjectStore('privateLocations');};
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{
   const db=open.result, tx=db.transaction(['observations','collections','privateLocations'],'readwrite');
   tx.objectStore('observations').put(observation);tx.objectStore('collections').put({id:'fixture-c1',name:'가상 컬렉션'});tx.objectStore('privateLocations').put(location,observation.id);
   tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);
  };
 }),{observation,location});
 for(let pass=0;pass<2;pass++){
  await page.reload();
  await legacy.getByRole('button',{name:'기존 기록 보기',exact:true}).click();
  await expect(legacy.getByRole('status')).toHaveText('관찰 1건 · 컬렉션 1개');
  await expect(legacy.getByRole('listitem')).toHaveCount(1);
  await expect(legacy.getByRole('listitem')).toContainText('가상 잎 관찰');
  await expect(legacy).not.toContainText('fixture-private-note');
  await expect(legacy.getByRole('link')).toHaveAttribute('href','/mobile/');
 }
 const original=await page.evaluate(()=>new Promise<unknown[]>((resolve,reject)=>{
  const open=indexedDB.open('nature-lens-v1',2);
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{
   const db=open.result,tx=db.transaction(['observations','collections','privateLocations'],'readonly');
   const all=['observations','collections','privateLocations'].map(store=>tx.objectStore(store).getAll());
   tx.oncomplete=()=>{db.close();resolve(all.map(req=>req.result));};tx.onerror=()=>reject(tx.error);
  };
 }));
 expect(original).toEqual([[observation],[{id:'fixture-c1',name:'가상 컬렉션'}],[location]]);
});

test('an album preview stops live camera and a late hidden camera request does not linger', async ({page}) => {
 await page.addInitScript(() => {
  let visibility: DocumentVisibilityState = 'visible';
  const events = { requests: 0, stopped: 0 };
  const pending: Array<() => void> = [];
  Object.defineProperty(document, 'visibilityState', { get: () => visibility });
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => {
   events.requests++;
   return new Promise<MediaStream>((resolve) => pending.push(() => {
    const stream = new MediaStream();
    Object.defineProperty(stream, 'getTracks', { value: () => [{ stop: () => { events.stopped++; } }] });
    resolve(stream);
   }));
  }}});
  Object.assign(window, { cameraFixture: {
   events, resolve: () => pending.splice(0).forEach((done) => done()),
   hide: () => { visibility = 'hidden'; document.dispatchEvent(new Event('visibilitychange')); },
   show: () => { visibility = 'visible'; document.dispatchEvent(new Event('visibilitychange')); },
  } });
 });
 type Fixture = { events: { requests: number; stopped: number }; resolve(): void; hide(): void; show(): void };
 const camera = (action: 'report' | 'hide-resolve' | 'show' | 'resolve' = 'report') => page.evaluate((command) => {
  const fixture = (window as unknown as { cameraFixture: Fixture }).cameraFixture;
  if (command === 'hide-resolve') { fixture.hide(); fixture.resolve(); }
  if (command === 'show') fixture.show();
  if (command === 'resolve') fixture.resolve();
  return fixture.events;
 }, action);
 await page.goto('/lens/');
 const open = () => page.getByRole('button',{name:'사진 찍고 바로 알아보기',exact:true}).first().click();
 await open();
 await expect.poll(() => camera().then((f) => f.requests)).toBeGreaterThan(0);
 await camera('hide-resolve');
 await expect.poll(() => camera().then((f) => f.stopped)).toBeGreaterThan(0);
 await expect(page.locator('video')).toHaveCount(0);
 const requests = await camera().then((f) => f.requests);
 await camera('show');
 await expect.poll(() => camera().then((f) => f.requests)).toBeGreaterThan(requests);
 await camera('resolve');
 await expect(page.locator('video')).toHaveCount(1);
 const before = await camera().then((f) => f.stopped);
 await page.getByLabel('앨범에서 사진 고르기').setInputFiles('public/icon-192.png');
 await expect(page.getByAltText('확인할 식물 사진')).toBeVisible();
 await expect.poll(() => camera().then((f) => f.stopped)).toBeGreaterThan(before);
 await expect(page.locator('video')).toHaveCount(0);
});

for (const action of ['close', 'timeout'] as const) {
 test(`a pending guest connection can ${action} without a late photo upload`, async ({page}) => {
  let signups = 0, sent = 0;
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => { release = resolve; });
  const expires = Math.floor(Date.now()/1000)+3600;
  const token = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({sub:'fictional-guest',exp:expires})).toString('base64url')}.test`;
  await page.route('**/*', route => new URL(route.request().url()).hostname==='127.0.0.1' ? route.continue() : route.abort());
  await page.addInitScript(() => {
   const timeout = window.setTimeout.bind(window);
   Object.defineProperty(window, 'setTimeout', {value: (fn: TimerHandler, ms?: number, ...args: unknown[]) => timeout(fn, ms === 12_000 ? 1_500 : ms, ...args)});
  });
  await page.route('https://mock.identify.test/identify', route => { sent++; return route.abort(); });
  await page.route('https://mock.supabase.co/**', async route => {
   if(new URL(route.request().url()).pathname !== '/auth/v1/signup') return route.fulfill({json:{}});
   signups++;
   await delayed;
   await route.fulfill({json:{access_token:token,refresh_token:'fictional',expires_in:3600,expires_at:expires,token_type:'bearer',user:{id:'fictional-guest',aud:'authenticated',role:'authenticated',is_anonymous:true,app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}}});
  });
  try {
   await page.goto('/lens/');
   await page.getByRole('button',{name:'사진 찍고 바로 알아보기',exact:true}).first().click();
   await page.getByLabel('앨범에서 사진 고르기').setInputFiles('public/icon-192.png');
   await page.getByRole('button',{name:'시작하고 식물 찾기 · 만 14세 이상'}).click();
   await expect.poll(() => signups).toBe(1);
   if(action==='close'){
    await page.getByRole('button',{name:'촬영 화면 닫기'}).click();
    await expect(page.getByRole('region',{name:'식물 바로 촬영 및 식별'})).toHaveCount(0);
   }else{
    await expect(page.getByRole('region',{name:'식물 바로 촬영 및 식별'}).getByRole('alert')).toContainText('연결 시간이 초과됐어요');
    await expect(page.getByAltText('확인할 식물 사진')).toBeVisible();
    await expect(page.getByRole('button',{name:'식물 이름 후보 찾기'})).toBeEnabled();
   }
   const reply = page.waitForResponse(r => r.url().includes('/auth/v1/signup'));
   release();
   await reply;
   // Ensure the shared auth actually finished storing the session after the abandoned attempt.
   await expect.poll(() => page.evaluate(() => !!localStorage.getItem('nature-lens:guest-session:v1'))).toBe(true);
   expect(sent).toBe(0);
  } finally { release(); }
 });
}

test('Camp photo selection and replacement stay local and clear stale species', async ({page}) => {
 const date = new Date().toISOString();
 let transmitted = 0;
 await page.addInitScript((issuedAt) => {
  localStorage.setItem('nature-lens:v2-guest-session', JSON.stringify({
   mode:'guest-name',ownerId:'camp-fixture',displayName:'가상 관찰자',token:'lens-guest.fixture',issuedAt,
  }));
 },date);
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
 await page.route('https://mock.identify.test/**',route=>{transmitted++;return route.abort();});
 await page.route('https://mock.lens.test/**',route=>{
  const pathname = new URL(route.request().url()).pathname;
  if(route.request().method()!=='GET'){transmitted++;return route.abort();}
  if(pathname==='/lens/camp/boards/NL-KIDS-01') return route.fulfill({json:{board:{
   classCode:'NL-KIDS-01',title:'가상 보드',location:'가상 장소',template:'children-play',teams:['가상 모둠'],
   missions:[{id:'leaf-shape',emoji:'🌿',title:'잎 관찰',prompt:'잎을 살펴보세요.',sense:'시각'}],
   createdAt:date,updatedAt:date,
  },cards:[]}});
  return route.fulfill({json:{}});
 });
 await page.goto('/lens/?tab=camp');
 await page.getByRole('button',{name:'카드 올리기',exact:true}).click();
 await page.getByLabel('캠프 사진 고르기').setInputFiles('public/lens-plants/pine.jpg');
 await expect(page.getByAltText('올릴 식물 사진 미리보기')).toBeVisible();
 const name = page.getByLabel('식물 또는 발견 이름');
 await expect(name).toHaveValue('');
 await name.fill('가상의 이름');
 await page.getByLabel('캠프 사진 고르기').setInputFiles('public/lens-plants/maple.jpg');
 await expect(name).toHaveValue('');
 expect(transmitted).toBe(0);
});
