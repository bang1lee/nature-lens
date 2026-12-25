// consent-before-transmit@1: a photo leaves the device only after the person
// turned on both choices for it. Nothing defaults to true.
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {beforeEach,describe,expect,it,vi} from 'vitest';

const calls=vi.hoisted(()=>({supabase:0,request:[] as unknown[]}));
vi.mock('../src/lib/cloud/config',()=>({cloudConfig:{enabled:true,url:'https://mock.supabase.co',key:'sb_publishable_test_abcdefghijklmnop'}}));
vi.mock('../src/lib/cloud/client',()=>({getSupabase:async()=>{calls.supabase++;return {};}}));
vi.mock('../src/lib/cloud/guest-session',()=>({getOrCreateGuestSession:async()=>({client:{},session:{access_token:'guest-token'}})}));
vi.mock('../src/lib/ai/client',()=>({
 identificationEndpoint:'https://mock.identify.test',
 requestIdentification:async(_url:string,_token:string,input:unknown)=>{calls.request.push(input);return {state:'uncertain',provider:'plantnet',modelVersion:'test',candidates:[],needsHumanReview:true};},
}));

import {hasPhotoTransmissionConsent,TransmissionConsentRequiredError} from '../src/lib/consent/transmission';
import {identifyWithMobilePlantService} from '../src/lib/lens/mobile-identification';

const photo='data:image/jpeg;base64,AAAA';
beforeEach(()=>{calls.supabase=0;calls.request=[];});

describe('photo transmission consent',()=>{
 it('is off unless both choices are explicitly on',()=>{
  for(const value of [undefined,null,{},{transmission:true},{noPeople:true},{transmission:true,noPeople:false},{transmission:false,noPeople:true}])
   expect(hasPhotoTransmissionConsent(value as never)).toBe(false);
  expect(hasPhotoTransmissionConsent({transmission:true,noPeople:true})).toBe(true);
 });

 it('sends nothing and creates no guest session without consent',async()=>{
  for(const consent of [{transmission:false,noPeople:false},{transmission:true,noPeople:false},{transmission:false,noPeople:true}]){
   await expect(identifyWithMobilePlantService(photo,new AbortController().signal,consent)).rejects.toBeInstanceOf(TransmissionConsentRequiredError);
  }
  // A caller that forgets the argument is also refused (JS callers, casts).
  await expect((identifyWithMobilePlantService as (p:string,s:AbortSignal)=>Promise<unknown>)(photo,new AbortController().signal)).rejects.toBeInstanceOf(TransmissionConsentRequiredError);
  expect(calls.supabase).toBe(0);
  expect(calls.request).toHaveLength(0);
 });

 it('passes the person\'s choices through when both are on',async()=>{
  await identifyWithMobilePlantService(photo,new AbortController().signal,{transmission:true,noPeople:true});
  expect(calls.request).toHaveLength(1);
  expect(calls.request[0]).toMatchObject({transmissionConsent:true,noPeople:true,taxonGroup:'plant'});
 });
});

describe('no hard-coded consent in app code',()=>{
 const files:string[]=[];
 const walk=(dir:string)=>{for(const name of readdirSync(dir)){const path=join(dir,name);if(statSync(path).isDirectory())walk(path);else if(/\.(ts|tsx)$/.test(name))files.push(path);}};
 walk(join(__dirname,'..','src'));
 it('never writes a consent field as the literal true',()=>{
  const offenders:string[]=[];
  for(const file of files){
   readFileSync(file,'utf8').split('\n').forEach((line,i)=>{
    if(/(transmission|public|upload)Consent\s*:\s*true\b/.test(line)&&!/consent-literal-ok:/.test(line)&&!/^\s*export type /.test(line))offenders.push(`${file}:${i+1}`);
   });
  }
  expect(offenders).toEqual([]);
 });
});
