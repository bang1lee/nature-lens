import {describe,expect,it} from 'vitest';
import {cycleMetric,cycleVerdict,failureSample} from '../scripts/loop-cycle.mjs';

const row=(cycle:string,ticket:string,at:string,passed:number,blocking:string[]=[])=>({cycle,ticket,at,passed,evaluated:10,blocking});

describe('loop cycle metric and verdict',()=>{
 it('counts only the newest row of each ticket',()=>{
  const m=cycleMetric([row('C1','a','1',5),row('C1','a','2',9),row('C1','b','1',7)],'C1');
  expect(m.rate).toBeCloseTo(0.8);
  expect(m.tickets).toBe(2);
 });
 it('keeps a cycle that holds the rate, discards one that drops it or blocks',()=>{
  const rows=[row('C1','a','1',8),row('C2','a','2',8),row('C3','a','3',7),row('C4','a','4',9,['R-X'])];
  expect(cycleVerdict(rows,'C2').verdict).toBe('keep');
  expect(cycleVerdict(rows,'C3').verdict).toBe('discard');
  expect(cycleVerdict(rows,'C4').verdict).toBe('discard');
 });
});

describe('failure sample',()=>{
 it('names classes that recur without a guard as targeted evals',()=>{
  const f=[{at:'1',class:'env',guard:null},{at:'2',class:'env',guard:'t'},{at:'3',class:'timing',guard:'t'},{at:'4',class:'timing',guard:'t'},{at:'5',class:'once',guard:null}];
  const r=failureSample(f,2);
  expect(r.sample.map(x=>x.at)).toEqual(['5','4']);
  expect(r.gaps).toEqual(['env']);
 });
});
