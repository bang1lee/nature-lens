'use client';
import { useRef, useState } from 'react';
import { BookOpen, Camera, CalendarDays, LockKeyhole, Printer, Users, ChevronDown, Plus } from 'lucide-react';
import { editionEntries, isoKorea, weekStats } from '@/lib/almanac';
import { mondayOf } from '@/lib/yearbook';
import { type Entry, personal } from './library';
import { formatDay, getAuthor, getName, Picture, TitleMark, useTask, type Controls } from './common';
import { current } from './network';

const two = (n: number) => String(n).padStart(2, '0');
const months = Array.from({ length: 12 }, (_, i) => two(i + 1));
function monthDays(start: string) {
  const initial = start + '-01';
  const last = new Date(Date.parse(initial + 'T00:00:00Z'));
  last.setUTCMonth(last.getUTCMonth() + 1);
  last.setUTCDate(0);
  const first = mondayOf(initial);
  const result: string[] = [];
  for (let d = Date.parse(first + 'T00:00:00Z'); d <= last.getTime(); d += 604800000)
    result.push(new Date(d).toISOString().slice(0, 10));
  return result;
}
function weekLabel(start: string, period: string) {
  const end = new Date(Date.parse(start + 'T00:00:00Z') + 518400000).toISOString().slice(0, 10);
  return (
    (start.startsWith(period) ? Number(start.slice(-2)) : 1) +
    '~' +
    (end.startsWith(period)
      ? Number(end.slice(-2))
      : new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0)).getUTCDate()) +
    '일'
  );
}
export function Journal({
  c,
  area,
  start,
}: {
  c: Controls;
  area: 'mine' | 'group' | 'book';
  start?: string;
}) {
  const [onlyMe, setOnlyMe] = useState(false);
  const room = area === 'mine' || onlyMe ? null : c.room;
  const rows: Entry[] = room ? room.entries : c.local;
  const today = isoKorea();
  const initial = start || rows[0]?.date || today;
  const [year, setYear] = useState(initial.slice(0, 4));
  const [month, setMonth] = useState(area === 'book' ? '' : initial.slice(5, 7));
  const [subject, setSubject] = useState('');
  const [pageSize, setPageSize] = useState(18);
  const [allMonths, setAllMonths] = useState(false);
  const isBook = area === 'book';
  const period = month ? year + '-' + month : year;
  const years = Array.from(new Set([today.slice(0, 4), year, ...rows.map((r) => r.date.slice(0, 4))]))
    .sort()
    .reverse();
  const targets =
    room?.subjects ||
    Array.from(new Map(c.local.map((r) => [r.tree, { id: r.tree, name: r.label }])).values());
  const tree = targets.some((t) => t.id === subject) ? subject : '';
  const inYear = rows.filter((r) => r.date.startsWith(year + '-') && (!tree || r.tree === tree));
  const selected = inYear.filter((r) => r.date.startsWith(period + '-'));
  const annual = weekStats(rows, year, tree);
  const listed = selected.slice(0, pageSize);
  const weeks = month ? monthDays(period) : Array.from(new Set(listed.map((r) => mondayOf(r.date))));
  const first = targets.find((t) => t.id === tree);
  const currentWeek = mondayOf(today);
  const last = inYear[0];
  const label = room?.info.name || '내 관찰';
  const startCapture = () => c.show({ kind: 'capture', room: !!room, tree: tree || last?.tree });
  function changeYear(v: string) {
    setYear(v);
    setMonth('');
    setPageSize(18);
  }
  function changeMonth(v: string) {
    setMonth(v);
    setPageSize(18);
    setAllMonths(false);
  }
  return (
    <section aria-label={isBook ? '도감 읽기' : room ? '모임 관찰 기록' : '나의 기록'} className="yb-journal">
      <div className="yb-workhead">
        <div>
          <div className="yb-imprint">
            {isBook ? <BookOpen size={17} /> : room ? <Users size={17} /> : <LockKeyhole size={17} />}
            {isBook
              ? room
                ? '모임원용 도감'
                : '이 기기에만 있는 도감'
              : room
                ? room.members.length + '명의 모임 · ' + room.info.alias
                : '이 기기에만 저장'}
          </div>
          <h1>{isBook ? label + ' 도감' : room ? label : '나의 관찰 기록'}</h1>
        </div>
        {!isBook && (
          <div className="yb-actions">
            {room?.info.owner && (
              <button className="yb-secondary" onClick={() => c.show({ kind: 'invite' })}>
                <Users size={18} aria-hidden="true" />
                초대하기
              </button>
            )}
            <button className="yb-action" onClick={startCapture}>
              <Camera size={18} aria-hidden="true" />
              관찰 남기기
            </button>
          </div>
        )}
      </div>
      <div className="yb-tools">
        <div className={isBook ? 'yb-pickers yb-edition-pickers' : 'yb-pickers'}>
          {isBook && c.room && (
            <select
              aria-label="도감 범위"
              value={onlyMe ? 'mine' : 'group'}
              onChange={(e) => {
                const mine = e.target.value === 'mine';
                setOnlyMe(mine);
                setSubject('');
                setMonth('');
                setYear(
                  (mine ? c.local[0]?.date : c.room?.entries[0]?.date)?.slice(0, 4) || today.slice(0, 4),
                );
              }}
            >
              <option value="group">공동 도감</option>
              <option value="mine">내 도감 · 비공개</option>
            </select>
          )}
          <select aria-label="도감 연도" value={year} onChange={(e) => changeYear(e.target.value)}>
            {years.map((v) => (
              <option key={v} value={v}>
                {v}년
              </option>
            ))}
          </select>
          <select
            aria-label="대상별 보기"
            value={tree}
            onChange={(e) => {
              setSubject(e.target.value);
              setPageSize(18);
            }}
          >
            <option value="">대상 전체</option>
            {targets.map((t, i) => (
              <option key={t.id} value={t.id}>
                {i + 1}. {t.name}
              </option>
            ))}
          </select>
          {room?.info.owner && !isBook && (
            <button className="yb-text" onClick={() => c.show({ kind: 'add' })}>
              <Plus size={16} />
              대상 추가
            </button>
          )}
        </div>
        {!isBook && (
          <p className="yb-dim">
            {year}년 · {annual.weeks}주 관찰 · 사진 {annual.photos}장
            {room ? ' · ' + annual.people + '명 참여' : ''}
          </p>
        )}
      </div>
      {isBook ? (
        <Edition
          key={(room ? 'shared' : 'personal') + period + tree}
          c={{ ...c, room }}
          {...{ year, month, rows: selected, title: label, changeMonth }}
          subject={first?.name}
        />
      ) : (
        <>
          <div className="yb-months" role="group" aria-label="관찰 달력">
            {months.map((m) => {
              const count = inYear.filter((r) => r.date.slice(5, 7) === m).length;
              return (
                <button key={m} type="button" aria-pressed={m === month} onClick={() => changeMonth(m)}>
                  {+m}월<span>{count ? count + '장' : '—'}</span>
                </button>
              );
            })}
          </div>
          <div className="yb-monthhead">
            <h2>
              {month ? Number(month) + '월' : '한 해'}의 관찰 <span>{selected.length}장</span>
            </h2>
            <button
              className="yb-text"
              onClick={() => {
                changeMonth(month ? '' : today.slice(5, 7));
                setAllMonths(!!month);
              }}
            >
              <CalendarDays size={17} aria-hidden="true" />
              {month ? '한 해 전체 보기' : '월별 보기'}
            </button>
          </div>
          {last && (
            <div className="yb-prompt">
              <div>
                <span>
                  {getName(last, room)} · {last.date} · {getAuthor(last, room)}
                  {last.question ? '의 다음 질문' : '의 관찰'}
                </span>
                <p>{last.question || last.note}</p>
              </div>
              <button className="yb-text" onClick={startCapture}>
                <Camera size={17} aria-hidden="true" />
                {mondayOf(last.date) === currentWeek ? '이번 주 관찰 더하기' : '같은 대상 이어 찍기'}
              </button>
            </div>
          )}
          {!selected.length && (
            <div className="yb-empty">
              <Camera size={28} aria-hidden="true" />
              <h3>
                {rows.length
                  ? '이 기간에 남긴 기록이 없어요.'
                  : room
                    ? '우리 모임의 첫 사진을 남겨요.'
                    : '첫 관찰을 시작해 보세요.'}
              </h3>
              <p>
                {room
                  ? '관찰을 저장한 뒤 모임에 보낼 사진 한 장을 고르세요.'
                  : '같은 대상을 매주 찍으면 달력에 변화가 쌓여요.'}
              </p>
              <button className="yb-secondary" onClick={startCapture}>
                사진으로 기록하기
              </button>
              {room && c.local.length > 0 && (
                <button className="yb-text" onClick={() => c.visit('mine')}>
                  내 기록에서 사진 고르기
                </button>
              )}
            </div>
          )}
          {selected.length > 0 && (
            <div className="yb-weeks">
              {weeks.map((week) => {
                const cards = listed.filter((r) => mondayOf(r.date) === week);
                const total = selected.filter((r) => mondayOf(r.date) === week).length;
                if (!cards.length && total) return null;
                if (!cards.length && week > currentWeek) return null;
                return (
                  <section className={'yb-week' + (!cards.length ? ' yb-gap' : '')} key={week}>
                    <h3>
                      {month && !allMonths ? weekLabel(week, period) : week + ' 주'}
                      {week === currentWeek && <span>이번 주</span>}
                    </h3>
                    {cards.length ? (
                      <div className="yb-cards">
                        {cards.map((row) => (
                          <button
                            className="yb-entry"
                            key={row.id}
                            onClick={() => c.show({ kind: 'detail', entry: row })}
                          >
                            <Picture entry={row} alt={getName(row, room) + ' ' + row.phase} />
                            <span className="yb-card-text">
                              <small>
                                {row.date} · {getAuthor(row, room)}
                              </small>
                              <strong>
                                {getName(row, room)} · {row.phase}
                              </strong>
                              <span>{row.note}</span>
                              {!personal(row) && (row.monthly || row.annual) && (
                                <small>
                                  {[row.monthly ? '월호' : '', row.annual ? '연감' : '']
                                    .filter(Boolean)
                                    .join(' · ')}{' '}
                                  수록
                                </small>
                              )}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p>기록이 없는 주</p>
                    )}
                  </section>
                );
              })}
              {selected.length > pageSize && (
                <button className="yb-secondary" onClick={() => setPageSize(pageSize + 18)}>
                  기록 더 보기 <ChevronDown size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          )}
          {!room && c.room && (
            <p className="yb-dim">사진을 열어 {c.room.info.name}에 한 장씩 공유할 수 있어요.</p>
          )}
        </>
      )}
    </section>
  );
}

// Entries beyond the reading page may still be waiting on IndexedDB when printing.
async function readyToPrint(view: HTMLElement, count: number) {
  const until = Date.now() + 30000;
  for (;;) {
    if (!view.isConnected || view.querySelector('.yb-missing'))
      throw Error('저장할 사진을 모두 읽을 수 없어요.');
    const images = Array.from(view.querySelectorAll('img'));
    if (images.length === count) {
      for (const image of images) image.loading = 'eager';
      try {
        await Promise.all(images.map((image) => image.decode()));
      } catch {
        throw Error('사진을 모두 열 수 없어요. 화면을 새로고침해 주세요.');
      }
      return;
    }
    if (Date.now() > until) throw Error('사진을 준비하지 못했어요. 잠시 후 다시 시도해 주세요.');
    await new Promise((done) => setTimeout(done, 60));
  }
}

function Edition({
  c,
  year,
  month,
  rows,
  title,
  subject,
  changeMonth,
}: {
  c: Controls;
  year: string;
  month: string;
  rows: Entry[];
  title: string;
  subject?: string;
  changeMonth: (m: string) => void;
}) {
  const period = month ? year + '-' + month : year;
  const room = c.room;
  const eligible = room ? editionEntries(rows, period) : [...rows].reverse();
  const task = useTask();
  const paper = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(24);
  const kind = month ? '월간 도감' : '한 해 도감';
  const [printing, setPrinting] = useState(false);
  const visible = eligible.slice(0, printing ? undefined : limit);
  async function print() {
    const view = paper.current;
    if (!view || !eligible.length) return;
    setPrinting(true);
    const prior = document.title;
    try {
      await readyToPrint(view, eligible.length);
      if (room) {
        const fresh = await current(room.info.id);
        const available = editionEntries(fresh.active?.entries || [], period);
        const valid = new Map(available.map((row) => [row.id, row.rev]));
        if (eligible.some((row) => valid.get(row.id) !== row.rev)) {
          await c.refresh(room.info.id);
          throw Error('수록 권한이 바뀌었어요. 최신 도감을 다시 확인해 주세요.');
        }
      }
      if (!view.isConnected || view.querySelector('.yb-missing'))
        throw Error('저장할 사진을 모두 읽을 수 없어요.');
      document.title = title + ' ' + period + ' ' + kind;
      document.documentElement.classList.add('yb-print');
      // WebKit can return before the print sheet has read the page.
      await new Promise<void>((resolve, reject) => {
        const finish = () => {
          clearTimeout(timer);
          window.removeEventListener('afterprint', finish);
          resolve();
        };
        const timer = window.setTimeout(finish, 30000);
        window.addEventListener('afterprint', finish, { once: true });
        try {
          window.print();
        } catch (e) {
          clearTimeout(timer);
          window.removeEventListener('afterprint', finish);
          reject(e);
        }
      });
    } finally {
      document.title = prior;
      document.documentElement.classList.remove('yb-print');
      setPrinting(false);
    }
  }
  return (
    <div className="yb-edition">
      <div className="yb-print-tools">
        <label>
          <span>도감 종류</span>
          <select
            aria-label="도감 종류"
            value={month}
            onChange={(e) => changeMonth(e.target.value)}
            disabled={task.busy}
          >
            <option value="">한 해 도감</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {+m}월호
              </option>
            ))}
          </select>
        </label>
        {eligible.length > 0 && (
          <button className="yb-action" disabled={task.busy} onClick={() => void task.run(print)}>
            <Printer size={17} aria-hidden="true" />
            인쇄 · PDF 저장
          </button>
        )}
      </div>
      {printing ? (
        <p role="status" className="yb-dim">
          사진 {eligible.length}장과 수록 설정을 확인하고 있어요…
        </p>
      ) : (
        task.status
      )}
      <p className="yb-dim">
        {room
          ? '작성자가 ' + (month ? '월호' : '연감') + ' 수록을 허용한 사진과 글만 보입니다.'
          : '이 기기에서만 모은 개인 도감이에요.'}{' '}
        인쇄 창에서 PDF로 저장할 수 있어요.
      </p>
      {!eligible.length ? (
        <div className="yb-empty">
          <BookOpen size={28} aria-hidden="true" />
          <h3>아직 이 도감에 실린 사진이 없어요.</h3>
          <p>
            {room
              ? '모임에서 내 사진을 열고 수록을 허용해 주세요.'
              : '다른 달을 고르거나 내 기록에 사진을 남겨 주세요.'}
          </p>
          <button className="yb-secondary" onClick={() => c.visit(room ? 'group' : 'mine')}>
            {room ? '모임 기록 보기' : '내 기록 보기'}
          </button>
        </div>
      ) : (
        <>
          <div className="yb-paper" ref={paper}>
            <header>
              <TitleMark />
              <h2>
                {title} · {kind}
              </h2>
              <p>
                {year}년 {month ? Number(month) + '월' : ''} {subject} ·{' '}
                {new Set(eligible.map((r) => mondayOf(r.date))).size}주 관찰 · 사진 {eligible.length}장 ·{' '}
                {room ? '모임 내부용' : '비공개 개인용'}
              </p>
              {!month && (
                <ol className="yb-index" aria-label="달별 수록 사진">
                  {months.map((m) => {
                    const count = eligible.filter((row) => row.date.slice(5, 7) === m).length;
                    return (
                      <li key={m} className={count ? 'has-entries' : ''}>
                        <b>{Number(m)}월</b>
                        <span>{count ? count + '장' : '—'}</span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </header>
            {(month ? [month] : months).map((m) => {
              const items = visible.filter((row) => row.date.slice(5, 7) === m);
              if (!items.length) return null;
              return (
                <section key={m}>
                  <h3>{Number(m)}월</h3>
                  {items.map((row) => (
                    <article key={row.id}>
                      <Picture entry={row} alt={getName(row, room) + ' ' + row.phase} />
                      <div>
                        <small>
                          {formatDay(row.date)} · {getAuthor(row, room)}
                        </small>
                        <h4>
                          {getName(row, room)} · {row.phase}
                        </h4>
                        <p>{row.note}</p>
                        {row.question && <p className="yb-question">다음 질문 · {row.question}</p>}
                      </div>
                    </article>
                  ))}
                </section>
              );
            })}
          </div>
          {limit < eligible.length && (
            <button className="yb-secondary" onClick={() => setLimit((n) => n + 24)}>
              다음 24장 보기
            </button>
          )}
        </>
      )}
    </div>
  );
}
