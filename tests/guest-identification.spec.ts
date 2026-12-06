import {test,expect,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const userId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
function session(anonymous=true,id=userId){
 const expires=Math.floor(Date.now()/1000)+3600;
 const jwt=`${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({sub:id,exp:expires})).toString('base64url')}.test`;
 return {access_token:jwt,refresh_token:'refresh',expires_in:3600,expires_at:expires,token_type:'bearer',user:{id,is_anonymous:anonymous,aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}};
}
async function photo(page:Page){
 await page.goto('/mobile/');
 await page.getByRole('button',{name:'촬영',exact:true}).click();
 await page.getByLabel('앨범 사진 선택').setInputFiles('public/icon-192.png');
}
async function consent(page:Page){
 await page.getByRole('button', { name: '인물과 개인정보가 없는 사진이며, 사진을 식별 서비스에 보내 분석하는 데 동의합니다', exact: true }).click();
 await page.getByRole('button',{name:'가입 없이 바로 확인하기'}).click();
}
test('explicit consent starts guest identification once, while saving a recoverable local record',async({page})=>{
 let signups=0,identifications=0,publicWrites=0;
 const guest=session();
 await page.route('https://mock.supabase.co/**',route=>{
  if(new URL(route.request().url()).pathname==='/auth/v1/signup'){signups++;return route.fulfill({json:guest});}
  if(route.request().method()!=='GET')publicWrites++;
  return route.fulfill({json:[]});
 });
 await page.route('**/capabilities',route=>route.fulfill({json:{groups:['plant'],policyUrl:'https://example.org/privacy'}}));
 await page.route('**/identify',route=>{
  identifications++;
  expect(route.request().headers().authorization).toBe(`Bearer ${guest.access_token}`);
  expect(route.request().postDataJSON()).toMatchObject({taxonGroup:'plant',transmissionConsent:true,noPeople:true});
  return route.fulfill({json:{state:'candidates',provider:'plantnet',modelVersion:'mock',candidates:[{scientificName:'Taraxacum officinale',commonName:'민들레',score:.95}],needsHumanReview:true}});
 });
 await photo(page);
 expect(signups).toBe(0);expect(identifications).toBe(0);
 await expect(page.getByRole('button',{name:'가입 없이 바로 확인하기'})).toBeDisabled();
 await consent(page);
 await expect(page.getByRole('button',{name:'민들레 이름을 미확정 초안에 반영'})).toBeVisible();
 expect(signups).toBe(1);expect(identifications).toBe(1);expect(publicWrites).toBe(0);
 const records=await page.evaluate(()=>new Promise<any[]>((resolve,reject)=>{const open=indexedDB.open('nature-lens-v1',2);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,tx=db.transaction('observations'),all=tx.objectStore('observations').getAll();all.onsuccess=()=>resolve(all.result);tx.oncomplete=()=>db.close();};}));
 expect(records).toHaveLength(1);expect(records[0].photo).toMatch(/^data:image/);expect(records[0].aiIdentification.decision.state).toBe('candidates');
});

