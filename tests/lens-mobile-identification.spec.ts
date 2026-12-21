import {expect,test} from '@playwright/test';

for (const outcome of ['candidates','uncertain','offline'] as const) {
 test(`/lens uses consent and the mobile plant gateway: ${outcome}`,async({page})=>{
  let sent=0, signups=0;
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.route('https://mock.supabase.co/**',route=>{if(route.request().url().includes('/signup')) signups++;return route.fulfill({json:{}});});
  await page.addInitScript(()=>{
    const now=Math.floor(Date.now()/1000),token=`${btoa('{"alg":"none"}')}.${btoa(JSON.stringify({sub:'fictional-user',exp:now+3600}))}.test`;
    localStorage.setItem('sb-mock-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:now+3600,token_type:'bearer',user:{id:'fictional-user',aud:'authenticated',role:'authenticated',is_anonymous:false,app_metadata:{},user_metadata:{}}}));
  });
  await page.route('https://mock.identify.test/identify',route=>{
    sent++;const payload=route.request().postDataJSON();
    expect(payload).toMatchObject({taxonGroup:'plant',transmissionConsent:true,noPeople:true});
    expect(payload.photo).toMatch(/^data:image\/jpeg;base64,/);
    expect(payload).not.toHaveProperty('fileName');
    if(outcome==='offline')return route.abort();
    return route.fulfill({json:{state:outcome,provider:'plantnet',modelVersion:'fixture',needsHumanReview:true,candidates:outcome==='candidates'?[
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
  await identify.click();
  if(outcome==='candidates'){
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
  expect(sent).toBe(1);
 });
}
