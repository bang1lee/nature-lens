import {describe,expect,it} from 'vitest';
import {autoPick,readPlaces,rememberPlace,PLACES_KEY} from '../src/lib/yearbook/subject-places';

const memory=()=>{const m=new Map<string,string>();return{getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v);}};};
const here={lat:37.0,lon:127.3,accuracyM:8};
const subjects=[{id:'a',name:'벚나무 1호'},{id:'b',name:'벚나무 2호'}];

describe('same tree, picked by itself',()=>{
 it('picks the subject photographed at the same spot',()=>{
  const s=memory();
  rememberPlace(s,'a',{lat:37.0003,lon:127.3,accuracyM:6});
  rememberPlace(s,'b',{lat:37.00004,lon:127.30003,accuracyM:6});
  expect(autoPick(here,subjects,readPlaces(s))?.id).toBe('b');
 });
 it('picks nothing when the fix is poor, the subject is far, or no place is known',()=>{
  const s=memory();
  rememberPlace(s,'a',{lat:37.0,lon:127.3});
  expect(autoPick({...here,accuracyM:80},subjects,readPlaces(s))).toBeNull();
  expect(autoPick({lat:37.01,lon:127.3,accuracyM:5},subjects,readPlaces(s))).toBeNull();
  expect(autoPick(here,subjects,{})).toBeNull();
  expect(autoPick(null,subjects,readPlaces(s))).toBeNull();
 });
 it('ignores a broken or out-of-range stored place',()=>{
  const s=memory();
  s.setItem(PLACES_KEY,JSON.stringify({a:{lat:200,lon:1},b:{lat:'x'}}));
  expect(readPlaces(s)).toEqual({});
  s.setItem(PLACES_KEY,'[');
  expect(readPlaces(s)).toEqual({});
 });
});
