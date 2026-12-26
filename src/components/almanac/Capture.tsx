'use client';
import { useEffect, useRef, useState } from 'react';
import { Camera, Images, LockKeyhole, Check, Users, ArrowRight, ScanLine, MapPin } from 'lucide-react';
import { autoPick, readPlaces, rememberPlace } from '@/lib/yearbook/subject-places';
import type { Place, Suggestion } from '@/lib/yearbook/same-tree';
import {
  hasLocationConsent,
  isProtectedSpecies,
  locateOnceWithConsent,
  prepareSharedLocation,
  readLocationConsent,
  saveLocationConsent,
  withdrawLocationConsent,
  type LocationConsent,
} from '@/lib/location-consent';
import { GhostCamera } from './GhostCamera';
import { isoKorea, validDay, phases, type Phase, type Moment } from '@/lib/almanac';
import { change, identity } from './network';
import {
  personal,
  compressed,
  openImage,
  removeHere,
  saveHere,
  submission,
  type Personal,
  type Entry,
} from './library';
import {
  check,
  Dialog,
  formatDay,
  getAuthor,
  getName,
  Picture,
  Toggle,
  useTask,
  type Controls,
} from './common';

function localStore() {
  try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; }
}

export function Capture({ c, group, tree }: { c: Controls; group: boolean; tree?: string }) {
  // A phone may go offline while its native camera is open. Keep the selected target.
  const [initialRoom] = useState(group ? c.room : null);
  const active = initialRoom && initialRoom.info.id === c.room?.info.id ? c.room : initialRoom;
  const choices =
    active?.subjects ||
    Array.from(new Map(c.local.map((r) => [r.tree, { id: r.tree, name: r.label, hint: '' }])).values());
  const [selected, setSelected] = useState(tree || choices[0]?.id || '');
  // Same tree, picked by itself from where this photo was taken (plan Y3). The person can still change it.
  const touched = useRef(Boolean(tree));
  const [locationConsent, setLocationConsent] = useState<LocationConsent | null>(null);
  const locateAbort = useRef<AbortController | null>(null);
  const [here, setHere] = useState<Place | null>(null);
  const [near, setNear] = useState<Suggestion | null>(null);
  const chosen = choices.find((t) => t.id === selected);
  useEffect(() => {
    setLocationConsent(readLocationConsent(localStore()));
    return () => locateAbort.current?.abort();
  }, []);
  const locationAllowed = hasLocationConsent(locationConsent);
  const [newName, setNewName] = useState('');
  const [date, setDate] = useState(isoKorea());
  const [phase, setPhase] = useState<Phase>('잎');
  const [note, setNote] = useState('');
  const [question, setQuestion] = useState('');
  const [photo, setPhoto] = useState('');
  const [reading, setReading] = useState(false);
  const index = useRef(0);
  const camera = useRef<HTMLInputElement>(null);
  const album = useRef<HTMLInputElement>(null);
  const task = useTask();
  const busy = task.busy || reading;
  const previous = (active?.entries || c.local).find((r) => r.tree === selected && r.date <= date);
  // The last personal photo of this subject, for lining up the same angle.
  const [ghost, setGhost] = useState('');
  const [aligning, setAligning] = useState(false);
  const previousId = previous && personal(previous) ? previous.id : '';
  useEffect(() => {
    let live = true;
    setGhost('');
    if (previousId) void openImage(previousId).then((src) => { if (live) setGhost(src); }).catch(() => {});
    return () => { live = false; };
  }, [previousId]);
  async function pick(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    await takePhoto(file);
  }
  function detectPlace(consent: LocationConsent | null, ticket: number) {
    if (!hasLocationConsent(consent)) return;
    locateAbort.current?.abort();
    const abort = new AbortController();
    locateAbort.current = abort;
    void locateOnceWithConsent(consent, { signal: abort.signal })
      .then((place) => {
        if (abort.signal.aborted || ticket !== index.current || !place) return;
        setHere(place);
        if (choices.length) {
          const top = autoPick(place, choices, readPlaces(localStore()));
          if (top && !touched.current) {
            setSelected(top.id);
            setNear(top);
          }
        }
      })
      .catch(() => {});
  }
  function allowLocation() {
    const next = saveLocationConsent(localStore());
    setLocationConsent(next);
    detectPlace(next, index.current);
  }
  function revokeLocation() {
    locateAbort.current?.abort();
    locateAbort.current = null;
    withdrawLocationConsent(localStore());
    setLocationConsent(null);
    setHere(null);
    setNear(null);
  }
  async function takePhoto(file: File) {
    const ticket = ++index.current;
    setReading(true);
    task.setError('');
    try {
      const next = await compressed(file);
      if (ticket === index.current) setPhoto(next);
      const consent = locationConsent ?? readLocationConsent(localStore());
      if (ticket === index.current && hasLocationConsent(consent)) {
        detectPlace(consent, ticket);
      }
    } catch (e) {
      if (ticket === index.current)
        task.setError(
          e instanceof Error && !(e instanceof DOMException)
            ? e.message
            : '사진을 읽을 수 없어요. 다른 파일을 골라 주세요.',
        );
    } finally {
      if (ticket === index.current) setReading(false);
    }
  }
  async function save() {
    if (!photo) throw Error('사진 한 장을 먼저 골라 주세요.');
    if (!validDay(date)) throw Error('오늘까지의 실제 관찰 날짜를 입력해 주세요.');
    if (!note.trim()) throw Error('눈에 보인 특징이나 변화를 한 줄로 남겨 주세요.');
    const label = chosen?.name || newName.trim();
    if (!label || (!chosen && active)) throw Error('관찰 대상을 골라 주세요.');
    check(label, note, question);
    const id = crypto.randomUUID();
    const row: Personal = {
      local: true,
      id,
      label,
      created: Date.now(),
      author: 'me',
      date,
      tree: chosen?.id || crypto.randomUUID(),
      phase,
      note: note.trim(),
      question: question.trim(),
      monthly: false,
      annual: false,
      rev: 1,
      ...(active ? { origin: active.info.id } : {}),
    };
    await saveHere(row, photo);
    const activeConsent = locationConsent ?? readLocationConsent(localStore());
    if (here && hasLocationConsent(activeConsent) && !isProtectedSpecies({ name: label, hint: chosen?.hint })) {
      rememberPlace(localStore(), row.tree, here);
    }
    await c.reloadLocal();
    c.visit('mine', date);
    c.show({ kind: 'saved', entry: row });
  }
  return (
    <Dialog title={group ? '모임 관찰 남기기' : '관찰 남기기'} close={() => c.show(null)} locked={task.busy}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void task.run(save);
        }}
      >
        <input
          hidden
          ref={camera}
          type="file"
          accept="image/*"
          capture="environment"
          aria-label="촬영한 사진"
          onChange={(e) => void pick(e.currentTarget)}
        />
        <input
          hidden
          ref={album}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="관찰 사진 파일"
          onChange={(e) => void pick(e.currentTarget)}
        />
        {aligning && ghost ? (
          <GhostCamera
            ghost={ghost}
            onClose={() => setAligning(false)}
            onCapture={(file) => {
              setAligning(false);
              void takePhoto(file);
            }}
          />
        ) : null}
        {photo ? <img className="yb-chosen" src={photo} alt="저장할 사진 미리보기" /> : null}
        <div className={'yb-uploads' + (photo ? ' has-photo' : '')}>
          <button type="button" onClick={() => camera.current?.click()} disabled={busy}>
            <Camera aria-hidden="true" />
            {photo ? '다시 찍기' : '사진 찍기'}
          </button>
          <button type="button" onClick={() => album.current?.click()} disabled={busy}>
            <Images aria-hidden="true" />
            {photo ? '사진 바꾸기' : '사진 고르기'}
          </button>
          {ghost && !aligning && (
            <button type="button" onClick={() => setAligning(true)} disabled={busy}>
              <ScanLine aria-hidden="true" />
              지난 사진에 맞춰 찍기
            </button>
          )}
        </div>
        {reading && <p role="status">저장할 사진을 준비하고 있어요…</p>}
        {!photo && (
          <p className="yb-small">JPEG, PNG, WebP · 최대 15MB. 원본과 별도로 작은 사본을 저장해요.</p>
        )}
        {choices.length > 0 && (
          <label>
            관찰 대상
            <select value={selected} onChange={(e) => { touched.current = true; setNear(null); setSelected(e.target.value); }}>
              {choices.map((t, i) => (
                <option key={t.id} value={t.id}>
                  {i + 1}. {t.name}
                </option>
              ))}
              {!active && <option value="">새로운 대상 추가</option>}
            </select>
          </label>
        )}
        {near && near.id === selected && (
          <p className="yb-near" role="status">
            <MapPin aria-hidden="true" size={16} />
            지난번 그 자리예요{near.distanceM !== null ? ` · 약 ${Math.round(near.distanceM)}m` : ''}
          </p>
        )}
        <div>
          <button
            type="button"
            className="yb-text"
            disabled={busy}
            onClick={locationAllowed ? revokeLocation : allowLocation}
          >
            <MapPin aria-hidden="true" size={16} />
            {locationAllowed ? '관찰 위치 사용 끄기' : '관찰 위치 사용 동의'}
          </button>
          <p className="yb-small">
            {locationAllowed
              ? '정확한 위치는 내 기기에만 남아요. 공유할 땐 격자 좌표만 쓰고 보호종은 빼요.'
              : '동의하기 전엔 위치를 읽지 않아요. 공유본은 격자 좌표, 보호종은 좌표를 빼요.'}
          </p>
        </div>
        {!selected && (
          <label>
            대상 이름
            <input
              required
              maxLength={36}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="예) 벚나무 2호"
            />
          </label>
        )}
        {chosen && (
          <span className="yb-small">
            {chosen.hint || '같은 나무나 같은 관찰 장소일 때만 이어서 기록해 주세요.'}
          </span>
        )}
        {previous && (
          <div className="yb-previous">
            <Picture entry={previous} alt="지난 관찰 사진" />
            <div>
              <small>{previous.date} · 지난 기록</small>
              <p>{previous.question || previous.note}</p>
            </div>
          </div>
        )}
        <div className="yb-pair">
          <label>
            관찰 날짜
            <input
              type="date"
              max={isoKorea()}
              min="1900-01-01"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label>
            관찰한 모습
            <select value={phase} onChange={(e) => setPhase(e.target.value as Phase)}>
              {phases.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          한 줄 관찰
          <textarea
            rows={2}
            required
            maxLength={240}
            placeholder="어느 가지에서 무엇이 보였나요?"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <label>
          다음 관찰자에게 질문 (선택)
          <input
            maxLength={120}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="다음 주에도 이 꽃이 남아 있을까요?"
          />
        </label>
        {task.status}
        <button type="submit" className="yb-action" disabled={busy}>
          <LockKeyhole size={17} aria-hidden="true" />내 기기에 저장
        </button>
        <p className="yb-small">지금은 나만 볼 수 있어요. 저장 후 모임 공유를 따로 선택합니다.</p>
      </form>
    </Dialog>
  );
}

