'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, BookUser, Leaf, Settings2, Users, CircleHelp, RefreshCw, Link2, X } from 'lucide-react';
import { parseInvite, type Community } from '@/lib/almanac';
import { current, problem, BookError } from './network';
import { readEntries, type Personal } from './library';
import { Dialog, TitleMark, Confirm, type Sheet, type Controls } from './common';
import { Capture, Saved, Share, Detail } from './Capture';
import { Teams } from './Teams';
import { Welcome } from './Welcome';
import { Journal } from './Journal';
import './almanac.css';

const empty: Community = { groups: [], active: null };
type Area = 'mine' | 'group' | 'book';
const previous = 'nl:yearbook:last';
function lastClub() {
  try {
    return window.localStorage.getItem(previous) || undefined;
  } catch {
    return undefined;
  }
}
function keepClub(id?: string) {
  try {
    if (id) localStorage.setItem(previous, id);
    else localStorage.removeItem(previous);
  } catch {
    /* Browsing can continue without a preference. */
  }
}

/**
 * `onExit` is set when the yearbook opens inside Lens: a back button returns
 * to Lens. `groupsAvailable` is false where no yearbook server answers on the
 * same address (the Lens static builds); personal records still work there.
 */
export default function Almanac({ onExit, groupsAvailable = true }: { onExit?: () => void; groupsAvailable?: boolean } = {}) {
  const [local, setLocal] = useState<Personal[]>([]);
  const [account, setAccount] = useState<Community>(empty);
  const [page, setPage] = useState<{ area: Area; date?: string; index: number }>({ area: 'group', index: 0 });
  const [sheet, show] = useState<Sheet | null>(null);
  const [invite, setInvite] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [message, notice] = useState('');
  const [error, setError] = useState('');
  const [localError, setLocalError] = useState(false);
  const [pending, setPending] = useState(false);
  const version = useRef(0),
    localVersion = useRef(0);
  const currentId = useRef<string | undefined>(undefined);
  const room = account.active;
  const active = local.length > 0 || !!room;
  const area = page.area === 'group' && !room ? 'mine' : page.area;

  const reloadLocal = useCallback(async () => {
    const ticket = ++localVersion.current;
    try {
      const items = await readEntries();
      if (ticket === localVersion.current) {
        setLocal(items);
        setLocalError(false);
      }
    } catch {
      setLocalError(true);
    }
  }, []);
  const refresh = useCallback(async (group?: string) => {
    // Without a yearbook server on this address there is nothing to ask.
    if (!groupsAvailable) return null;
    const ticket = ++version.current;
    setPending(true);
    try {
      let data: Community;
      try {
        data = await current(group);
      } catch (e) {
        if (group && e instanceof BookError && e.code === 'membership') {
          data = await current();
          if (version.current === ticket) {
            show((old) => (old?.kind === 'capture' ? old : null));
            notice('이 모임에는 더 이상 연결되어 있지 않아요.');
          }
        } else throw e;
      }
      if (ticket !== version.current) throw Error('다른 모임을 먼저 열었어요. 최신 내용을 확인해 주세요.');
      currentId.current = data.active?.info.id;
      keepClub(currentId.current);
      setAccount(data);
      setError('');
      return data.active;
    } catch (e) {
      if (ticket === version.current) {
        setAccount(empty);
        setError('모임을 불러오지 못했어요. 이 기기의 개인 기록은 계속 쓸 수 있어요.');
      }
      throw e;
    } finally {
      if (ticket === version.current) setPending(false);
    }
  }, [groupsAvailable]);
  const visit = useCallback((next: Area, date?: string) => {
    notice('');
    setPage((old) => ({ area: next, date, index: old.index + 1 }));
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => notice(''), 5200);
    return () => clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    let mounted = true;
    const receive = () => {
      if (!location.hash.startsWith('#join=')) return;
      const code = parseInvite(location.hash);
      history.replaceState(null, '', location.pathname);
      setInvite(code);
    };
    receive();
    window.addEventListener('hashchange', receive);
    const sync = () => {
      if (document.visibilityState === 'hidden') return;
      void reloadLocal();
      void refresh(currentId.current || lastClub()).catch(() => {});
    };
    void Promise.allSettled([reloadLocal(), refresh(lastClub())]).then(() => {
      if (mounted) setReady(true);
    });
    const resumed = (e: PageTransitionEvent) => {
      if (e.persisted) sync();
    };
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pageshow', resumed);
    window.addEventListener('online', sync);
    // Inside Lens, Lens keeps its own service worker.
    if (!onExit && process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    return () => {
      mounted = false;
      window.removeEventListener('hashchange', receive);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('pageshow', resumed);
      window.removeEventListener('online', sync);
    };
  }, [refresh, reloadLocal, onExit]);
  // A same-tab invitation must not replace a draft or an ongoing upload.
  useEffect(() => {
    if (!ready || invite === null || sheet) return;
    show({ kind: 'join', code: invite });
    if (!invite) notice('링크가 불완전해요. 초대 주소 전체를 확인해 주세요.');
    setInvite(null);
  }, [invite, ready, sheet]);
  const c: Controls = { show, notice, room, refresh, local, visit, reloadLocal };
  function loadRoom(id?: string) {
    void refresh(id)
      .then((r) => {
        if (r) {
          visit('group');
          notice('모임 기록을 불러왔어요.');
        }
      })
      .catch((e) => notice(problem(e)));
  }
  const tabs = [
    ['mine', '내 기록', BookUser],
    ['group', '모임 관찰', Users],
    ['book', room ? '공동 도감' : '내 도감', BookOpen],
  ] as const;
  function panel(s: Sheet) {
    switch (s.kind) {
      case 'capture':
        return <Capture c={c} group={s.room} tree={s.tree} />;
      case 'detail':
        return <Detail c={c} entry={s.entry} />;
      case 'saved':
        return <Saved entry={s.entry} c={c} />;
      case 'share':
        return room ? (
          <Share entry={s.entry} c={c} />
        ) : (
          <Dialog title="모임 연결 확인" close={() => show(null)}>
            <p>사진은 내 기기에 남아 있어요. 모임을 다시 연결한 뒤 공유해 주세요.</p>
          </Dialog>
        );
      case 'confirm':
        return <Confirm sheet={s} c={c} />;
      default:
        return <Teams c={c} sheet={s} />;
    }
  }
  return (
    <div className="yb-shell">
      <header className="yb-top">
        <div className="yb-width">
          {onExit && (
            <button type="button" className="yb-text" onClick={onExit}>
              <ArrowLeft size={18} aria-hidden="true" />
              렌즈로
            </button>
          )}
          <TitleMark />
          <nav aria-label="모임과 도움말">
            {room ? (
              <button className="yb-text" onClick={() => show({ kind: 'manage' })}>
                <Settings2 size={18} aria-hidden="true" />
                모임 관리
              </button>
            ) : (
              <button className="yb-text" onClick={() => show({ kind: 'join' })}>
                <Link2 size={19} aria-hidden="true" />
                초대받았어요
              </button>
            )}
            <button className="yb-icon" aria-label="사용법" onClick={() => show({ kind: 'info' })}>
              <CircleHelp size={22} aria-hidden="true" />
            </button>
          </nav>
        </div>
      </header>
      <main id="main" className="yb-width">
        {!groupsAvailable && (
          <p role="note" className="yb-error">
            이 주소에서는 내 관찰과 개인 도감만 쓸 수 있어요. 모임 만들기와 공동 도감은 한 해 도감 서버가 연결된 뒤에 열려요.
          </p>
        )}
        {localError && (
          <p role="alert" className="yb-error">
            브라우저 저장 공간을 열 수 없어요. 이 기기의 저장 설정을 확인해 주세요.
          </p>
        )}
        {error && (
          <div className="yb-offline">
            <span role="alert">{error}</span>
            <button className="yb-text" disabled={pending} onClick={() => loadRoom(lastClub())}>
              다시 연결
            </button>
          </div>
        )}
        {active ? (
          <div>
            <div className="yb-navline">
              <nav className="yb-tabs" aria-label="한 해 도감">
                {tabs.map(([key, label, Icon]) => (
                  <button
                    key={key}
                    aria-current={area === key ? 'page' : undefined}
                    onClick={() => (key === 'group' && !room ? show({ kind: 'create' }) : visit(key))}
                  >
                    <Icon size={18} aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </nav>
              {room && (
                <div className="yb-room-switch">
                  <select
                    aria-label="참여 모임"
                    value={room.info.id}
                    disabled={pending}
                    onChange={(e) => loadRoom(e.target.value)}
                  >
                    {account.groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                  <button
                    className="yb-icon"
                    aria-label="모임 새로고침"
                    disabled={pending}
                    onClick={() =>
                      void refresh(room.info.id)
                        .then(() => notice('최신 기록을 확인했어요.'))
                        .catch(() => {})
                    }
                  >
                    <RefreshCw size={18} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
            {!room && (
              <div className="yb-offline">
                <span>사진을 함께 모으고 싶으세요?</span>
                <button className="yb-text" onClick={() => show({ kind: 'create' })}>
                  모임 만들기
                </button>
                <button className="yb-text" onClick={() => show({ kind: 'restore' })}>
                  기기 바꾸기
                </button>
              </div>
            )}
            <Journal key={[area, page.index, room?.info.id].join('-')} area={area} c={c} start={page.date} />
          </div>
        ) : !ready ? (
          <div className="yb-boot" role="status">
            <Leaf aria-hidden="true" />내 관찰을 여는 중…
          </div>
        ) : (
          <Welcome show={show} />
        )}
      </main>
      {message && (
        <div className="yb-toast" role="status">
          {message}
          <button aria-label="알림 닫기" className="yb-icon" onClick={() => notice('')}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}
      {sheet && <div key={sheet.kind}>{panel(sheet)}</div>}
    </div>
  );
}
