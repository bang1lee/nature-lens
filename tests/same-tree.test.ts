import {describe,expect,it} from 'vitest';
import {distanceM,SAME_TREE_MAX_M,suggestSameTree} from '../src/lib/yearbook/same-tree';

const here={lat:37.0,lon:127.25,accuracyM:8};
const step=(m:number)=>({lat:37.0+m/111_320,lon:127.25,accuracyM:8});

describe('same-tree suggestions',()=>{
 it('measures distance in metres',()=>{
  expect(Math.round(distanceM(here,step(100)))).toBe(100);
 });
 it('ranks the same spot and species first, and says why',()=>{
  const out=suggestSameTree({scientificName:'Prunus serrulata',place:here},[
   {id:'far',label:'공원 벚나무',scientificName:'Prunus serrulata',place:step(120)},
   {id:'near',label:'벚나무 2호',scientificName:'Prunus serrulata',place:step(5)},
   {id:'oak',label:'상수리',scientificName:'Quercus acutissima',place:step(5)},
  ]);
  expect(out.map(x=>x.id)).toEqual(['near','far','oak']);
  expect(out[0].reasons).toEqual(['같은 자리(약 5m)','같은 종']);
 });
 it('never suggests subjects beyond the distance limit',()=>{
  expect(suggestSameTree({place:here},[{id:'x',label:'멀리',place:step(SAME_TREE_MAX_M+10)}])).toEqual([]);
 });
 it('cannot tell two same-species trees at one spot apart (a limit, not a decision)',()=>{
  const out=suggestSameTree({scientificName:'Ginkgo biloba',place:here},[
   {id:'a',label:'은행 1',scientificName:'Ginkgo biloba',place:step(3)},
   {id:'b',label:'은행 2',scientificName:'Ginkgo biloba',place:step(9)},
  ]);
  expect(out).toHaveLength(2);
  expect(out[0].score).toBe(out[1].score);
 });
 it('works without location using species only, and skips subjects with nothing to compare',()=>{
  const out=suggestSameTree({scientificName:'Acer palmatum'},[
   {id:'m',label:'단풍',scientificName:'Acer palmatum'},
   {id:'g',label:'중국단풍',scientificName:'Acer buergerianum'},
   {id:'n',label:'이름 없는 나무'},
  ]);
  expect(out.map(x=>x.id)).toEqual(['m','g']);
 });
});