export function Saved({ entry, c }: { entry: Personal; c: Controls }) {
  return (
    <Dialog title="내 기기에 저장했어요" close={() => c.show(null)}>
      <div className="yb-saved">
        <Check aria-hidden="true" />
        <p>
          {entry.label} · {entry.date}
        </p>
      </div>
      <p>공유하기 전에는 이 브라우저에서만 보입니다.</p>
      {c.room ? (
        <button className="yb-action" onClick={() => c.show({ kind: 'share', entry })}>
          <Users aria-hidden="true" size={18} />
          모임에 공유하기
        </button>
      ) : (
        <button className="yb-action" onClick={() => c.show({ kind: 'create' })}>
          모임 만들기
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      )}
      <button className="yb-secondary" onClick={() => c.show(null)}>
        나만 보기 유지
      </button>
    </Dialog>
  );
}

function Choices({
  monthly,
  annual,
  setMonthly,
  setAnnual,
  disabled,
}: {
  disabled: boolean;
  monthly: boolean;
  annual: boolean;
  setMonthly: (b: boolean) => void;
  setAnnual: (b: boolean) => void;
}) {
  return (
    <div className="yb-permissions">
      <h3>도감에 실을까요? (선택)</h3>
      <p className="yb-small">
        허용한 범위에만 사진과 글, 별명이 실려요. 모임원이 이 도감을 PDF로 저장할 수 있어요.
      </p>
      <Toggle disabled={disabled} on={monthly} toggle={() => setMonthly(!monthly)}>
        월간 도감에 수록 허용
      </Toggle>
      <Toggle disabled={disabled} on={annual} toggle={() => setAnnual(!annual)}>
        한 해 도감에 수록 허용
      </Toggle>
      <p className="yb-small">언제든지 수록을 취소할 수 있어요. 이미 받은 PDF나 출력물은 회수할 수 없어요.</p>
    </div>
  );
}