test('compares sourced candidates, chooses another and corrects the stored name without losing the analysis',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.route('https://mock.supabase.co/**',route=>new URL(route.request().url()).pathname==='/auth/v1/signup'?route.fulfill({json:session()}):route.fulfill({json:[]}));
 await page.route('**/capabilities',route=>route.fulfill({json:{groups:['plant'],policyUrl:'https://example.org/privacy'}}));
 await page.route('**/identify',route=>route.fulfill({json:{state:'candidates',provider:'plantnet',modelVersion:'mock',needsHumanReview:true,candidates:[
  {scientificName:'Pinus densiflora',commonName:'소나무',score:.8},
  {scientificName:'Pinus koraiensis',commonName:'잣나무',score:.7},
  {scientificName:'Pinus thunbergii',commonName:'곰솔',score:.6},
 ]}}));
 const stored=()=>page.evaluate(()=>new Promise<any[]>((resolve,reject)=>{const open=indexedDB.open('nature-lens-v1',2);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,tx=db.transaction('observations'),all=tx.objectStore('observations').getAll();all.onsuccess=()=>resolve(all.result);tx.oncomplete=()=>db.close();};}));
 await photo(page);await consent(page);
 const result=page.getByRole('region',{name:'식별 결과'});
 const comparison=result.getByRole('region',{name:'후보 특징 비교'});
 await comparison.getByLabel('소나무의 특징과 출처 보기').focus();
 await page.keyboard.press('Enter');
 await comparison.getByLabel('잣나무의 특징과 출처 보기').click();
 await comparison.getByLabel('곰솔의 특징과 출처 보기').click();
 await expect(comparison.getByText('바늘잎 두 개가 한 묶음')).toBeVisible();
 await expect(comparison.getByText('바늘잎이 다섯 개씩 모여 난 모습을 살펴보세요.')).toBeVisible();
 await expect(comparison.getByText('이 후보와 정확히 일치하는 비교 특징 자료가 아직 없어요.')).toBeVisible();
 await expect(comparison.getByRole('button',{name:'곰솔 이름을 미확정 초안에 반영'})).toBeVisible();
 const original=(await stored())[0];
 await comparison.getByRole('button',{name:'잣나무 이름을 미확정 초안에 반영'}).focus();
 await page.keyboard.press('Enter');
 await expect.poll(async()=>(await stored())[0].scientificName).toBe('Pinus koraiensis');
 await result.getByText('이름 직접 수정하기',{exact:true}).click();
 await result.getByLabel('직접 기록할 이름').fill('직접 고친 이름');
 await result.getByRole('button',{name:'직접 쓴 이름으로 기록하기'}).click();
 await expect.poll(async()=>(await stored())[0].species).toBe('직접 고친 이름');
 let edited=(await stored())[0];
 expect(edited).toMatchObject({id:original.id,photo:original.photo,scientificName:'',status:'draft',aiIdentification:original.aiIdentification});
 await page.getByRole('button',{name:'내 기록 보기',exact:true}).click();
 const savedResult=page.getByRole('region',{name:'식별 결과'});
 await savedResult.getByText('이름 직접 수정하기',{exact:true}).click();
 await savedResult.getByLabel('직접 기록할 이름').fill('다시 고친 이름');
 await savedResult.getByRole('button',{name:'직접 쓴 이름으로 기록하기'}).click();
 await expect.poll(async()=>(await stored())[0].species).toBe('다시 고친 이름');
 await savedResult.getByRole('button',{name:'잣나무 이름을 미확정 초안에 반영'}).click();
 await expect.poll(async()=>(await stored())[0].scientificName).toBe('Pinus koraiensis');
 await page.getByRole('button',{name:'기록 수정 및 공개 준비'}).click();
 const editor=page.getByRole('dialog',{name:'관찰 기록 편집'});
 await editor.getByLabel('식물 이름').fill('편집기에서 고친 이름');
 await expect(editor.getByLabel('학명')).toHaveValue('');
 await editor.getByRole('button',{name:'초안 저장',exact:true}).click();
 await expect(editor).toHaveCount(0);
 edited=(await stored())[0];
 expect(edited).toMatchObject({id:original.id,photo:original.photo,species:'편집기에서 고친 이름',scientificName:'',aiIdentification:original.aiIdentification});
});

test('the result is visible immediately and resending requires an explicit action',async({page})=>{
 let identifications=0;
 await page.setViewportSize({width:390,height:844});
 await page.route('https://mock.supabase.co/**',route=>new URL(route.request().url()).pathname==='/auth/v1/signup'?route.fulfill({json:session()}):route.fulfill({json:[]}));
 await page.route('**/capabilities',route=>route.fulfill({json:{groups:['plant'],policyUrl:'https://example.org/privacy'}}));
 await page.route('**/identify',route=>{identifications++;return route.fulfill({json:{state:'candidates',provider:'plantnet',modelVersion:'mock',candidates:[{scientificName:'Taraxacum officinale',commonName:'민들레',score:.95}],needsHumanReview:true}});});
 await photo(page);await consent(page);
 const result=page.getByRole('region',{name:'식별 결과'});
 await expect(result.getByRole('button',{name:'민들레 이름을 미확정 초안에 반영'})).toBeVisible();
 await expect(result).toBeFocused();
 await expect.poll(()=>result.getByText('민들레',{exact:true}).first().evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=window.innerHeight;})).toBe(true);
 await expect(page.getByRole('button', { name: '사진 전송과 처리 안내에 동의합니다', exact: true })).toBeHidden();
 await page.getByText('다시 식별하기',{exact:true}).click();
 await expect(page.getByRole('button', { name: '사진 전송과 처리 안내에 동의합니다', exact: true })).toHaveAttribute('aria-pressed', 'true');
 expect(identifications).toBe(1);
 await page.getByRole('button', { name: '사진 전송과 처리 안내에 동의합니다', exact: true }).click();
 const find=page.getByRole('button',{name:'이름 후보 찾기',exact:true});await expect(find).toBeDisabled();
 await page.getByRole('button', { name: '사진 전송과 처리 안내에 동의합니다', exact: true }).click();
 expect(identifications).toBe(1);await find.click();await expect.poll(()=>identifications).toBe(2);
});

