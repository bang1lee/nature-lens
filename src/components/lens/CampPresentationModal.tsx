'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Pause,
  Pin,
  Play,
  Presentation,
  RotateCcw,
  X,
} from 'lucide-react';
import type { CampBoardSummary, CampCard, CampMission } from '@/lib/lens/camp-contract';
import { CAMP_REACTION_KEYS, CAMP_REACTION_LABELS } from '@/lib/lens/camp-contract';
import { resolveCampPhotoUrl } from '@/lib/lens/camp-client';
import { PRESENTATION_SECONDS } from '@/lib/lens/camp-export';
import { useModalAccessibility } from './useModalAccessibility';

type Props = {
  open: boolean;
  board: CampBoardSummary;
  cards: readonly CampCard[];
  missions: readonly CampMission[];
  endpoint: string | null;
  initialCardId?: string | null;
  onClose: () => void;
};

function formatMinuteSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export default function CampPresentationModal({
  open,
  board,
  cards,
  missions,
  endpoint,
  initialCardId = null,
  onClose,
}: Props) {
  const safeCards = useMemo(() => cards.filter((c) => !c.hidden), [cards]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(PRESENTATION_SECONDS);
  const [running, setRunning] = useState(false);

  const modalRef = useRef<HTMLElement>(null);
  useModalAccessibility(open, modalRef, onClose);

  useEffect(() => {
    if (!open) {
      setRunning(false);
      return;
    }
    const idx = initialCardId ? safeCards.findIndex((c) => c.id === initialCardId) : 0;
    setCurrentIndex(idx >= 0 ? idx : 0);
    setSecondsLeft(PRESENTATION_SECONDS);
    setRunning(false);
    // Only reset starting slide and timer when opening or changing initialCardId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCardId]);

  useEffect(() => {
    if (safeCards.length === 0) {
      setCurrentIndex(0);
    } else if (currentIndex >= safeCards.length) {
      setCurrentIndex(safeCards.length - 1);
    }
  }, [safeCards.length, currentIndex]);

  useEffect(() => {
    if (!open || !running) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [open, running]);

  useEffect(() => {
    if (secondsLeft === 0 && running) {
      setRunning(false);
    }
  }, [secondsLeft, running]);

  const secondsLeftRef = useRef(secondsLeft);
  secondsLeftRef.current = secondsLeft;

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'ArrowRight') {
        if (safeCards.length > 0 && currentIndex < safeCards.length - 1) {
          event.preventDefault();
          setCurrentIndex((prev) => Math.min(safeCards.length - 1, prev + 1));
          setSecondsLeft(PRESENTATION_SECONDS);
          setRunning(false);
        }
        return;
      }
      if (event.key === 'ArrowLeft') {
        if (currentIndex > 0) {
          event.preventDefault();
          setCurrentIndex((prev) => Math.max(0, prev - 1));
          setSecondsLeft(PRESENTATION_SECONDS);
          setRunning(false);
        }
        return;
      }
      if (event.key === ' ') {
        const targetTag = (event.target as HTMLElement | null)?.tagName;
        if (targetTag && ['BUTTON', 'INPUT', 'TEXTAREA', 'SELECT', 'A'].includes(targetTag)) {
          return;
        }
        event.preventDefault();
        if (secondsLeftRef.current === 0) setSecondsLeft(PRESENTATION_SECONDS);
        setRunning((prev) => !prev);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, safeCards.length, currentIndex]);

  if (!open) return null;

  const activeCard = safeCards[currentIndex] || null;
  const missionInfo = activeCard ? missions.find((m) => m.id === activeCard.missionId) : null;
  const totalReactions = activeCard
    ? CAMP_REACTION_KEYS.reduce((sum, key) => sum + (activeCard.reactions[key] || 0), 0)
    : 0;
  const timerPercent = Math.round((secondsLeft / PRESENTATION_SECONDS) * 100);

  return (
    <div className="nl2-sheet-backdrop nl2-present-backdrop" onClick={onClose}>
      <section
        ref={modalRef}
        className="nl2-present-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nl2-present-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="nl2-present-header">
          <div className="nl2-present-title-wrap">
            <span className="nl2-present-eyebrow">
              <Presentation size={14} aria-hidden="true" />
              <span>사진 한 장 · 1분 이야기 나눔</span>
            </span>
            <h2 id="nl2-present-title">1분 발표 모드</h2>
            <p>
              {board.classCode} ·{' '}
              {safeCards.length > 0 ? `${currentIndex + 1} / ${safeCards.length}번째 이야기` : '발표할 카드가 없어요'}
            </p>
          </div>
          <button type="button" className="nl2-mini-btn" aria-label="발표 닫기" onClick={onClose}>
            <X size={15} aria-hidden="true" />
            <span>발표 닫기</span>
          </button>
        </header>

        <div className="nl2-present-timer-card">
          <div className="nl2-present-timer-top">
            <div className="nl2-timer-readout">
              <Clock size={16} aria-hidden="true" />
              <span>발표 타이머</span>
              <strong aria-label="발표 남은 시간">{formatMinuteSeconds(secondsLeft)}</strong>
            </div>
            <div className="nl2-timer-actions">
              <button
                type="button"
                className={`nl2-mini-btn ${running ? 'is-teacher-on' : 'nl2-quick-mission-btn'}`}
                onClick={() => {
                  if (secondsLeft === 0) setSecondsLeft(PRESENTATION_SECONDS);
                  setRunning((prev) => !prev);
                }}
              >
                {running ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
                <span>{running ? '일시정지' : secondsLeft === PRESENTATION_SECONDS ? '1분 시작' : '계속'}</span>
              </button>
              <button
                type="button"
                className="nl2-mini-btn"
                onClick={() => {
                  setRunning(false);
                  setSecondsLeft(PRESENTATION_SECONDS);
                }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>다시 1분</span>
              </button>
            </div>
          </div>

          <div
            className="nl2-progress-track"
            role="progressbar"
            aria-label="1분 발표 남은 시간"
            aria-valuenow={timerPercent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="nl2-progress-fill" style={{ width: `${timerPercent}%` }} />
          </div>

          {secondsLeft === 0 && (
            <p className="nl2-timer-done" role="status">
              1분 발표 시간이 끝났어요! 박수로 응원해 주세요!
            </p>
          )}
        </div>

        {!activeCard ? (
          <div className="nl2-vault-empty">
            <Presentation size={32} aria-hidden="true" />
            <h3>발표할 공개 카드가 아직 없어요</h3>
            <p>카드를 올리거나 필터를 전체로 바꾸면 친구들과 사진 1장 발표를 시작할 수 있어요.</p>
          </div>
        ) : (
          <article className="nl2-present-stage">
            <div className="nl2-present-media">
              <img
                src={resolveCampPhotoUrl(activeCard.photoUrl, endpoint)}
                alt={`${activeCard.speciesKorean} (${activeCard.teamName})`}
                crossOrigin={
                  activeCard.photoUrl.startsWith('/lens/camp/photo/') && Boolean(endpoint) ? 'anonymous' : undefined
                }
              />
              {activeCard.pinned && (
                <span className="nl2-padlet-pin-badge">
                  <Pin size={12} aria-hidden="true" /> 선생님 추천
                </span>
              )}
            </div>

            <div className="nl2-present-story">
              <div className="nl2-padlet-badges">
                <span className="nl2-team-pill">{activeCard.teamName}</span>
                {missionInfo && (
                  <span className="nl2-mission-pill">
                    {missionInfo.emoji} {missionInfo.title}
                  </span>
                )}
              </div>

              <div className="nl2-present-species">
                <h3>{activeCard.speciesKorean}</h3>
                {activeCard.scientificName && activeCard.scientificName !== 'Plantae' && (
                  <em>{activeCard.scientificName}</em>
                )}
              </div>

              <p className="nl2-present-note">{activeCard.note}</p>

              <div className="nl2-present-meta">
                <span className="nl2-present-speaker">발표자: {activeCard.authorName}</span>
                {activeCard.oneWord && <span className="nl2-present-oneword">{activeCard.oneWord}</span>}
              </div>

              <div className="nl2-present-reactions">
                <span>받은 공감 {totalReactions}개</span>
                <div className="nl2-present-reaction-chips">
                  {CAMP_REACTION_KEYS.map((key) => {
                    const count = activeCard.reactions[key] || 0;
                    if (count === 0) return null;
                    return (
                      <span key={key}>
                        {CAMP_REACTION_LABELS[key].emoji} {count}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          </article>
        )}

        <footer className="nl2-present-nav">
          <button
            type="button"
            className="nl2-btn-secondary nl2-btn-compact"
            disabled={currentIndex <= 0}
            onClick={() => {
              setCurrentIndex((prev) => Math.max(0, prev - 1));
              setSecondsLeft(PRESENTATION_SECONDS);
              setRunning(false);
            }}
          >
            <ChevronLeft size={16} aria-hidden="true" />
            <span>이전 발표</span>
          </button>

          <span className="nl2-present-counter" aria-live="polite">
            {safeCards.length > 0 ? `${currentIndex + 1} / ${safeCards.length}` : '0 / 0'}
          </span>

          <button
            type="button"
            className="nl2-btn-key nl2-btn-compact"
            disabled={safeCards.length === 0 || currentIndex >= safeCards.length - 1}
            onClick={() => {
              setCurrentIndex((prev) => Math.min(safeCards.length - 1, prev + 1));
              setSecondsLeft(PRESENTATION_SECONDS);
              setRunning(false);
            }}
          >
            <span>다음 발표</span>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </footer>
      </section>
    </div>
  );
}
