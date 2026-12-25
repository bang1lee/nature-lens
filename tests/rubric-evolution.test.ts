// The rubric checks evolve only from recorded runs and review verdicts.
import {describe,expect,it} from 'vitest';
import {classify,loadChecks,proposeEvolution,RULES} from '../scripts/check-rubrics.mjs';

const row=(id:string,status:string,verdict?:string)=>({results:[{id,status,...(verdict?{verdict}:{})}]});

describe('rubric check lifecycle',()=>{
 it('loads checks that all point at known specs',()=>{
  const data=loadChecks();
  expect(data.checks.length).toBeGreaterThan(5);
  expect(data.checks.find((c:{id:string})=>c.id==='R-NO-CONSENT-LITERAL').state).toBe('active');
 });
 it('promotes a probation check only after enough runs and a confirmed catch',()=>{
  const checks=[{id:'P',state:'probation',layer:'rule'}];
  const four=[row('P','fail','confirmed'),row('P','pass'),row('P','pass'),row('P','pass')];
  expect(proposeEvolution(checks,four)).toEqual([]);
  const five=[...four,row('P','pass')];
  expect(proposeEvolution(checks,five)).toMatchObject([{id:'P',to:'active'}]);
  const noCatch=Array.from({length:RULES.promoteMinRuns},()=>row('P','pass'));
  expect(proposeEvolution(checks,noCatch)).toEqual([]);
 });
 it('proposes retiring a check that review overruled twice',()=>{
  const checks=[{id:'A',state:'active',layer:'lint'}];
  const flag=(detail:string)=>({results:[{id:'A',status:'fail',verdict:'overruled',detail}]});
  expect(proposeEvolution(checks,[flag('case one'),flag('case two')])).toMatchObject([{id:'A',to:'retired'}]);
 });
 it('lets a quiet active check go dormant, but never the type check',()=>{
  const quiet=Array.from({length:RULES.dormantAfterRuns},()=>({results:[{id:'A',status:'pass'},{id:'T',status:'pass'}]}));
  expect(proposeEvolution([{id:'A',state:'active',layer:'lint'},{id:'T',state:'active',layer:'type'}],quiet)).toMatchObject([{id:'A',to:'dormant'}]);
 });
 it('ignores skipped runs',()=>{
  const checks=[{id:'P',state:'probation',layer:'rule'}];
  const rows=[row('P','fail','confirmed'),...Array.from({length:10},()=>row('P','skipped'))];
  expect(proposeEvolution(checks,rows)).toEqual([]);
 });
});

describe('blocking only on new failures',()=>{
 it('blocks a failure that passes on the base, not one that already failed there',()=>{
  const c={state:'active',required:true,status:'fail',spec:'s@1'};
  expect(classify({...c,baseStatus:'pass'})).toBe('blocking');
  expect(classify({...c,baseStatus:'fail'})).toBe('preexisting');
 });
 it('always blocks the ticket\'s own target spec, and never blocks probation',()=>{
  expect(classify({state:'active',required:true,status:'fail',spec:'s@1',baseStatus:'fail'},'s@1')).toBe('blocking');
  expect(classify({state:'probation',required:true,status:'fail',spec:'s@1',baseStatus:'pass'})).toBe('flag');
  expect(classify({state:'active',required:true,status:'pass',spec:'s@1'})).toBe('pass');
 });
});

describe('evidence counting',()=>{
 it('counts the same finding seen on many runs once',()=>{
  const checks=[{id:'P',state:'probation',layer:'rule'}];
  const same=Array.from({length:5},()=>({results:[{id:'P',status:'fail',verdict:'overruled',detail:'no trailer: abc'}]}));
  // one distinct overruled finding is below the retire threshold of 2
  expect(proposeEvolution(checks,same)).toEqual([]);
 });
});
