'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Clock, Compass, Pause, Play, RotateCcw, Sparkles } from 'lucide-react';
import {
  CAMP_SESSION_MINUTES,
  CAMP_TEMPLATES,
  type CampCard,
  type CampMission,
  type CampTemplateId,
} from '@/lib/lens/camp-contract';
import { computeCampMissionProgress } from '@/lib/lens/camp-progress';

type Props = {
  template: CampTemplateId;
  teams: readonly string[];
  missions: readonly CampMission[];
  cards: readonly CampCard[];
  kidsLargeMode: boolean;
  onQuickCompose: (teamName: string, missionId: string) => void;
  onFilterCell: (teamName: string, missionId: string) => void;
};

const INITIAL_SECONDS = CAMP_SESSION_MINUTES * 60;

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export default function CampMissionDashboard({
  template,
  teams,
  missions,
  cards,
  kidsLargeMode,
  onQuickCompose,
  onFilterCell,
}: Props) {
  const [guideOpen, setGuideOpen] = useState(template === 'children-play');
  const [secondsLeft, setSecondsLeft] = useState(INITIAL_SECONDS);
  const [timerRunning, setTimerRunning] = useState(false);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    if (secondsLeft === 0 && timerRunning) {
      setTimerRunning(false);
    }
  }, [secondsLeft, timerRunning]);

  const templateMeta = CAMP_TEMPLATES[template];
  const progress = useMemo(
    () => computeCampMissionProgress(teams, missions, cards),
    [teams, missions, cards],
  );

  function handleRecommendedCompose() {
    const incompleteRow = progress.rows.find((row) => row.nextMissionId !== null);
    if (incompleteRow && incompleteRow.nextMissionId) {
      onQuickCompose(incompleteRow.teamName, incompleteRow.nextMissionId);
      return;
    }
    const fallbackTeam = teams[0];
    const fallbackMission = progress.recommendedMissionId || missions[0]?.id;
    if (fallbackTeam && fallbackMission) {
      onQuickCompose(fallbackTeam, fallbackMission);
    }
  }

  return (
    <section
      className={`nl2-mission-board ${kidsLargeMode ? 'is-kids-mode' : ''}`}
      aria-labelledby="nl2-mission-board-title"
    >
      <div className="nl2-mission-head">
        <div>
          <span className="nl2-mission-eyebrow">
            <Compass size={13} aria-hidden="true" />
            <span>오늘의 {CAMP_SESSION_MINUTES}분 오감 미션</span>
          </span>
          <h2 id="nl2-mission-board-title">{templateMeta.guideHeadline}</h2>
        </div>
        <button
          type="button"
          className="nl2-mini-btn"
          aria-expanded={guideOpen}
          onClick={() => setGuideOpen((prev) => !prev)}
        >
          {guideOpen ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
          <span>{guideOpen ? '안내 접기' : '활동 안내 보기'}</span>
        </button>
      </div>

      {guideOpen && (
        <ol className="nl2-guide-steps">
          {templateMeta.guideSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      )}

      <div className="nl2-timer-strip">
        <div className="nl2-timer-readout">
          <Clock size={15} aria-hidden="true" />
          <span>{CAMP_SESSION_MINUTES}분 집중 타이머</span>
          <strong aria-label="남은 탐사 시간">{formatTimer(secondsLeft)}</strong>
        </div>
        <div className="nl2-timer-actions">
          <button
            type="button"
            className={`nl2-mini-btn ${timerRunning ? 'is-teacher-on' : ''}`}
            onClick={() => {
              if (secondsLeft === 0) setSecondsLeft(INITIAL_SECONDS);
              setTimerRunning((prev) => !prev);
            }}
          >
            {timerRunning ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
            <span>{timerRunning ? '일시정지' : secondsLeft === INITIAL_SECONDS ? '15분 시작' : '계속'}</span>
          </button>
          <button
            type="button"
            className="nl2-mini-btn"
            onClick={() => {
              setTimerRunning(false);
              setSecondsLeft(INITIAL_SECONDS);
            }}
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>다시 15분</span>
          </button>
        </div>
      </div>

      {secondsLeft === 0 && (
        <p className="nl2-timer-done" role="status">
          15분 집중 탐사 시간이 완료되었어요! 방금 찍은 사진을 친구들과 나누어 보아요.
        </p>
      )}

      <div className="nl2-progress-summary">
        <div className="nl2-progress-top">
          <span>
            모둠 오감 스티커 <strong>{progress.completedSlots}</strong>/{progress.totalSlots} ({progress.completionPercent}%)
          </span>
          <button type="button" className="nl2-mini-btn nl2-quick-mission-btn" onClick={handleRecommendedCompose}>
            <Sparkles size={13} aria-hidden="true" />
            <span>남은 미션 바로 찍기</span>
          </button>
        </div>
        <div
          className="nl2-progress-track"
          role="progressbar"
          aria-label="전체 오감 미션 스티커 달성률"
          aria-valuenow={progress.completionPercent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="nl2-progress-fill" style={{ width: `${progress.completionPercent}%` }} />
        </div>
      </div>

      <div className="nl2-sticker-legend" aria-hidden="true">
        {missions.map((mission) => (
          <span key={mission.id}>
            {mission.emoji} {mission.sense}
          </span>
        ))}
      </div>

      <div className="nl2-sticker-list">
        {progress.rows.map((row) => (
          <div key={row.teamName} className="nl2-sticker-row">
            <div className="nl2-sticker-row-head">
              <strong>{row.teamName}</strong>
              <span className={`nl2-sticker-score ${row.allDone ? 'is-complete' : ''}`}>
                {row.allDone ? `완주! ${row.completedCount}/${row.totalMissions}` : `${row.completedCount}/${row.totalMissions}`}
              </span>
            </div>
            <div className="nl2-sticker-grid">
              {missions.map((mission, idx) => {
                const cell = row.cells[idx];
                const completed = Boolean(cell?.completed);
                const count = cell?.count ?? 0;
                return completed ? (
                  <button
                    key={mission.id}
                    type="button"
                    className={`nl2-sticker-cell is-done is-tone-${idx % 5}`}
                    aria-label={`${row.teamName} ${mission.title} 완료 ${count}건 — 카드 보기`}
                    onClick={() => onFilterCell(row.teamName, mission.id)}
                  >
                    <span className="nl2-sticker-emoji" aria-hidden="true">
                      {mission.emoji}
                    </span>
                    <span className="nl2-sticker-count">{count}</span>
                  </button>
                ) : (
                  <button
                    key={mission.id}
                    type="button"
                    className="nl2-sticker-cell is-todo"
                    aria-label={`${row.teamName} ${mission.title} 미션 바로 올리기`}
                    onClick={() => onQuickCompose(row.teamName, mission.id)}
                  >
                    <span className="nl2-sticker-emoji" aria-hidden="true">
                      {mission.emoji}
                    </span>
                    <span className="nl2-sticker-count">+</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
