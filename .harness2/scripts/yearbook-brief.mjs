// Deliberately self-contained. The Google board receives this synthetic scenario and no worktree files.
import {createHash} from 'node:crypto';

const team = {
  coordinatorModel: 'gemini-helium-xhigh',
  workerModels: ['gemini-helium-xhigh','gemini-4-neon-high','gemini-4-carbon-high'],
};
const request = [
  '/swarm 실제 작성자는 Nature Lens 총괄 Codex입니다. 출처는 네이처렌즈 사용자의 주간 공동 도감 기획 요청입니다.',
  '목적은 매주 찍은 관찰 사진을 모아 한 해 공동 도감을 만드는 플랫폼 기획입니다. Google Antigravity 내부에서 이 가상 사례만 논의하세요.',
  '기획 전용입니다. 명령·파일 열람이나 변경·검색·다른 서비스 연결·사진 전송·추가 위임은 금지합니다. 담당자는 서로 작업을 덮어쓰지 마세요.',
  '재개용 게시판 이름은 정확히 "NL yearbook {run}". Gemini Helium (XHigh) 총괄은 직접 답하기 전에 아래 세 명을 실제 구성하고 각각 공개 글로 배정하세요.',
  '가상 사례는 한 모임 12명, 같은 나무 네 그루를 세 명씩 나누어 4주 관찰, 주 1회 사진과 한 줄, 이후 열두 달과 연감입니다.',
  '관찰 날짜를 기준으로 하고 비공개로 시작합니다. 같은 종과 동일 개체는 다릅니다. 게시, 편집, 연감 수록을 구분합니다. 한 보드가 200장인 경우도 고려하세요.',
  '@observer (Gemini Helium XHigh) 처음 참여한 사람이 두 주 쉬었다 돌아올 때와 겨울철 다음 질문을 설계하고 이탈 반례와 측정식 하나를 제시하세요.',
  '@editor (Gemini Neon High) 두 관찰자의 다른 증거, 미관찰, 모둠 공유와 수록 동의 철회를 다루는 한 페이지 예와 실패 사례를 제시하세요.',
  '@verifier (Gemini Carbon High) 두 담당의 회신을 모두 받은 뒤 주간 집계, 사진 누락·철회, 연말 경계에 대해 잘못 통과할 수 있는 반례와 수정안을 제시하세요.',
  '각 담당의 마지막 공개 글은 반드시 @coordinator [done] 으로 시작하고 한국어로 간결히 보고하세요. 검수자가 마지막에 보고한 뒤 추가 글 없이 모두 대기하세요.',
].join(' ');

export function yearbookBrief(id) {
  if (!/^[a-f0-9]{8}$/.test(id)) throw Error('invalid board id');
  const fingerprint = createHash('sha256').update(JSON.stringify({team,request})).digest('hex');
  return {scope:'yearbook', id, title:'NL yearbook '+id, files:[], ...team, workerModels:[...team.workerModels],
    command:request.replace('{run}',id), fingerprint};
}
