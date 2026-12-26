import {describe,expect,it} from 'vitest';
import {addIdea,conflictsWith,digest,ideaId,ideasFromNote,loadDecisions,nextTicket,noteLines,similarity,triage,uxHint} from '../scripts/loop-intake.mjs';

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

describe('research lane digest',()=>{
 const note=['## 리서치 2026-12-27',
  '- 아이디어 후보: 수피 사진으로 같은 나무 찾기',
  '- 따라 쓰기: 작업마다 평가 기준을 먼저 쓰고 루프를 돌린다 https://example.com/post',
  '## 리서치 2026-12-28',
  '- 아이디어 후보: 수피 사진으로 같은 나무 찾기 시험',
  '- 아이디어 후보: 캠프 큰 화면 유료 구독 버전',
 ].join('\n');
 it('reads both line kinds with their day and drops links',()=>{
  const ls=noteLines(note);
  expect(ls).toHaveLength(4);
  expect(ls[1]).toEqual({kind:'follow',text:'작업마다 평가 기준을 먼저 쓰고 루프를 돌린다',day:'2026-12-27'});
  expect(ideasFromNote(note)).toHaveLength(3);
 });
 it('groups an idea that came back on a second day and ranks it first',()=>{
  const d=digest(noteLines(note));
  expect(d[0].text).toBe('수피 사진으로 같은 나무 찾기 시험');
  expect(d[0].days).toEqual(['2026-12-27','2026-12-28']);
  expect(d[0].specs).toContain('consent-before-transmit@1');
  expect(d.find(r=>r.kind==='follow')?.flags).toContain('playbook');
  expect(d.find(r=>r.text.includes('유료'))?.flags).toContain('cost');
  expect(similarity('같은 나무','같은 나무')).toBe(1);
 });
});

describe('Banglee decisions gate',()=>{
 const decisions=loadDecisions();
 it('loads the standing decisions from the repo',()=>{
  expect(decisions.map(d=>d.id)).toContain('D-CAL-OWN-PHOTOS');
 });
 it('flags the 12-26 camp-photo eval idea against the own-photos decision',()=>{
  const text='캠프 사진 30장으로 Pl@ntNet API와 현재 식별 경로의 상위 1·3위 정확도를 비교하는 eval 스크립트 만들기';
  expect(conflictsWith(text,decisions)).toContain('D-CAL-OWN-PHOTOS');
  const [g]=digest([{kind:'idea',text,day:'2026-12-26'}],{decisions});
  expect(g.flags).toContain('decision:D-CAL-OWN-PHOTOS');
 });
 it('leaves ideas that touch only one side of a decision alone',()=>{
  expect(conflictsWith('Banglee가 직접 찍은 사진 30장으로 Pl@ntNet 정확도 보정',decisions)).toEqual([]);
  expect(conflictsWith('캠프 사진을 큰 화면 보드에 띄우기',decisions)).toEqual([]);
 });
 it('will not make a conflicting idea ready, and workers cannot own the decisions file',()=>{
  const d=empty();
  const {id}=addIdea(d,{source:'research',text:'식별 서버를 10분마다 핑으로 상시 깨우기 (Render)'},decisions);
  expect(()=>triage(d,id,{status:'ready',owns:['server/start.mjs']})).toThrow(/D-NO-RENDER-KEEPALIVE/);
  triage(d,id,{status:'parked',why:'Banglee 결정과 충돌'});
  const ok=addIdea(d,{source:'user',text:'결정 목록 화면'}).id;
  expect(()=>triage(d,ok,{status:'ready',owns:['.harness2/loop/decisions.json']})).toThrow();
 });
});

describe('user experience first (12-27)',()=>{
 it('guesses ux from wording: settings defer, return-and-delight lift',()=>{
  expect(uxHint('결과 화면에 설정 옵션 추가')).toBe(0);
  expect(uxHint('같은 나무를 다시 찍으면 지난 사진과 나란히')).toBe(2);
  expect(uxHint('서버 로그 정리')).toBe(1);
 });
 it('serves the highest ux ticket before the person\'s own infra idea',()=>{
  const d=empty();
  const infra=addIdea(d,{source:'user',text:'서버 로그 정리',at:'2026-12-27T00:00:00Z'}).id;
  const ux=addIdea(d,{source:'review',text:'첫 관찰까지 탭 수 줄이기',at:'2026-12-27T01:00:00Z'}).id;
  triage(d,infra,{status:'ready',owns:['a.ts']});triage(d,ux,{status:'ready',owns:['b.ts'],ux:3});
  expect(nextTicket(d).id).toBe(ux);
  expect(()=>triage(d,ux,{status:'ready',ux:7})).toThrow();
 });
 it('treats a new-settings idea as running into the ux decision',()=>{
  expect(conflictsWith('도감에 보기 설정 토글을 새로 추가',loadDecisions())).toContain('D-UX-NO-NEW-SETTINGS');
 });
});