test('changing the target while connecting requires a new identification action',async({page})=>{
 let release!:()=>void;const pending=new Promise<void>(resolve=>{release=resolve;});
 let signups=0,identifications=0;
 await page.route('https://mock.supabase.co/**',route=>{
  if(new URL(route.request().url()).pathname==='/auth/v1/signup'){signups++;return route.fulfill({json:session()});}
  return route.fulfill({json:[]});
 });
 await page.route('**/capabilities',async route=>{await pending;await route.fulfill({json:{groups:['plant','insect'],policyUrl:'https://example.org/privacy'}});});
 await page.route('**/identify',route=>{identifications++;return route.fulfill({json:{state:'candidates',provider:'plantnet',modelVersion:'mock',candidates:[{scientificName:'Taraxacum officinale',commonName:'민들레',score:.95}],needsHumanReview:true}});});
 await photo(page);await consent(page);
 await page.getByText('찾을 생물 바꾸기').click();await page.getByLabel('찾을 생물').selectOption('insect');
 release();
 await page.getByRole('button', { name: '인물과 개인정보가 없는 사진입니다', exact: true }).click();await page.getByRole('button', { name: '사진 전송과 처리 안내에 동의합니다', exact: true }).click();
 await page.waitForTimeout(500);
 expect(signups).toBe(0);expect(identifications).toBe(0);
 await page.getByRole('button',{name:'이름 후보 찾기',exact:true}).click();
 await expect.poll(()=>identifications).toBe(1);
});

test('a member sign-in during guest creation is kept and used for identification',async({page})=>{
 let release!:()=>void,started!:()=>void;
 const pending=new Promise<void>(resolve=>{release=resolve;}),signupStarted=new Promise<void>(resolve=>{started=resolve;});
 const guest=session(),member=session(false,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
 let bearer='';
 await page.route('https://mock.supabase.co/**',async route=>{
  if(new URL(route.request().url()).pathname==='/auth/v1/signup'){started();await pending;return route.fulfill({json:guest});}
  return route.fulfill({json:[]});
 });
 await page.route('**/capabilities',route=>route.fulfill({json:{groups:['plant'],policyUrl:'https://example.org/privacy'}}));
 await page.route('**/identify',route=>{bearer=route.request().headers().authorization;return route.fulfill({json:{state:'candidates',provider:'plantnet',modelVersion:'mock',candidates:[{scientificName:'Taraxacum officinale',commonName:'민들레',score:.95}],needsHumanReview:true}});});
 await photo(page);await consent(page);await signupStarted;
 await page.evaluate(value=>{localStorage.setItem('sb-mock-auth-token',JSON.stringify(value));const channel=new BroadcastChannel('sb-mock-auth-token');channel.postMessage({event:'SIGNED_IN',session:value});channel.close();},member);
 release();
 await expect(page.getByRole('button',{name:'민들레 이름을 미확정 초안에 반영'})).toBeVisible();
 expect(bearer).toBe(`Bearer ${member.access_token}`);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('sb-mock-auth-token')!).user.id)).toBe(member.user.id);
});

test('failed guest setup keeps the photo and retries only on a new click',async({page})=>{
 let signups=0,identifications=0;
 await page.route('https://mock.supabase.co/**',route=>{
  if(new URL(route.request().url()).pathname==='/auth/v1/signup'){
   signups++;
   return signups===1?route.fulfill({status:400,json:{message:'anonymous unavailable'}}):route.fulfill({json:session()});
  }
  return route.fulfill({json:[]});
 });
 await page.route('**/capabilities',route=>route.fulfill({json:{groups:['plant'],policyUrl:'https://example.org/privacy'}}));
 await page.route('**/identify',route=>{identifications++;return route.fulfill({json:{state:'candidates',provider:'plantnet',modelVersion:'mock',candidates:[{scientificName:'Taraxacum officinale',commonName:'민들레',score:.95}],needsHumanReview:true}});});
 await photo(page);await consent(page);
 await expect(page.getByText('가입 없이 연결하지 못했어요.',{exact:false})).toBeVisible();
 expect(signups).toBe(1);expect(identifications).toBe(0);
 await expect(page.getByAltText('방금 담은 자연 사진')).toBeVisible();
 await page.getByText('다시 식별하기',{exact:true}).click();
 await page.getByRole('button',{name:'이름 후보 찾기',exact:true}).click();
 await expect(page.getByRole('button',{name:'민들레 이름을 미확정 초안에 반영'})).toBeVisible();
 expect(signups).toBe(2);expect(identifications).toBe(1);
});

