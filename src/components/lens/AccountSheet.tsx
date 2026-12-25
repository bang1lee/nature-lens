'use client';

import { useEffect, useRef, useState } from 'react';
import { KeyRound, LogOut, Mail, Sparkles, UserCheck, X } from 'lucide-react';
import { createGuestNameSession } from '@/lib/lens/client';
import type { GuestSession } from '@/lib/lens/contract';
import { createLocalDemoGuestSession } from '@/lib/lens/demo-fallback';
import type { ActiveLensSession } from '@/lib/lens/session';
import { cloudConfig } from '@/lib/cloud/config';
import EmailSignIn from '../mobile/EmailSignIn';
import { useModalAccessibility } from './useModalAccessibility';

type Props = {
  open: boolean;
  onClose: () => void;
  endpoint: string | null;
  session: ActiveLensSession | null;
  vaultCount: number;
  pendingSavePrompt?: boolean;
  onGuestCreated: (guest: GuestSession) => void;
  onSupabaseAuthenticated: () => void;
  onSignOut: () => void;
};

export default function AccountSheet({
  open,
  onClose,
  endpoint,
  session,
  vaultCount,
  pendingSavePrompt = false,
  onGuestCreated,
  onSupabaseAuthenticated,
  onSignOut,
}: Props) {
  const [authTab, setAuthTab] = useState<'guest' | 'email'>('guest');
  const [nameInput, setNameInput] = useState('');
  const [recoverOpen, setRecoverOpen] = useState(false);
  const [claimOwnerId, setClaimOwnerId] = useState('');
  const [claimCode, setClaimCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sheetRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const guestRequest = useRef(0);

  function closeSheet() {
    guestRequest.current++;
    setBusy(false);
    onClose();
  }

  useModalAccessibility(open, sheetRef, closeSheet, inputRef);

  useEffect(() => {
    if (!open) return;
    setError('');
    setRecoverOpen(false);
    return () => { guestRequest.current++; };
  }, [open]);

  if (!open) return null;

  async function submitGuestName(e: React.FormEvent) {
    e.preventDefault();
    const clean = nameInput.normalize('NFC').trim().replace(/\s+/g, ' ');
    if (clean.length < 2 || clean.length > 24) {
      setError('이름은 2~24자로 적어 주세요.');
      return;
    }
    if (/[<>`"'\\]/.test(clean)) {
      setError('사용할 수 없는 문자가 포함되어 있어요.');
      return;
    }
    if (busy) return;
    if (!endpoint) {
      setBusy(true);
      setError('');
      try {
        const guest = createLocalDemoGuestSession(clean);
        setNameInput('');
        setClaimOwnerId('');
        setClaimCode('');
        onGuestCreated(guest);
      } catch (err) {
        setError(err instanceof Error ? err.message : '임시 아이디 발급에 실패했어요.');
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    setError('');
    const request = ++guestRequest.current;
    try {
      const payload =
        recoverOpen && claimOwnerId.trim() && claimCode.trim()
          ? { displayName: clean, claimOwnerId: claimOwnerId.trim(), claimCode: claimCode.trim() }
          : { displayName: clean };
      const guest = await createGuestNameSession(endpoint, payload);
      if (request !== guestRequest.current) return;
      setNameInput('');
      setClaimOwnerId('');
      setClaimCode('');
      onGuestCreated(guest);
    } catch (err) {
      if (request === guestRequest.current) setError(err instanceof Error ? err.message : '아이디 발급에 실패했어요.');
    } finally {
      if (request === guestRequest.current) setBusy(false);
    }
  }

  return (
    <div className="nl2-sheet-backdrop" onClick={closeSheet}>
      <section
        ref={sheetRef}
        className="nl2-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nl2-account-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="nl2-sheet-head">
          <div>
            <h2 id="nl2-account-title">
              {session
                ? '내 보관함 연결 계정'
                : pendingSavePrompt
                  ? '이름 하나만 정하면 사진이 저장돼요'
                  : '내 식물 기록함 시작하기'}
            </h2>
            <p>
              {session
                ? endpoint
                  ? '저장된 사진은 나만 보는 비공개 서버함에 보관됩니다.'
                  : '사진과 메모는 이 브라우저에만 저장돼요. 이 사이트의 데이터를 지우면 기록도 삭제돼요.'
                : endpoint
                  ? '가상 이름만 적어도 즉시 개인 아이디와 비공개 서버 보관함이 열려요.'
                  : '별명을 정하면 사진과 기록을 이 브라우저에 저장할 수 있어요.'}
            </p>
          </div>
          <button type="button" className="nl2-icon-btn" aria-label="계정 창 닫기" onClick={closeSheet}>
            <X size={20} />
          </button>
        </header>

        {session ? (
          <div className="nl2-account-card">
            <div className="nl2-account-row">
              <UserCheck size={22} className="nl2-text-key" aria-hidden="true" />
              <div>
                <strong>{session.displayName}</strong>
                <span>
                  {session.mode === 'guest-name' ? '임시 이름 보관함' : '이메일 정식 회원'} · 보관 기록 {vaultCount}건
                </span>
              </div>
            </div>
            <p className="nl2-account-id">식별 ID: {session.ownerId}</p>
            {endpoint && session.mode === 'guest-name' && session.claimCode && (
              <div className="nl2-claim-box">
                <KeyRound size={15} aria-hidden="true" />
                <div>
                  <strong>이어가기 코드: {session.claimCode}</strong>
                  <span>다른 기기에서 내 보관함을 이어볼 때 식별 ID와 함께 입력하세요.</span>
                </div>
              </div>
            )}
            <button type="button" className="nl2-btn-secondary" onClick={onSignOut}>
              <LogOut size={16} aria-hidden="true" /> 다른 이름으로 바꾸기 · 로그아웃
            </button>
          </div>
        ) : (
          <>
            <div className="nl2-seg" role="tablist" aria-label="연결 방식 선택">
              <button
                type="button"
                role="tab"
                aria-selected={authTab === 'guest'}
                className={authTab === 'guest' ? 'is-active' : ''}
                onClick={() => {
                  setAuthTab('guest');
                  setError('');
                }}
              >
                <Sparkles size={15} aria-hidden="true" /> 임시 이름 시작
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authTab === 'email'}
                className={authTab === 'email' ? 'is-active' : ''}
                onClick={() => {
                  setAuthTab('email');
                  setError('');
                }}
              >
                <Mail size={15} aria-hidden="true" /> 이메일 로그인
              </button>
            </div>

            {authTab === 'guest' ? (
              <form noValidate className="nl2-guest-form" onSubmit={(e) => void submitGuestName(e)}>
                <label htmlFor="nl2-guest-name-input">별명 또는 캠프 이름 (2~24자)</label>
                <input
                  id="nl2-guest-name-input"
                  ref={inputRef}
                  type="text"
                  maxLength={24}
                  aria-invalid={Boolean(error)}
                  value={nameInput}
                  disabled={busy}
                  placeholder="예: 푸른소나무, 김민수"
                  onChange={(e) => {
                    setNameInput(e.target.value);
                    setError('');
                  }}
                />
                <p className="nl2-form-hint">
                  동명이인과 섞이지 않도록 나만의 고유 ID가 즉시 발급됩니다.
                </p>

                {endpoint && recoverOpen ? (
                  <div className="nl2-recover-box">
                    <label htmlFor="nl2-claim-owner-input">기존 식별 ID</label>
                    <input
                      id="nl2-claim-owner-input"
                      type="text"
                      value={claimOwnerId}
                      placeholder="guest:..."
                      onChange={(e) => setClaimOwnerId(e.target.value)}
                    />
                    <label htmlFor="nl2-claim-code-input">이어가기 코드</label>
                    <input
                      id="nl2-claim-code-input"
                      type="text"
                      maxLength={24}
                      value={claimCode}
                      placeholder="XXXX-XXXX"
                      onChange={(e) => setClaimCode(e.target.value)}
                    />
                  </div>
                ) : null}

                {endpoint ? (
                  <button
                    type="button"
                    className="nl2-link-btn nl2-recover-toggle"
                    onClick={() => setRecoverOpen((v) => !v)}
                  >
                    {recoverOpen ? '새 계정으로 바로 시작하기' : '기존 보관함 이어받기 (코드 입력)'}
                  </button>
                ) : null}

                {error && (
                  <p className="nl2-inline-error" role="alert">
                    {error}
                  </p>
                )}
                <button type="submit" className="nl2-btn-key" disabled={busy || !nameInput.trim()}>
                  {busy ? '아이디 발급 중…' : pendingSavePrompt ? '아이디 만들고 바로 저장하기' : '아이디 발급하고 시작하기'}
                </button>
              </form>
            ) : (
              <div className="nl2-email-wrap">
                {cloudConfig.enabled ? (
                  <EmailSignIn
                    emailLabel="회원 이메일 주소"
                    redirectPath="/lens/"
                    onAuthenticated={() => {
                      onSupabaseAuthenticated();
                      onClose();
                    }}
                  />
                ) : (
                  <p className="nl2-form-hint">
                    현재 이메일 로그인을 사용할 수 없어요. ‘임시 이름 시작’을 이용해 주세요.
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
