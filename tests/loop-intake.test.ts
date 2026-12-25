import {describe,expect,it} from 'vitest';
import {addIdea,ideaId,ideasFromNote,nextTicket,triage} from '../scripts/loop-intake.mjs';

const empty=()=>({version:1,tickets:[] as {id:string;status:string;spec:string|null}[]});

describe('loop idea intake',()=>{
 it('adds each idea once, whatever the spacing',()=>{
  const d=empty();
  expect(addIdea(d,{source:'user',text:'캠프 보드 큰 화면'}).added).toBe(true);
  expect(addIdea(d,{source:'muse',text:' 캠프  보드 큰 화면 '}).added).toBe(false);
  expect(d.tickets).toHaveLength(1);
  expect(ideaId('a b')).toBe(ideaId(' a   b '));
 });
 it('points photo or location ideas at the consent spec',()=>{
  const d=empty();
  addIdea(d,{source:'research',text:'관찰 위치를 지도에 모아 보기'});
  expect(d.tickets[0].spec).toBe('consent-before-transmit@1');
 });
 it('pulls only "아이디어 후보:" lines from a research note',()=>{
  const note='# 리서치 12-27\n- 아이디어 후보: 수피 사진으로 같은 나무 찾기 시험\n일반 문장\n* 아이디어 후보: 캠프 출석 QR';
  expect(ideasFromNote(note)).toEqual(['수피 사진으로 같은 나무 찾기 시험','캠프 출석 QR']);
 });
 it('needs owned files to be ready, and never lets workers own the harness',()=>{
  const d=empty();
  const {id}=addIdea(d,{source:'user',text:'도감 공유 서버'});
  expect(()=>triage(d,id,{status:'ready'})).toThrow();
  expect(()=>triage(d,id,{status:'ready',owns:['.harness2/rubrics/checks.json']})).toThrow();
  triage(d,id,{status:'ready',owns:['worker/index.ts']});
  expect(d.tickets[0].status).toBe('ready');
 });
 it('serves the person\'s ideas before research',()=>{
  const d=empty();
  const r=addIdea(d,{source:'research',text:'리서치 제안',at:'2026-12-26T00:00:00Z'}).id;
  const u=addIdea(d,{source:'user',text:'사용자 제안',at:'2026-12-26T01:00:00Z'}).id;
  triage(d,r,{status:'ready',owns:['a.ts']});triage(d,u,{status:'ready',owns:['b.ts']});
  expect(nextTicket(d).id).toBe(u);
 });
});