test('an anonymous identification session does not grant access to member prediction',async({page})=>{
 let discoveries=0;
 await page.route('https://mock.supabase.co/**',route=>new URL(route.request().url()).pathname==='/auth/v1/signup'?route.fulfill({json:session()}):route.fulfill({json:[]}));
 await page.route('**/capabilities',route=>route.fulfill({json:{groups:['plant'],policyUrl:'https://example.org/privacy'}}));
 await page.route('**/discovery-capabilities',route=>route.fulfill({json:{discovery:true}}));
 await page.route('**/discovery/*',route=>{discoveries++;return route.abort();});
 await page.route('**/identify',route=>route.fulfill({json:{state:'candidates',provider:'plantnet',modelVersion:'mock',candidates:[{scientificName:'Taraxacum officinale',commonName:'민들레',score:.95}],needsHumanReview:true}}));
 await photo(page);await consent(page);
 await expect(page.getByRole('button',{name:'민들레 이름을 미확정 초안에 반영'})).toBeVisible();
 await page.getByRole('button',{name:'내 기록 보기',exact:true}).click();
 await page.getByRole('radio',{name:/다음날 확인하기/}).click();
 await expect(page.getByLabel('식별 로그인 이메일')).toBeVisible();
 await expect(page.getByLabel('내가 예상한 식물 이름')).toHaveCount(0);
 expect(discoveries).toBe(0);
});

test('identification and public photo publishing cannot run on the same changing record at once',async({page})=>{
 let identifyStarted!:()=>void,releaseIdentify!:()=>void,saveStarted!:()=>void,releaseSave!:()=>void;
 const identifying=new Promise<void>(resolve=>{identifyStarted=resolve;}),identifyGate=new Promise<void>(resolve=>{releaseIdentify=resolve;});
 const saving=new Promise<void>(resolve=>{saveStarted=resolve;}),saveGate=new Promise<void>(resolve=>{releaseSave=resolve;});
 const guest=session();
 const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,PATCH,OPTIONS'};
 await page.route('https://mock.supabase.co/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
  if(path==='/auth/v1/signup')return route.fulfill({json:guest,headers});
  if(path==='/auth/v1/user')return route.fulfill({json:guest.user,headers});
  if(path==='/rest/v1/beta_public_observations'&&request.method()==='GET'){
   saveStarted();await saveGate;return route.fulfill({status:500,json:{message:'test failure'},headers});
  }
  return route.fulfill({json:[],headers});
 });
 await page.route('**/capabilities',route=>route.fulfill({json:{groups:['plant'],policyUrl:'https://example.org/privacy'},headers}));
 await page.route('**/identify',async route=>{identifyStarted();await identifyGate;return route.fulfill({json:{state:'candidates',provider:'plantnet',modelVersion:'mock',candidates:[{scientificName:'Taraxacum officinale',commonName:'민들레',score:.95}],needsHumanReview:true},headers});});
 try{
  await photo(page);await consent(page);await identifying;
  const panel=page.getByLabel('공개 베타 사진 저장');
  await expect(panel.getByRole('button', { name: '이 사진과 기록을 공개 베타에 저장하는 데 동의해요', exact: true })).toBeDisabled();
  releaseIdentify();
  await expect(page.getByRole('button',{name:'민들레 이름을 미확정 초안에 반영'})).toBeVisible();
  await panel.getByRole('button', { name: '이 사진과 기록을 공개 베타에 저장하는 데 동의해요', exact: true }).click();
  await panel.getByRole('button', { name: '사진에 사람이나 개인 정보가 없어요', exact: true }).click();
  await panel.getByRole('button',{name:'공개로 저장'}).click();await saving;
  await page.getByText('다시 식별하기',{exact:true}).click();
  await expect(page.getByRole('button',{name:'이름 후보 찾기',exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'민들레 이름을 미확정 초안에 반영'})).toBeDisabled();
  await expect(page.getByRole('button',{name:'내 기록 보기',exact:true})).toBeDisabled();
  releaseSave();await expect(panel.getByRole('alert')).toBeVisible();
 }finally{releaseIdentify();releaseSave();}
});

