'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Compass, QrCode, Sparkles, Trees, Users, Wand2, X } from 'lucide-react';
import {
  CAMP_CODE_RE,
  CAMP_TEMPLATES,
  buildCampTeamNames,
  containsPersonalContact,
  generateSuggestedCampCode,
  normalizeCampCode,
  type CampBoardResponse,
  type CampTemplateId,
} from '@/lib/lens/camp-contract';
import { containsForbiddenClaim } from '@/lib/lens/contract';
import { createCampBoard } from '@/lib/lens/camp-client';
import type { ActiveLensSession } from '@/lib/lens/session';
import { useModalAccessibility } from './useModalAccessibility';

type Props = {
  open: boolean;
  endpoint: string | null;
  session: ActiveLensSession | null;
  onClose: () => void;
  onRequireAccount: () => void;
  onCreated: (created: CampBoardResponse, teacherPin: string) => void;
};

const TEAM_COUNT_OPTIONS = [2, 3, 4, 5, 6] as const;

export default function CampCreateRoomModal({
  open,
  endpoint,
  session,
  onClose,
  onRequireAccount,
  onCreated,
}: Props) {
  const [step, setStep] = useState<1 | 2>(1);
  const [template, setTemplate] = useState<CampTemplateId>('children-play');
  // Start with a random, hard-to-guess code so the person does not have to invent one.
  const [classCode, setClassCode] = useState(() => generateSuggestedCampCode('children-play'));
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState<string>(CAMP_TEMPLATES['children-play'].defaultLocation);
  const [locationEdited, setLocationEdited] = useState(false);

  const [teamCount, setTeamCount] = useState<number>(CAMP_TEMPLATES['children-play'].recommendedTeamCount);
  const [customTeamsInput, setCustomTeamsInput] = useState('');
  const [teacherPin, setTeacherPin] = useState('');
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);

  const modalRef = useRef<HTMLElement>(null);
  useModalAccessibility(open, modalRef, () => !creating && onClose());

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setError('');
  }, [open]);

  const previewTeams = useMemo(
    () => buildCampTeamNames(teamCount, customTeamsInput),
    [teamCount, customTeamsInput],
  );

  function handleSelectTemplate(nextTemplate: CampTemplateId) {
    setTemplate(nextTemplate);
    const meta = CAMP_TEMPLATES[nextTemplate];
    setTeamCount(meta.recommendedTeamCount);
    if (!locationEdited) {
      setLocation(meta.defaultLocation);
    }
  }

  function handleNextStep() {
    const cleanCode = normalizeCampCode(classCode);
    if (!CAMP_CODE_RE.test(cleanCode)) {
      setError('반 코드는 영문·숫자·하이픈 4~16자로 입력해 주세요.');
      return;
    }
    if (!title.trim()) {
      setError('캠프 방 이름을 입력해 주세요.');
      return;
    }
    if (containsForbiddenClaim(title) || containsForbiddenClaim(location)) {
      setError('방 이름이나 장소에 식용·약용·독성 표현은 쓸 수 없어요.');
      return;
    }
    if (containsPersonalContact(title) || containsPersonalContact(location)) {
      setError('방 이름이나 장소에 전화번호·이메일 등 개인정보를 적을 수 없어요.');
      return;
    }
    setClassCode(cleanCode);
    setError('');
    setStep(2);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (creating) return;
    if (!session) {
      onClose();
      onRequireAccount();
      return;
    }
    const cleanCode = normalizeCampCode(classCode);
    if (!CAMP_CODE_RE.test(cleanCode)) {
      setStep(1);
      setError('반 코드는 영문·숫자·하이픈 4~16자로 입력해 주세요.');
      return;
    }
    if (!title.trim()) {
      setStep(1);
      setError('캠프 방 이름을 입력해 주세요.');
      return;
    }
    for (const team of previewTeams) {
      if (containsForbiddenClaim(team)) {
        setError('모둠 이름에 식용·약용·독성 표현은 쓸 수 없어요.');
        return;
      }
      if (containsPersonalContact(team)) {
        setError('모둠 이름에 전화번호·이메일 등 개인정보를 적을 수 없어요.');
        return;
      }
    }
    const cleanPin = teacherPin.trim();
    if (!/^\d{4,8}$/.test(cleanPin)) {
      setError('선생님 PIN은 숫자 4~8자리로 입력해 주세요.');
      return;
    }

    setCreating(true);
    setError('');
    try {
      const created = await createCampBoard(
        endpoint,
        {
          classCode: cleanCode,
          title: title.trim(),
          location: location.trim() || CAMP_TEMPLATES[template].defaultLocation,
          template,
          teams: previewTeams,
          teacherPin: cleanPin,
        },
        session,
      );
      setClassCode('');
      setTitle('');
      setLocation(CAMP_TEMPLATES['children-play'].defaultLocation);
      setLocationEdited(false);
      setCustomTeamsInput('');
      setTeacherPin('');
      setTemplate('children-play');
      setTeamCount(CAMP_TEMPLATES['children-play'].recommendedTeamCount);
      setStep(1);
      onCreated(created, cleanPin);
    } catch (e) {
      setError(e instanceof Error ? e.message : '새 캠프 방을 만들지 못했어요.');
    } finally {
      setCreating(false);
    }
  }

  if (!open) return null;

  return (
    <div className="nl2-sheet-backdrop" onClick={() => !creating && onClose()}>
      <section
        ref={modalRef}
        className="nl2-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nl2-create-room-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="nl2-sheet-head">
          <div>
            <h2 id="nl2-create-room-title">새 캠프 보드 만들기</h2>
            <p>{step === 1 ? '1 / 2 · 캠프 유형과 방 이름 정하기' : '2 / 2 · 모둠 편성과 선생님 PIN 설정'}</p>
          </div>
          <button
            type="button"
            className="nl2-icon-btn"
            aria-label="닫기"
            disabled={creating}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="nl2-wizard-steps" aria-hidden="true">
          <span className={step === 1 ? 'is-active' : 'is-done'}>1. 방 기본 정보</span>
          <span className={step === 2 ? 'is-active' : ''}>2. 모둠 · PIN</span>
        </div>

        <form className="nl2-guest-form" onSubmit={(e) => void handleSubmit(e)}>
          {step === 1 ? (
            <>
              <span className="nl2-wizard-label">캠프 유형 고르기</span>
              <div className="nl2-template-cards" role="group" aria-label="캠프 유형 선택">
                <button
                  type="button"
                  className={`nl2-template-choice ${template === 'children-play' ? 'is-selected' : ''}`}
                  aria-pressed={template === 'children-play'}
                  onClick={() => handleSelectTemplate('children-play')}
                >
                  <div className="nl2-template-choice-head">
                    <Sparkles size={15} aria-hidden="true" />
                    <strong>어린이 캠프 · 초등 놀이형</strong>
                  </div>
                  <p>{CAMP_TEMPLATES['children-play'].description}</p>
                </button>
                <button
                  type="button"
                  className={`nl2-template-choice ${template === 'field-expedition' ? 'is-selected' : ''}`}
                  aria-pressed={template === 'field-expedition'}
                  onClick={() => handleSelectTemplate('field-expedition')}
                >
                  <div className="nl2-template-choice-head">
                    <Trees size={15} aria-hidden="true" />
                    <strong>현장형 탐사 캠프 · 오감 보드</strong>
                  </div>
                  <p>{CAMP_TEMPLATES['field-expedition'].description}</p>
                </button>
              </div>

              <label htmlFor="nl2-new-room-code">반 코드 (영문·숫자·하이픈 4~16자)</label>
              <div className="nl2-code-input-row">
                <input
                  id="nl2-new-room-code"
                  type="text"
                  maxLength={16}
                  value={classCode}
                  onChange={(e) => setClassCode(e.target.value)}
                  placeholder="예: KIDS-SUM-02"
                />
                <button
                  type="button"
                  className="nl2-mini-btn"
                  onClick={() => setClassCode(generateSuggestedCampCode(template))}
                >
                  <Wand2 size={13} aria-hidden="true" />
                  <span>코드 자동 추천</span>
                </button>
              </div>

              <label htmlFor="nl2-new-room-title">캠프 방 이름</label>
              <input
                id="nl2-new-room-title"
                type="text"
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="예: 오흥리 숲속 어린이 2반"
              />

              <label htmlFor="nl2-new-room-location">활동 현장</label>
              <input
                id="nl2-new-room-location"
                type="text"
                maxLength={80}
                value={location}
                onChange={(e) => {
                  setLocationEdited(true);
                  setLocation(e.target.value);
                }}
              />

              {error && (
                <p className="nl2-inline-error" role="alert">
                  {error}
                </p>
              )}

              <button type="button" className="nl2-btn-key" onClick={handleNextStep}>
                <span>다음: 모둠·PIN 설정</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </>
          ) : (
            <>
              <span className="nl2-wizard-label">
                <Users size={14} aria-hidden="true" /> 모둠 수 고르기
              </span>
              <div className="nl2-team-count-row" role="group" aria-label="모둠 수 선택">
                {TEAM_COUNT_OPTIONS.map((count) => (
                  <button
                    key={count}
                    type="button"
                    className={`nl2-filter-chip ${teamCount === count ? 'is-selected' : ''}`}
                    aria-pressed={teamCount === count}
                    onClick={() => setTeamCount(count)}
                  >
                    {count}개 모둠
                  </button>
                ))}
              </div>

              <label htmlFor="nl2-new-room-teams">모둠 이름 직접 정하기 (쉼표로 구분, 비우면 자동 완성)</label>
              <input
                id="nl2-new-room-teams"
                type="text"
                maxLength={220}
                value={customTeamsInput}
                onChange={(e) => setCustomTeamsInput(e.target.value)}
                placeholder="예: 숲길조, 계곡조, 들풀조"
              />

              <div className="nl2-team-preview-box">
                <small>참여할 모둠 미리보기 ({previewTeams.length}조)</small>
                <div className="nl2-team-preview-chips">
                  {previewTeams.map((team) => (
                    <span key={team} className="nl2-team-pill">
                      {team}
                    </span>
                  ))}
                </div>
              </div>

              <label htmlFor="nl2-new-room-pin">선생님 관리 PIN (숫자 4~8자리)</label>
              <input
                id="nl2-new-room-pin"
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={teacherPin}
                onChange={(e) => setTeacherPin(e.target.value)}
                placeholder="예: 5678"
              />

              <p className="nl2-form-hint">
                <Compass size={13} aria-hidden="true" /> 방을 열면 바로 친구들에게 보여줄 QR 초대장이 열려요.
              </p>

              {error && (
                <p className="nl2-inline-error" role="alert">
                  {error}
                </p>
              )}

              <div className="nl2-confirm-actions">
                <button
                  type="button"
                  className="nl2-btn-secondary"
                  disabled={creating}
                  onClick={() => {
                    setError('');
                    setStep(1);
                  }}
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>이전</span>
                </button>
                <button type="submit" className="nl2-btn-key" disabled={creating}>
                  <QrCode size={15} aria-hidden="true" />
                  <span>{creating ? '방 여는 중…' : '방 만들고 QR 열기'}</span>
                </button>
              </div>
            </>
          )}
        </form>
      </section>
    </div>
  );
}
