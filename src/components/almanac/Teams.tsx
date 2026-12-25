'use client';
import { useEffect, useRef, useState } from 'react';
import { ChevronRight, KeyRound, Link2, Plus, Users } from 'lucide-react';
import { parseInvite, type BookAction } from '@/lib/almanac';
import { change, identity, invitation, problem } from './network';
import { Dialog, CopyText, useTask, check, formatDay, type Controls, type Sheet } from './common';

export function Teams({ sheet, c }: { sheet: Sheet; c: Controls }) {
  const { room, show, visit, refresh } = c;
  const [alias, setAlias] = useState('');
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [hint, setHint] = useState('');
  const [input, setInput] = useState(sheet.kind === 'join' ? sheet.code || '' : '');
  const [preview, setPreview] = useState<{ name: string; member: boolean }>();
  const [checking, setChecking] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [reveal, setReveal] = useState(false);
  const code = parseInvite(input);
  const task = useTask();
  const close = () => show(null);
  const attempted = useRef('');
  const disabled = task.busy;
  async function update(action: BookAction, message: string, stay = false) {
    const result = await change(action);
    const active = await refresh(result.group);
    if (result.group && !active) throw Error('모임을 열지 못했어요. 이 브라우저에서 쿠키를 허용해 주세요.');
    if (!stay) {
      close();
      visit(active ? 'group' : 'mine');
    }
    c.notice(message);
  }
  useEffect(() => {
    if (sheet.kind !== 'join' || !code) return;
    let dead = false;
    setChecking(true);
    attempted.current = code;
    change({ action: 'preview', code })
      .then((r) => {
        if (!dead) setPreview({ name: r.name || '관찰 모임', member: !!r.member });
      })
      .catch((e) => {
        if (!dead) setPreviewError(problem(e));
      })
      .finally(() => {
        if (!dead) setChecking(false);
      });
    return () => {
      dead = true;
    };
  }, [sheet.kind, code]);

  const nickname = (
    <label>
      내 별명
      <input
        required
        maxLength={16}
        autoComplete="off"
        value={alias}
        placeholder="예) 산새"
        onChange={(e) => setAlias(e.target.value)}
      />
    </label>
  );
  if (sheet.kind === 'create')
    return (
      <Dialog title="모임 만들기" close={close} locked={disabled}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void task.run(async () => {
              check(name, alias, subject);
              if (!name.trim() || !alias.trim() || !subject.trim()) throw Error('빈칸을 모두 채워 주세요.');
              const result = await change({ action: 'create', name, subject, alias });
              const active = await refresh(result.group);
              if (!active?.info.owner) throw Error('모임을 열지 못했어요. 브라우저 쿠키를 확인해 주세요.');
              visit('group');
              show({ kind: 'invite' });
            });
          }}
        >
          <p>함께 지켜볼 나무 한 그루나 작은 화단부터 정해요. 초대받은 사람이 모임에 참여할 수 있어요.</p>
          <label>
            모임 이름
            <input
              required
              maxLength={36}
              autoComplete="off"
              placeholder="예) 토요일 숲 산책"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          {nickname}
          <label>
            첫 관찰 대상
            <input
              required
              maxLength={36}
              placeholder="예) 두 갈래 벚나무"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </label>
          <p className="yb-small">
            모임 이름, 별명, 대상은 서버에 저장돼요. 실명, 연락처와 정확한 위치는 적지 마세요. 나중에 관찰
            대상을 더할 수 있어요.
          </p>
          {task.status}
          <button className="yb-action" disabled={disabled}>
            만들고 초대 링크 받기
          </button>
        </form>
      </Dialog>
    );
  if (sheet.kind === 'join')
    return (
      <Dialog title="초대받은 모임" close={close} locked={disabled}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void task.run(async () => {
              if (!preview || !code || attempted.current !== code) throw Error('초대 링크를 확인해 주세요.');
              check(alias);
              if (!preview.member && !alias.trim()) throw Error('모임에서 쓸 별명을 적어 주세요.');
              await update(
                { action: 'join', code, alias: preview.member ? '산새' : alias },
                preview.member ? '모임을 열었어요.' : '모임에 참여했어요.',
              );
            });
          }}
        >
          {!preview && (
            <label>
              초대 링크 또는 초대 코드
              <input
                autoComplete="off"
                spellCheck={false}
                value={input}
                required
                placeholder="초대받은 주소를 붙여 넣으세요"
                onChange={(e) => {
                  setInput(e.target.value);
                  setPreviewError('');
                  task.setError('');
                }}
              />
            </label>
          )}
          {checking && code && <p role="status">초대를 확인하고 있어요…</p>}
          {!code && input && <p className="yb-small">링크 끝의 초대 코드까지 모두 넣어 주세요.</p>}
          {previewError && (
            <p role="alert" className="yb-error">
              {previewError}
            </p>
          )}
          {preview && (
            <>
              <h3>{preview.name}</h3>
              {preview.member ? (
                <p>이미 참여하고 있는 모임이에요.</p>
              ) : (
                <>
                  <p>입력한 별명이 모임원에게 표시돼요. 실명이나 연락처는 적지 마세요.</p>
                  {nickname}
                  <p className="yb-small">참여해도 이 기기의 개인 사진은 공유되지 않아요.</p>
                </>
              )}
              <button
                type="button"
                className="yb-text"
                onClick={() => {
                  setPreview(undefined);
                  setInput('');
                  task.setError('');
                }}
              >
                다른 초대 링크 입력
              </button>
            </>
          )}
          {task.status}
          <button className="yb-action" disabled={disabled || !preview || !code}>
            {preview?.member ? '내 모임 열기' : '모임에 참여하기'}
          </button>
        </form>
      </Dialog>
    );
  if (sheet.kind === 'restore')
    return (
      <Dialog title="기기 바꾸기" close={close} locked={disabled}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void task.run(async () => {
              if (!/^[a-f0-9]{48}$/.test(input.trim())) throw Error('이전 기기의 연결 코드를 확인해 주세요.');
              await update({ action: 'restore', code: input.trim() }, '이 기기에서 모임을 이어갈 수 있어요.');
            });
          }}
        >
          <p>
            기존 기기에서 ‘모임 관리 → 기기 연결 코드’를 열어 코드를 받으세요. 모임과 작성자 권한을 이
            브라우저로 옮깁니다.
          </p>
          <label>
            기기 연결 코드
            <input
              required
              autoComplete="off"
              spellCheck={false}
              type="password"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </label>
          <p className="yb-small">
            이전 기기의 모임 연결이 끊겨요. 비공개 사진은 각 기기에 그대로 남습니다. 모임 초대 링크와는
            달라요.
          </p>
          {task.status}
          <button className="yb-action" disabled={disabled}>
            이 기기로 모임 옮기기
          </button>
        </form>
      </Dialog>
    );
  if (sheet.kind === 'info')
    return (
      <Dialog title="한 해 도감 사용법" close={close}>
        <h3>처음엔 나만 보게</h3>
        <p>
          매주 같은 대상을 찍고 지난 사진과 비교해 보세요. 내 기록은 이 브라우저에 저장되고 공유 전에는 사진이
          전송되지 않아요. 기기 데이터를 지우면 비공개 기록도 사라집니다.
        </p>
        <h3>친구와 함께</h3>
        <p>
          모임을 만들거나 초대 링크로 참여하세요. 공용 기기는 피하고 쿠키를 지우기 전에 ‘모임 관리’에서 기기
          연결 코드를 보관하세요. 이메일이나 비밀번호 재설정은 지원하지 않아요.
        </p>
        <h3>내가 고른 사진으로 책 만들기</h3>
        <p>
          모임에 보낸 사진은 모임원에게 보여요. 월호와 연감에 각각 허용한 사진만 모임 도감에 실립니다.
          모임원은 이를 PDF로 저장할 수 있어요.
        </p>
        <p>
          한 주는 한국의 월요일부터 일요일까지예요. 관찰한 날로 달과 해를 고르고, 연속으로 기록하지 않아도 빈
          주는 그대로 두어요.
        </p>
        <h3>사진과 권한 관리</h3>
        <p>
          공유본은 크기를 줄이고 사진 파일의 위치 정보를 제거합니다. 얼굴이나 주소가 보이는 사진은 보내지
          마세요. 모임에서 기록을 열어 수록을 변경하거나 공유를 철회할 수 있어요. 이미 받은 사본은 회수할 수
          없어요.
        </p>
        <p className="yb-small">
          기기 연결은 최대 1년간 유지됩니다. 한 모임은 30명, 관찰 대상 40개, 공유 기록 3,000개까지 지원합니다.
          저장 공간이 차면 새 공유가 중단됩니다. 원본 사진은 따로 보관하세요.
        </p>
        <a className="yb-secondary" href="/yearbook/">
          벚나무 공동 도감 예시 읽기
        </a>
      </Dialog>
    );
  if (!room)
    return (
      <Dialog title="모임을 열 수 없어요" close={close}>
        <p>모임 연결 상태를 확인해 주세요.</p>
      </Dialog>
    );
  const { info, invitation: link } = room;
  const actor = identity(room);
  if (sheet.kind === 'add')
    return (
      <Dialog title="관찰 대상 추가" close={close} locked={disabled}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void task.run(async () => {
              check(name, hint);
              await update({ action: 'addSubject', ...actor, name, hint }, '관찰 대상을 추가했어요.');
            });
          }}
        >
          <label>
            대상 별칭
            <input
              required
              maxLength={36}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="예) 단풍나무 2호"
            />
          </label>
          <label>
            알아보는 방법 (선택)
            <input
              maxLength={96}
              value={hint}
              onChange={(e) => setHint(e.target.value)}
              placeholder="예) 뿌리 가까이에서 줄기가 갈라져요"
            />
          </label>
          <p className="yb-small">같은 종류라도 다른 개체는 다른 별칭을 써요. 주소는 적지 마세요.</p>
          {task.status}
          <button className="yb-action" disabled={disabled}>
            대상 추가하기
          </button>
        </form>
      </Dialog>
    );
  if (sheet.kind === 'recover' || sheet.kind === 'connectKey')
    return (
      <Dialog title="기기 연결 코드" close={close} locked={disabled}>
        <p>
          이 코드를 가진 사람은 모든 모임과 작성자 권한을 가져갈 수 있어요. 초대에 사용하거나 다른 사람에게
          전달하지 마세요.
        </p>
        {sheet.kind === 'connectKey' ? (
          <>
            <CopyText text={sheet.code} label="내 연결 코드" />
            <p>
              이 창을 닫으면 다시 볼 수 없어요. 새 기기의 시작 화면에서 ‘기기 바꾸기’를 누르고 입력하면 이전
              기기의 연결이 끊겨요.
            </p>
            <button className="yb-secondary" onClick={close}>
              보관했어요
            </button>
          </>
        ) : (
          <>
            <p className="yb-small">
              한 번만 쓸 수 있고 새로 발급하면 이전 코드는 만료돼요. 사진 원본은 옮겨지지 않아요.
            </p>
            {task.status}
            <button
              className="yb-action"
              disabled={disabled}
              onClick={() =>
                void task.run(async () => {
                  const { code } = await change({ action: 'recovery', ...actor });
                  if (code) show({ kind: 'connectKey', code });
                })
              }
            >
              내 연결 코드 발급
            </button>
          </>
        )}
      </Dialog>
    );
  if (sheet.kind === 'invite')
    return (
      <Dialog title="모임에 초대하기" close={close} locked={disabled}>
        <h3>{info.name}</h3>
        {link ? (
          <>
            <p>
              이 링크를 받은 사람은 7일 동안 모임에 들어와 이전 사진도 볼 수 있어요. 참여할 사람에게만
              보내세요.
            </p>
            <CopyText key={link.code} text={invitation(link.code)} label="초대 링크" />
            <p className="yb-small">
              만료일 {formatDay(new Date(link.expires + 32400000).toISOString().slice(0, 10))} · 링크 갱신 시
              이전 링크는 즉시 만료돼요.
            </p>
          </>
        ) : (
          <p>지금은 사용할 수 있는 초대 링크가 없어요.</p>
        )}
        {task.status}
        <div className="yb-actions">
          <button
            className="yb-secondary"
            disabled={disabled}
            onClick={() =>
              void task.run(() =>
                update({ action: 'invite', enable: true, ...actor }, '새 링크를 만들었어요.', true),
              )
            }
          >
            {link ? '링크 갱신' : '새 초대 링크 만들기'}
          </button>
          {link && (
            <button
              className="yb-text"
              disabled={disabled}
              onClick={() =>
                void task.run(() =>
                  update({ action: 'invite', enable: false, ...actor }, '초대를 중지했어요.', true),
                )
              }
            >
              초대 중지
            </button>
          )}
        </div>
        <button className="yb-text" onClick={close} disabled={disabled}>
          모임으로 돌아가기
        </button>
      </Dialog>
    );
  return (
    <Dialog title="모임 관리" close={close} locked={disabled}>
      <h3>{info.name}</h3>
      <p className="yb-small">내 별명은 {info.alias}입니다. 이 브라우저에 모임이 연결돼요.</p>
      <section className="yb-settings">
        {info.owner && (
          <button onClick={() => show({ kind: 'invite' })}>
            <Link2 />
            초대 링크 관리
            <ChevronRight />
          </button>
        )}
        {info.owner && (
          <button onClick={() => show({ kind: 'add' })}>
            <Plus />
            관찰 대상 추가
            <ChevronRight />
          </button>
        )}
        <button onClick={() => show({ kind: 'recover' })}>
          <KeyRound />
          기기 연결 코드
          <ChevronRight />
        </button>
        <button onClick={() => show({ kind: 'join' })}>
          <Users />
          다른 모임에 참여
          <ChevronRight />
        </button>
        <button onClick={() => show({ kind: 'create' })}>
          <Plus />새 모임 만들기
          <ChevronRight />
        </button>
      </section>
      <h3>관찰 대상 {room.subjects.length}개</h3>
      <ul className="yb-people">
        {room.subjects.map((t) => (
          <li key={t.id}>
            <span>
              {t.name} {t.hint && <small>{t.hint}</small>}
            </span>
          </li>
        ))}
      </ul>
      <h3>모임원 {room.members.length}명</h3>
      <ul className="yb-people">
        {room.members.map((m) => (
          <li key={m.id}>
            <span>
              {m.alias}
              {m.owner ? ' · 모임장' : ''}
              {m.id === info.actor ? ' (나)' : ''}
            </span>
            {info.owner && !m.owner && (
              <button
                className="yb-text"
                aria-label={m.alias + ' 내보내기'}
                onClick={() =>
                  show({
                    kind: 'confirm',
                    title: '모임에서 내보낼까요?',
                    explanation:
                      m.alias +
                      ' 님의 공유 사진과 글이 지워지고 기존 초대 링크도 중지됩니다. 이 작업은 되돌릴 수 없어요.',
                    button: '내보내기',
                    accept: () =>
                      update({ action: 'remove', ...actor, id: m.id }, '모임원과 해당 공유본을 삭제했어요.'),
                  })
                }
              >
                내보내기
              </button>
            )}
          </li>
        ))}
      </ul>
      <button
        className="yb-text yb-destructive"
        onClick={() =>
          show({
            kind: 'confirm',
            title: info.owner ? '모임을 삭제할까요?' : '모임에서 나갈까요?',
            explanation: info.owner
              ? '모든 참여자의 공유본과 모임 도감이 영구 삭제됩니다. 각 기기의 개인 기록은 그대로 남아요.'
              : '이 모임에서 내가 공유한 사진과 글이 영구 삭제돼요. 기기에 저장한 개인 기록은 남습니다.',
            button: info.owner ? '모임 삭제' : '나가기',
            accept: () =>
              update(
                { action: info.owner ? 'close' : 'leave', ...actor },
                info.owner ? '모임을 삭제했어요.' : '모임에서 나왔어요.',
              ),
          })
        }
      >
        {info.owner ? '모임 삭제' : '모임 나가기'}
      </button>
    </Dialog>
  );
}
