import {describe,expect,it} from 'vitest';
import {readStartConsent,saveStartConsent,START_CONSENT_KEY,transmissionFromStart,withdrawStartConsent} from '../src/lib/consent/start';
import {hasPhotoTransmissionConsent} from '../src/lib/consent/transmission';

const memory=()=>{const m=new Map<string,string>();return{getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v);},removeItem:(k:string)=>{m.delete(k);}};};

describe('one start consent',()=>{
 it('sends nothing before the person taps start',()=>{
  const s=memory();
  expect(readStartConsent(s)).toBeNull();
  expect(hasPhotoTransmissionConsent(transmissionFromStart(readStartConsent(s)))).toBe(false);
 });
 it('stays on after one tap, with who agreed and when',()=>{
  const s=memory();
  saveStartConsent(s,'guardian','2026-12-26T00:00:00.000Z');
  const r=readStartConsent(s);
  expect(r).toEqual({version:'2026-12-26',at:'2026-12-26T00:00:00.000Z',who:'guardian'});
  expect(hasPhotoTransmissionConsent(transmissionFromStart(r))).toBe(true);
 });
 it('ignores an older version or a broken record, and withdrawing turns it off',()=>{
  const s=memory();
  s.setItem(START_CONSENT_KEY,JSON.stringify({version:'old',at:'x',who:'self'}));
  expect(readStartConsent(s)).toBeNull();
  s.setItem(START_CONSENT_KEY,'{');
  expect(readStartConsent(s)).toBeNull();
  saveStartConsent(s,'self');
  withdrawStartConsent(s);
  expect(readStartConsent(s)).toBeNull();
 });
});