function Evidence({ entry, c }: { entry: Entry; c: Controls }) {
  return (
    <div className="yb-evidence">
      <Picture entry={entry} loading="eager" alt={getName(entry, c.room) + ' 관찰 사진'} />
      <div>
        <h3>{getName(entry, c.room)}</h3>
        <small>
          {formatDay(entry.date)} · {getAuthor(entry, c.room)} · {entry.phase}
        </small>
        <p>{entry.note}</p>
        {entry.question && <p className="yb-question">다음 질문 · {entry.question}</p>}
      </div>
    </div>
  );
}

export function Share({ c, entry }: { c: Controls; entry: Personal }) {
  const room = c.room!;
  const [tree, setTree] = useState(room.subjects.some((t) => t.id === entry.tree) ? entry.tree : '');
  const [safe, setSafe] = useState(false);
  const [monthly, setMonthly] = useState(false);
  const [annual, setAnnual] = useState(false);
  const [locationConsent] = useState<LocationConsent | null>(() => readLocationConsent(localStore()));
  const [savedPlaces] = useState(() => readPlaces(localStore()));
  const task = useTask();
  const selectedSubject = room.subjects.find((t) => t.id === tree);
  const subjectName = selectedSubject?.name || entry.label;
  const subjectHint = selectedSubject?.hint || '';
  const protectedSpecies =
    isProtectedSpecies({ name: subjectName, hint: subjectHint }) || isProtectedSpecies({ name: entry.label });
  const sharedLocation = prepareSharedLocation({
    consent: locationConsent,
    place: savedPlaces[tree] || savedPlaces[entry.tree] || null,
    name: subjectName,
    hint: subjectHint,
    protection: protectedSpecies ? 'protected' : undefined,
  });
  async function share() {
    if (!tree || !safe) throw Error('같은 대상을 고르고 인물·개인정보가 없는지 확인해 주세요.');
    const id = await submission(entry.id, room.info.id, room.info.actor, true);
    if (!id) throw Error('원래 기록을 다시 확인해 주세요.');
    const { date, note, question, phase } = entry;
    if (room.entries.some((x) => x.id === id))
      throw Error('이미 공유한 기록이에요. 모임에서 수록을 변경할 수 있어요.');
    await change({
      action: 'post',
      ...identity(room),
      id,
      tree,
      date,
      note,
      question,
      phase,
      photo: await openImage(entry.id),
      monthly,
      annual,
      safe: true,
      share: true,
    });
    const active = await c.refresh(room.info.id);
    const post = active?.entries.find((p) => p.id === id);
    if (!post) throw Error('공유 결과를 확인하지 못했어요. 모임을 다시 열어 확인해 주세요.');
    c.show(null);
    c.visit('group', date);
    c.notice(
      post.monthly === monthly && post.annual === annual && post.tree === tree
        ? '모임에서 함께 볼 수 있어요.'
        : '먼저 공유한 내용이 있어요. 모임에서 수록 내역을 확인해 주세요.',
    );
  }
  return (
    <Dialog title="보낼 내용 확인" close={() => c.show(null)} locked={task.busy}>
      <Evidence entry={entry} c={c} />
      <p>
        <strong>{room.info.name}</strong> 모임원에게 이 사진과 글, 날짜와 별명({room.info.alias})을 보냅니다.
        다른 사진은 보내지 않아요.
      </p>
      <label>
        모임에서 같은 관찰 대상 선택
        <select disabled={task.busy} value={tree} onChange={(e) => setTree(e.target.value)}>
          <option value="">직접 골라 주세요</option>
          {room.subjects.map((t) => (
            <option value={t.id} key={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      {tree && (
        <p className="yb-small">
          {selectedSubject?.hint || '같은 종류여도 다른 나무라면 따로 기록해 주세요.'}
        </p>
      )}
      <p className="yb-small">
        {protectedSpecies
          ? '보호종은 위치 좌표를 보내지 않아요.'
          : sharedLocation.included
            ? `공유 위치 기준: ${sharedLocation.gridLabel} · 정확한 좌표는 보내지 않아요.`
            : '정확한 위치 좌표는 보내지 않아요.'}
      </p>
      <Toggle disabled={task.busy} on={safe} toggle={() => setSafe(!safe)}>
        내가 찍은 사진이며 사람, 개인정보와 민감한 위치가 없어요.
      </Toggle>
      <Choices disabled={task.busy} {...{ monthly, annual, setMonthly, setAnnual }} />
      {task.status}
      <button
        className="yb-action"
        disabled={!safe || !tree || task.busy}
        onClick={() => void task.run(share)}
      >
        이 사진과 글 모임에 보내기
      </button>
      <button className="yb-text" onClick={() => c.show(null)} disabled={task.busy}>
        비공개 유지
      </button>
    </Dialog>
  );
}

export function Detail({ c, entry }: { c: Controls; entry: Entry }) {
  const room = c.room;
  const mine = personal(entry);
  const [monthly, setMonthly] = useState(entry.monthly);
  const [annual, setAnnual] = useState(entry.annual);
  const task = useTask();
  const actual = mine ? entry : room?.entries.find((r) => r.id === entry.id);
  const close = () => c.show(null);
  if (!actual)
    return (
      <Dialog title="더 이상 볼 수 없어요" close={close}>
        <p>기록이 삭제되었거나 공유가 철회되었어요.</p>
      </Dialog>
    );
  async function changeRights(r: Moment) {
    if (!room) return;
    await change({ action: 'rights', ...identity(room), id: r.id, rev: r.rev, monthly, annual });
    await c.refresh(room.info.id);
    close();
    c.notice('수록 설정을 저장했어요.');
  }
  function remove() {
    c.show({
      kind: 'confirm',
      title: mine
        ? '기기에서 지울까요?'
        : room?.info.actor === entry.author
          ? '공유를 철회할까요?'
          : '모임에서 삭제할까요?',
      explanation: mine
        ? '이 기기의 사진과 글이 지워져요. 모임에 보낸 사본은 남으니 필요하면 모임에서도 공유를 철회해 주세요.'
        : '모임의 사진과 글, 월호와 연감에서 삭제합니다. 개인 기기의 기록과 이미 받은 사본은 유지됩니다.',
      button: mine ? '기기에서 삭제' : '모임에서 삭제',
      accept: async () => {
        if (mine) {
          await removeHere(entry.id);
          await c.reloadLocal();
        } else if (room) {
          await change({ action: 'withdraw', ...identity(room), id: entry.id });
          await c.refresh(room.info.id);
        }
        close();
        c.notice(mine ? '기기에서 삭제했어요.' : '모임에서 삭제했어요.');
      },
    });
  }
  return (
    <Dialog title={mine ? '내 관찰 · 비공개' : '모임의 관찰'} close={close} locked={task.busy}>
      <Evidence entry={actual} c={c} />
      {mine && (
        <p className="yb-small">
          이 기기에 있는 개인 원본입니다. 모임에 보낸 사진은 모임에서 수록과 공유를 관리하세요.
        </p>
      )}
      <button
        className="yb-secondary"
        disabled={task.busy}
        onClick={() => c.show({ kind: 'capture', room: !mine, tree: entry.tree })}
      >
        <Camera size={18} aria-hidden="true" />
        같은 대상 다시 관찰하기
      </button>
      {mine && room && (
        <button className="yb-action" onClick={() => c.show({ kind: 'share', entry })}>
          {room.info.name}에 공유하기
        </button>
      )}
      {mine && !room && (
        <button className="yb-text" onClick={() => c.show({ kind: 'create' })}>
          모임 만들기
        </button>
      )}
      {!mine && entry.author === room?.info.actor && (
        <>
          <Choices disabled={task.busy} {...{ monthly, annual, setMonthly, setAnnual }} />
          {task.status}
          <button
            className="yb-action"
            disabled={task.busy || (entry.monthly === monthly && entry.annual === annual)}
            onClick={() => void task.run(() => changeRights(entry))}
          >
            수록 설정 저장
          </button>
        </>
      )}
      {(mine || entry.author === room?.info.actor || room?.info.owner) && (
        <button className="yb-text yb-destructive" disabled={task.busy} onClick={remove}>
          {mine ? '기기에서 삭제' : entry.author === room?.info.actor ? '공유 철회' : '모임에서 삭제'}
        </button>
      )}
    </Dialog>
  );
}
