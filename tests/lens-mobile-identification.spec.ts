import {expect,test} from '@playwright/test';

for (const outcome of ['candidates','uncertain','offline','fresh-guest'] as const) {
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
    return route.fulfill({json:{state:positive?'candidates':outcome,provider:'plantnet',modelVersion:'fixture',needsHumanReview:true,candidates:positive?[
      {scientificName:'Monstera deliciosa',commonName:'몬스테라',score:0.85},
      {scientificName:'Poa pratensis',commonName:'왕포아풀',score:0.11},
    ]:[]}});
  });
  await page.goto('/lens/');
  await page.getByRole('button',{name:'사진 찍고 바로 알아보기',exact:true}).first().click();
  await page.getByLabel('앨범에서 사진 고르기').setInputFiles('public/icon-192.png');
  const identify=page.getByRole('button',{name:'식물 이름 후보 찾기',exact:true});
  await expect(identify).toBeDisabled(); expect(sent).toBe(0);expect(signups).toBe(0);
  await page.getByRole('button',{name:/식별을 위해 사진/}).click();
  await expect(identify).toBeDisabled();
  await page.getByRole('button',{name:/사람과 개인정보/}).click();
  expect(sent).toBe(0);expect(signups).toBe(0);
  await identify.click();
  if(positive){
    await expect(page.getByRole('heading',{name:'몬스테라',exact:true})).toBeVisible();
    await expect(page.getByText(/AI가 사진에서 찾은 후보/)).toBeVisible();
    await expect(page.getByText('한눈에 알아보는 핵심 단서')).toBeVisible();
    await expect(page.getByText('미보관 · 저장하기')).toBeVisible();
    await page.getByRole('button',{name:/왕포아풀/}).click();
    await expect(page.getByRole('heading',{name:'왕포아풀',exact:true})).toBeVisible();
    await expect(page.getByText('이 종과 정확히 일치하는 도감 자료를 찾지 못했어요.')).toBeVisible();
    await expect(page.getByText('한눈에 알아보는 핵심 단서')).toHaveCount(0);
  }else{
    await expect(page.getByRole('region',{name:'식물 바로 촬영 및 식별'}).getByRole('alert')).toContainText(outcome==='uncertain'?'뚜렷한 후보를 찾지 못했어요':'연결하지 못했어요');
    await expect(page.getByAltText('확인할 식물 사진')).toBeVisible();
    await expect(page.getByText('한눈에 알아보는 핵심 단서')).toHaveCount(0);
  }
  expect(sent).toBe(1);expect(signups).toBe(outcome==='fresh-guest'?1:0);expect(otherWrites).toBe(0);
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