for(const width of [320,390]){
 test(`distinct candidate choices fit within 844px of the result top at ${width}px`,async({page},testInfo)=>{
  await page.setViewportSize({width,height:844});
  await page.route('https://mock.supabase.co/**',route=>new URL(route.request().url()).pathname==='/auth/v1/signup'?route.fulfill({json:session()}):route.fulfill({json:[]}));
  await page.route('**/capabilities',route=>route.fulfill({json:{groups:['plant'],policyUrl:'https://example.org/privacy'}}));
  await page.route('**/identify',route=>route.fulfill({json:{state:'candidates',provider:'plantnet',modelVersion:'mock',needsHumanReview:true,candidates:[
   {scientificName:'Pinus densiflora',commonName:'소나무',score:.8},
   {scientificName:' pinus  densiflora ',commonName:'소나무',score:.75},
   {scientificName:'Pinus koraiensis',commonName:'잣나무',score:.7},
  ]}}));
  await photo(page);await consent(page);
  const result=page.getByRole('region',{name:'식별 결과'});
  const first=result.getByRole('button',{name:'소나무 이름을 미확정 초안에 반영'});
  const second=result.getByRole('button',{name:'잣나무 이름을 미확정 초안에 반영'});
  await expect(first).toBeVisible();await expect(second).toBeVisible();
  await page.evaluate(()=>document.fonts.ready);
  const top=(await result.boundingBox())!.y;
  const firstName=(await result.getByText('소나무',{exact:true}).boundingBox())!;
  const secondName=(await result.getByText('잣나무',{exact:true}).boundingBox())!;
  const firstBox=(await first.boundingBox())!;const secondBox=(await second.boundingBox())!;
  const firstNameBottom=firstName.y+firstName.height-top,secondNameBottom=secondName.y+secondName.height-top;
  const firstBottom=firstBox.y+firstBox.height-top,secondBottom=secondBox.y+secondBox.height-top;
  console.log(JSON.stringify({width,firstNameBottom,secondNameBottom,firstBottom,secondBottom}));
  await result.screenshot({path:testInfo.outputPath(`candidates-${width}.png`)});
  expect(firstNameBottom).toBeLessThanOrEqual(844);
  expect(secondNameBottom).toBeLessThanOrEqual(844);
  expect(firstBottom).toBeLessThanOrEqual(844);
  expect(secondBottom).toBeLessThanOrEqual(844);
  expect((await new AxeBuilder({page}).include('[role="region"][aria-label="식별 결과"]').withTags(['wcag2a','wcag2aa']).analyze()).violations).toEqual([]);
  expect(await result.getByRole('button',{name:'소나무 이름을 미확정 초안에 반영'}).count()).toBe(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await second.click();
  await expect.poll(()=>page.evaluate(()=>new Promise<string>((resolve,reject)=>{const open=indexedDB.open('nature-lens-v1',2);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,tx=db.transaction('observations'),all=tx.objectStore('observations').getAll();all.onsuccess=()=>resolve(all.result[0]?.scientificName);tx.oncomplete=()=>db.close();};}))).toBe('Pinus koraiensis');
 });
}

test('long candidate labels stay readable and keep the first two choices near the result top',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 const firstName='긴잎식물'.repeat(15),secondName='넓은잎식물'.repeat(12);
 const firstScientific=`Genus ${'longspecies'.repeat(5)}`,secondScientific=`Genus ${'otherspecies'.repeat(5)}`;
 await page.route('https://mock.supabase.co/**',route=>new URL(route.request().url()).pathname==='/auth/v1/signup'?route.fulfill({json:session()}):route.fulfill({json:[]}));
 await page.route('**/capabilities',route=>route.fulfill({json:{groups:['plant'],policyUrl:'https://example.org/privacy'}}));
 await page.route('**/identify',route=>route.fulfill({json:{state:'candidates',provider:'plantnet',modelVersion:'mock',needsHumanReview:true,candidates:[
  {scientificName:firstScientific,commonName:firstName,score:.8},{scientificName:secondScientific,commonName:secondName,score:.7},
 ]}}));
 await photo(page);await consent(page);
 const result=page.getByRole('region',{name:'식별 결과'});
 const first=result.getByRole('button',{name:`${firstName} 이름을 미확정 초안에 반영`});
 const second=result.getByRole('button',{name:`${secondName} 이름을 미확정 초안에 반영`});
 await expect(first).toBeVisible();await expect(second).toBeVisible();
 await page.evaluate(()=>document.fonts.ready);
 const top=(await result.boundingBox())!.y,box=(await second.boundingBox())!;
 const bottom=box.y+box.height-top;
 console.log(JSON.stringify({width:320,longLabelsSecondBottom:bottom}));
 expect(bottom).toBeLessThanOrEqual(844);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
