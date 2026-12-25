// claim-within-evidence@1: a weak AI top candidate is not named as the species.
import {describe,expect,it} from 'vitest';
import {closestCandidateLine,isWeakCandidate,shouldHoldSpeciesName,SPECIES_NAME_MIN_SCORE} from '../src/lib/lens/candidate-strength';

describe('weak candidate threshold',()=>{
 it('uses one threshold, equal to the research core species_min',()=>{
  expect(SPECIES_NAME_MIN_SCORE).toBe(0.5);
 });
 it('treats scores below the threshold, missing or broken scores as weak',()=>{
  for(const score of [0,0.12,0.4999,undefined,null,Number.NaN])expect(isWeakCandidate(score as never)).toBe(true);
  for(const score of [0.5,0.82,1])expect(isWeakCandidate(score)).toBe(false);
 });
});

describe('when to hold back the species name',()=>{
 it('holds an unsaved weak AI result',()=>{
  expect(shouldHoldSpeciesName({score:0.31,isAiDraft:true,pickedByPerson:false})).toBe(true);
 });
 it('shows a strong AI result (counterexample: 0.82 vs 0.31 pine)',()=>{
  expect(shouldHoldSpeciesName({score:0.82,isAiDraft:true,pickedByPerson:false})).toBe(false);
 });
 it('keeps a name the person picked, and saved records, as they are',()=>{
  expect(shouldHoldSpeciesName({score:0.2,isAiDraft:true,pickedByPerson:true})).toBe(false);
  expect(shouldHoldSpeciesName({score:0.2,isAiDraft:false,pickedByPerson:false})).toBe(false);
 });
 it('labels the closest candidate as a candidate',()=>{
  expect(closestCandidateLine('진달래',0.31)).toBe('가장 가까운 후보: 진달래 · 31%');
  expect(closestCandidateLine('진달래',undefined)).toBe('가장 가까운 후보: 진달래');
 });
});
