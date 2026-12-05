import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect} from 'vitest';
import DecisionResult,{decisionDemos} from '../src/components/mobile/DecisionResult';
import {decisionSchema,fromGatewayResult} from '../src/lib/ai/decision';

describe('identification decision presentation',()=>{
 it('validates all demo states and never offers an apply action in demo mode',()=>{
  for(const decision of Object.values(decisionDemos)){
   expect(decisionSchema.parse(decision)).toEqual(decision);
   const html=renderToStaticMarkup(createElement(DecisionResult,{decision,demo:true,onCandidate:()=>{throw new Error('demo must not apply');}}));
   expect(html).toContain('실제 분석 아님');
   expect(html).toContain('aria-live="polite"');
   expect(html).not.toContain('<button');
  }
 });
 it('shows real gateway candidates as unconfirmed, not calibrated confidence or verified Korean names',()=>{
  const decision=fromGatewayResult({state:'candidates',provider:'plantnet',modelVersion:'test',needsHumanReview:true,candidates:[{scientificName:'Pinus densiflora',commonName:'Japanese red pine',score:.8}]});
  const html=renderToStaticMarkup(createElement(DecisionResult,{decision,onCandidate:()=>{}}));
  expect(html).toContain('한국어 이름 찾는 중');
  expect(html).toContain('정답 확률이 아니에요');
  expect(html).toContain('미확정 초안에 반영');
  expect(html).toContain('전문가 미검수');
 });
 it('does not allow ancestor, abstain or unavailable decisions to be applied as species names',()=>{
  for(const state of ['ancestor','abstain','unavailable'] as const){
   const html=renderToStaticMarkup(createElement(DecisionResult,{decision:decisionDemos[state],onCandidate:()=>{}}));
   expect(html).not.toContain('<button');
  }
 });
 it('compares exact local references for distinct gateway candidates and explains missing details',()=>{
  const decision=fromGatewayResult({state:'candidates',provider:'plantnet',modelVersion:'test',needsHumanReview:true,candidates:[
   {scientificName:'Pinus densiflora',commonName:'소나무',score:.8},
   {scientificName:'Pinus koraiensis',commonName:'잣나무',score:.7},
   {scientificName:'Pinus thunbergii',commonName:'곰솔',score:.6},
  ]});
  const html=renderToStaticMarkup(createElement(DecisionResult,{decision,onCandidate:()=>{},onRetake:()=>{}}));
  expect(html).toContain('후보 특징 비교하기');
  expect(html).toContain('후보 점수 80 / 100');
  expect(html).toContain('후보 점수 70 / 100');
  expect(html).toContain('후보 점수 60 / 100');
  expect(html).toContain('바늘잎 두 개가 한 묶음');
  expect(html).toContain('바늘잎이 다섯 개씩 모여 난 모습을 살펴보세요');
  expect(html).toContain('이 후보와 정확히 일치하는 비교 특징 자료가 아직 없어요');
  expect(html).toContain('이 후보에 연결된 주의 자료가 아직 없어요');
  expect(html).toContain('곰솔 이름을 미확정 초안에 반영');
  expect(html).toContain('다른 각도 사진 추가');
  expect(html).toContain('plants.ces.ncsu.edu/plants/pinus-densiflora/');
  expect(html).toContain('forest.go.kr');
  expect(html).not.toContain('주의가 알려진 식물');
 });
 it('does not borrow a related species or attach species facts to an ancestor',()=>{
  const related=fromGatewayResult({state:'candidates',provider:'plantnet',modelVersion:'test',needsHumanReview:true,candidates:[{scientificName:'Pinus thunbergii',commonName:'곰솔',score:.8}]});
  if(related.state!=='candidates')throw new Error('expected candidates');
  const html=renderToStaticMarkup(createElement(DecisionResult,{decision:related}));
  expect(html).toContain('이 후보에 연결된 주의 자료가 아직 없어요');
  expect(html).not.toContain('바늘잎 두 개가 한 묶음');
  const ancestor={state:'ancestor',needsHumanReview:true,provenance:{provider:'test',modelVersion:'test',policyVersion:'test'},taxon:{scientificName:'Pinus densiflora',koreanName:null,taxonId:null,rank:'genus',score:.8,scoreMeaning:'uncalibrated'}};
  const ancestorHtml=renderToStaticMarkup(createElement(DecisionResult,{decision:decisionSchema.parse(ancestor)}));
  expect(ancestorHtml).not.toContain('바늘잎 두 개가 한 묶음');
  const invalidCandidate={...related,candidates:[{...related.candidates[0],scientificName:'Pinus densiflora',rank:'genus'}]};
  const invalidHtml=renderToStaticMarkup(createElement(DecisionResult,{decision:invalidCandidate as unknown as typeof related}));
  expect(invalidHtml).not.toContain('바늘잎 두 개가 한 묶음');
 });
 it('deduplicates the same exact name at different candidate ranks',()=>{
  const decision=decisionSchema.parse({state:'candidates',needsHumanReview:true,provenance:{provider:'test',modelVersion:'test',policyVersion:'test'},candidates:[
   {scientificName:'Pinus densiflora',koreanName:'소나무',taxonId:null,rank:'unknown',score:.8,scoreMeaning:'uncalibrated'},
   {scientificName:' pinus  densiflora ',koreanName:'소나무',taxonId:null,rank:'species',score:.7,scoreMeaning:'uncalibrated'},
  ]});
  const html=renderToStaticMarkup(createElement(DecisionResult,{decision}));
  expect(html).not.toContain('후보 특징 비교하기');
  expect(html).toContain('바늘잎 두 개가 한 묶음');
 });
 it('shows the exact linked caution while keeping correction out of demos',()=>{
  const decision=fromGatewayResult({state:'candidates',provider:'plantnet',modelVersion:'test',needsHumanReview:true,candidates:[{scientificName:'Convallaria keiskei',commonName:'은방울꽃',score:.8}]});
  const html=renderToStaticMarkup(createElement(DecisionResult,{decision,currentName:'은방울꽃',onCorrect:()=>{}}));
  expect(html).toContain('주의가 알려진 식물');
  expect(html).toContain('북부지방산림청 은방울꽃 자료');
  expect(html).not.toContain('이 후보에 연결된 주의 자료가 아직 없어요');
  expect(html).toContain('이름 직접 수정하기');
  expect(renderToStaticMarkup(createElement(DecisionResult,{decision,demo:true,onCorrect:()=>{}}))).not.toContain('이름 직접 수정하기');
 });
});
