import type { BookAction, Community, Reply } from '@/lib/almanac';

const errors: Record<string, string> = {
  membership: '모임을 열 수 없어요. 초대나 기기 연결 상태를 확인해 주세요.',
  invalid: '날짜와 입력 내용을 확인해 주세요. 연락처, 주소, 섭취·약용 표현은 뺍니다.',
  photo: '사진을 확인할 수 없어요. 다시 골라 주세요.',
  invite: '더 이상 쓸 수 없는 초대예요. 모임장에게 새 링크를 받아 주세요.',
  key: '연결 코드가 잘못되었거나 이미 사용됐어요.',
  linked: '이미 다른 모임에 연결된 기기예요. 비어 있는 브라우저에서 코드를 입력해 주세요.',
  changed: '수록 설정이 바뀌었어요. 새로고침하고 최신 내용을 확인해 주세요.',
  missing: '해당 기록을 찾을 수 없어요. 모임을 새로고침해 주세요.',
  alias: '모임에서 이미 사용하는 별명이에요. 다른 별명을 골라 주세요.',
  'tree-name': '이미 등록한 대상이에요. 구분되는 별칭을 적어 주세요.',
  'groups-full': '기기 하나에서 모임 12개까지 참여할 수 있어요.',
  'members-full': '모임의 정원 30명이 모두 찼어요.',
  'trees-full': '한 모임에 관찰 대상을 40개까지 등록할 수 있어요.',
  'too-large': '용량이 너무 커요. 더 작은 사진을 골라 주세요.',
  owner: '모임장만 할 수 있어요.',
  author: '작성자만 변경할 수 있어요.',
  capacity: '모임 저장 공간이 찼어요. 기기에 저장한 사진은 그대로 있어요.',
  withdrawn: '공유를 거둔 기록이에요. 새 사진을 남겨 주세요.',
  duplicate: '기존 기록과 겹쳐요. 모임을 새로고침해 주세요.',
  tree: '다시 만난 대상을 선택해 주세요.',
  slow: '요청이 많아요. 잠시 후 다시 시도해 주세요.',
  busy: '모임 서버에 잠시 연결할 수 없어요. 잠시 후 다시 시도해 주세요.',
};
export class BookError extends Error {
  constructor(public code: string) {
    super(errors[code] || '모임에 연결할 수 없어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.');
  }
}
async function request<T>(target: string, action?: BookAction): Promise<T> {
  const abort = new AbortController();
  const timeout = window.setTimeout(() => abort.abort(), 20000);
  try {
    const result = await fetch('/api/book' + target, {
      method: action ? 'POST' : 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      signal: abort.signal,
      ...(action
        ? { body: JSON.stringify(action), headers: { 'Content-Type': 'application/json', 'X-Yearbook': '1' } }
        : {}),
    });
    const body = await result.json();
    if (!result.ok) throw new BookError(body.error);
    return body as T;
  } catch (e) {
    if (e instanceof BookError) throw e;
    throw new BookError('network');
  } finally {
    window.clearTimeout(timeout);
  }
}
export const current = (group?: string) =>
  request<Community>(group ? '?group=' + encodeURIComponent(group) : '');
export const change = (action: BookAction) => request<Reply>('', action);
export const invitation = (code: string) => window.location.origin + '/#join=' + code;
export type Active = NonNullable<Community['active']>;
export function identity(room: Active) {
  return { group: room.info.id, actor: room.info.actor };
}
export function problem(e: unknown) {
  return e instanceof Error && !(e instanceof DOMException)
    ? e.message
    : '저장 공간과 브라우저 설정을 확인하고 다시 시도해 주세요.';
}
