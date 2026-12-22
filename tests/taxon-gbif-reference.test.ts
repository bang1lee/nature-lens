import {expect,it,vi} from 'vitest';
import {fetchExtendedTaxonInfo,fetchExactPlantReference} from '../src/lib/taxon-info';
const exact={usage:{key:'5938224',rank:'SPECIES',status:'ACCEPTED',canonicalName:'Fuchsia magellanica'},diagnostics:{matchType:'EXACT'},classification:[{rank:'KINGDOM',name:'Plantae'},{rank:'FAMILY',name:'Onagraceae'}]};
it('automatically falls back to exact botanical taxonomy with independently attributed ecology',async()=>{
 const f=vi.fn(async (u:string)=>new Response(JSON.stringify(u.startsWith('https://api.gbif.org/')?exact:{})));
 const r=await fetchExtendedTaxonInfo('Fuchsia magellanica',f);
 expect(r).toMatchObject({source:'gbif', level:'species', url:'https://www.gbif.org/species/5938224'});
 expect(r?.evidence).toContainEqual({label:'과',value:'Onagraceae',url:'https://www.gbif.org/species/5938224'});
 expect(r?.evidence?.find(x=>x.label==='원산지')?.url).toBe('https://powo.science.kew.org/taxon/612572-1');
 expect(r?.image).toBeNull();
});
it('rejects fuzzy match, mismatched accepted names, and a non-plant',async()=>{
 for(const raw of [{...exact,diagnostics:{matchType:'FUZZY'}},{...exact,usage:{...exact.usage,canonicalName:'Fuchsia boliviana'}},{...exact,classification:[{rank:'KINGDOM',name:'Animalia'}]}]){
  expect(await fetchExactPlantReference('Fuchsia magellanica',async()=>new Response(JSON.stringify(raw)))).toBeNull();
 }
});
