'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookmarkCheck, Camera, CloudUpload, Edit3, LoaderCircle, ShieldAlert, Trash2 } from 'lucide-react';
import { fetchSpeciesGuide } from '@/lib/lens/client';
import { matchExactGuide } from '@/lib/lens/species-catalog';
import { closestCandidateLine, shouldHoldSpeciesName, UNCERTAIN_TITLE } from '@/lib/lens/candidate-strength';
import type { LensCandidate, SpeciesGuide, VaultRecord } from '@/lib/lens/contract';
import type { ActiveLensSession } from '@/lib/lens/session';
import SpeciesDeepDive, { isToxicSpecies } from './SpeciesDeepDive';
import { TaxonDetails, useTaxonInfo } from '../mobile/TaxonCard';
import SpeciesProfile from '../mobile/SpeciesProfile';
import { getSpeciesProfile } from '@/lib/species-profiles';
import { containsForbiddenClaim } from '@/lib/lens/contract';
import VaultImage from './VaultImage';

export type DraftResult = {
  draftId: string;
  photoDataUrl: string;
  candidates: LensCandidate[];
  selectedIndex: number;
  guide: SpeciesGuide | null;
  readOnlyGuide?: boolean;
  identificationReview?: 'candidate' | 'sample';
};

type Props = {
  endpoint: string | null;
  session: ActiveLensSession | null;
  record: VaultRecord | null;
  draft: DraftResult | null;
  saving: boolean;
  onBack: () => void;
  onStartCapture: () => void;
  onDraftChange: (next: { selectedIndex: number; guide: SpeciesGuide | null }) => void;
  onRequestSaveDraft: () => void;
  onUpdateNotes: (
    id: string,
    notes: string,
    selectedCandidate?: LensCandidate,
    guide?: SpeciesGuide | null,
  ) => Promise<void>;
  onRequestDelete: (id: string, label: string) => void;
};

export default function PlantResultView({
  endpoint,
  session,
  record,
  draft,
  saving,
  onBack,
  onStartCapture,
  onDraftChange,
  onRequestSaveDraft,
  onUpdateNotes,
  onRequestDelete,
}: Props) {
  const candidates = record?.candidates ?? draft?.candidates ?? [];

  function resolveInitialIndex() {
    if (record && candidates.length > 0) {
      const idx = candidates.findIndex(
        (c) => c.scientificName.trim().toLowerCase() === record.scientificName.trim().toLowerCase(),
      );
      return idx >= 0 ? idx : 0;
    }
    return draft?.selectedIndex ?? 0;
  }

  const [selectedIdx, setSelectedIdx] = useState(resolveInitialIndex);
  // True once the person taps a candidate: their choice is shown as-is.
  const [pickedByPerson, setPickedByPerson] = useState(Boolean(draft && draft.selectedIndex !== 0));
  const [storedGuide, setActiveGuide] = useState<SpeciesGuide | null>(record?.guide ?? draft?.guide ?? null);
  const [loadingGuide, setLoadingGuide] = useState(false);
  const [candError, setCandError] = useState('');
  const candGenRef = useRef(0);

  const [editingNote, setEditingNote] = useState(false);
  const [noteText, setNoteText] = useState(record?.notes ?? '');
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteError, setNoteError] = useState('');

  useEffect(() => {
    setSelectedIdx(resolveInitialIndex());
    setPickedByPerson(Boolean(draft && draft.selectedIndex !== 0));
    setActiveGuide(record?.guide ?? draft?.guide ?? null);
    setNoteText(record?.notes ?? '');
    setEditingNote(false);
    setNoteError('');
    setCandError('');
  }, [record?.id, record?.updatedAt, draft?.draftId]);

  const currentCandidate = candidates[selectedIdx] ?? {
    scientificName: record?.scientificName ?? 'Plantae',
    commonName: record?.speciesKorean ?? '관찰 식물',
    score: record?.confidence ?? 0,
  };

  const holdName = shouldHoldSpeciesName({
    score: currentCandidate.score,
    isAiDraft: !record && draft?.identificationReview === 'candidate',
    pickedByPerson,
  });
  // A weak AI result gets no species guide, story or reference card.
  const activeGuide = holdName ? null : matchExactGuide(currentCandidate.scientificName, storedGuide);
  const candidateName = currentCandidate.scientificName.trim().replace(/\s+/g, ' ');
  // Ask only for an exact binomial; never show a genus/related-species card as the result.
  const exactName = !holdName && draft?.identificationReview === 'candidate' && /^[A-Z][a-z-]+ [a-z][a-z-]+$/.test(candidateName) ? candidateName : null;
  const lookup = useTaxonInfo(exactName);
  const info = lookup.info?.level === 'species' && lookup.info.matchedName.toLowerCase() === exactName?.toLowerCase()
    ? lookup.info : null;
  const safeInfo = info ? { ...info, description: info.description && !containsForbiddenClaim(info.description) ? info.description : null } : null;
  const profile = exactName ? getSpeciesProfile(exactName, 'species') : undefined;
  const candidateLabel = currentCandidate.commonName || currentCandidate.scientificName;
  const titleName = holdName ? UNCERTAIN_TITLE :
    activeGuide?.koreanName ||
    safeInfo?.koreanName ||
    currentCandidate.commonName ||
    record?.speciesKorean ||
    currentCandidate.scientificName;
  const sciName = holdName ? closestCandidateLine(candidateLabel, currentCandidate.score) : activeGuide?.scientificName || currentCandidate.scientificName;
  const familyName = holdName ? '이름 후보' : activeGuide?.familyKorean || '야외 식물';
  const photoSrc = record ? record.photoUrl : draft?.photoDataUrl || '';
  const isReadOnlyGuide = Boolean(!record && draft?.readOnlyGuide);
  const isToxic = !holdName && isToxicSpecies(activeGuide?.scientificName || currentCandidate.scientificName);

  async function selectCandidate(index: number) {
    const chosen = candidates[index];
    if (!chosen || index === selectedIdx) return;
    const prevIdx = selectedIdx;
    const prevGuide = activeGuide;
    const myGen = ++candGenRef.current;

    setSelectedIdx(index);
    setPickedByPerson(true);
    setActiveGuide(null);
    setCandError('');
    setLoadingGuide(true);
    try {
      const nextGuide = matchExactGuide(chosen.scientificName,
        await fetchSpeciesGuide(draft?.identificationReview ? null : endpoint, chosen.scientificName));
      if (candGenRef.current !== myGen) return;
      const updatedGuide =
        nextGuide ??
        (prevGuide && prevGuide.scientificName.toLowerCase() === chosen.scientificName.toLowerCase()
          ? prevGuide
          : null);
      setActiveGuide(updatedGuide);

      if (record) {
        await onUpdateNotes(record.id, record.notes, chosen, nextGuide);
      } else if (draft) {
        onDraftChange({ selectedIndex: index, guide: nextGuide });
      }
    } catch (err) {
      if (candGenRef.current !== myGen) return;
      setSelectedIdx(prevIdx);
      setActiveGuide(prevGuide);
      setCandError(err instanceof Error ? err.message : '후보 식물을 변경하지 못했어요.');
    } finally {
      if (candGenRef.current === myGen) setLoadingGuide(false);
    }
  }

  async function saveNotes(e: React.FormEvent) {
    e.preventDefault();
    if (!record || noteSaving) return;
    setNoteSaving(true);
    setNoteError('');
    try {
      await onUpdateNotes(record.id, noteText.trim(), currentCandidate, activeGuide);
      setEditingNote(false);
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : '메모를 저장하지 못했어요.');
    } finally {
      setNoteSaving(false);
    }
  }

  return (
    <section className="nl2-result" aria-label="식물 식별 및 심층 도감">
      {isToxic && (
        <div
          className="nl2-toxic-banner"
          role="note"
          data-testid="toxic-plant-warning"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 16px',
            background: '#8f1d14',
            color: '#ffffff',
            fontSize: 13,
            fontWeight: 700,
            borderBottom: '1px solid rgba(255, 180, 172, 0.4)',
          }}
        >
          <ShieldAlert size={16} aria-hidden="true" />
          <span>만지거나 먹으면 위험</span>
        </div>
      )}
      <div className="nl2-hero-card">
        <VaultImage
          className="nl2-hero-photo"
          src={photoSrc}
          alt={titleName}
          endpoint={endpoint}
          token={session?.token}
        />
        <div className="nl2-hero-scrim" aria-hidden="true" />
        <div className="nl2-hero-top">
          <button type="button" className="nl2-float-btn" aria-label="돌아가기" onClick={onBack}>
            <ArrowLeft size={20} />
          </button>
          {record ? (
            <span className="nl2-saved-badge">
              <BookmarkCheck size={14} aria-hidden="true" />
              {endpoint ? '서버 보관 중' : '이 브라우저에 보관 중'}
            </span>
          ) : isReadOnlyGuide ? (
            <span className="nl2-saved-badge is-preview">도감 안내</span>
          ) : (
            <button
              type="button"
              className="nl2-saved-badge is-preview is-clickable"
              disabled={saving}
              onClick={onRequestSaveDraft}
            >
              {saving ? '저장 중…' : '미보관 · 저장하기'}
            </button>
          )}
        </div>

        <div className="nl2-hero-copy">
          <span className="nl2-family-chip">{familyName}</span>
          <h1>{titleName}</h1>
          <em className="nl2-sci">{sciName}</em>
        </div>
      </div>

      {holdName && <p className="nl2-identification-warning" role="note">점수가 낮아 종 이름을 정하지 않았어요. 아래 후보를 사진과 비교해 직접 골라 주세요.</p>}
      {draft?.identificationReview === 'candidate' && <p className="nl2-identification-warning">AI가 사진에서 찾은 후보예요. 잎과 꽃을 비교하고 저장할 이름을 골라 주세요.</p>}
      {draft?.identificationReview === 'sample' && <p className="nl2-identification-warning">샘플 결과예요. 실제 사진을 분석한 결과는 아니에요.</p>}

      {candidates.length > 1 && draft?.identificationReview !== 'sample' && (
        <div className="nl2-candidates-bar" role="group" aria-label="다른 후보 보기">
          {candidates.map((cand, idx) => {
            const label = cand.commonName || cand.scientificName;
            const pct = Math.round(cand.score * 100);
            return (
              <button
                key={`${cand.scientificName}-${idx}`}
                type="button"
                className={`nl2-cand-chip ${selectedIdx === idx ? 'is-selected' : ''}`}
                aria-pressed={selectedIdx === idx}
                disabled={loadingGuide || saving}
                onClick={() => void selectCandidate(idx)}
              >
                <span>{label}</span>
                {pct > 0 && <small>{pct}%</small>}
              </button>
            );
          })}
        </div>
      )}

      {candError && (
        <p className="nl2-inline-error nl2-result-err" role="alert">
          {candError}
        </p>
      )}

      <div className="nl2-vault-bar">
        {record ? (
          <>
            <div className="nl2-vault-status">
              <strong>
                {endpoint
                  ? `${session?.displayName || '내'} 서버 기록함에 보관되었어요`
                  : '이 브라우저의 기록함에 보관되었어요'}
              </strong>
              <span>{record.observedOn}</span>
            </div>
            <div className="nl2-vault-actions">
              <button
                type="button"
                className="nl2-btn-secondary"
                onClick={() => {
                  setNoteText(record.notes);
                  setEditingNote((v) => !v);
                }}
              >
                <Edit3 size={15} aria-hidden="true" />
                {record.notes ? '메모 수정' : '메모 남기기'}
              </button>
              <button
                type="button"
                className="nl2-btn-danger-ghost"
                aria-label={`${titleName} 기록 삭제`}
                onClick={() => onRequestDelete(record.id, titleName)}
              >
                <Trash2 size={16} aria-hidden="true" /> 삭제
              </button>
            </div>
          </>
        ) : isReadOnlyGuide ? (
          <div className="nl2-save-inline">
            <div>
              <strong>산책 중 이 식물을 만나셨나요?</strong>
              <span>직접 찍은 사진은 {endpoint ? '서버' : '이 브라우저'}에 저장할 수 있어요.</span>
            </div>
            <button type="button" className="nl2-btn-key nl2-btn-compact" onClick={onStartCapture}>
              <Camera size={16} aria-hidden="true" /> 사진 찍기
            </button>
          </div>
        ) : (
          <div className="nl2-save-inline">
            <div>
              <strong>{endpoint ? '서버에 비공개 보관' : '이 브라우저에 보관'}</strong>
              <span>{saving ? '보관함에 저장 중…' : '이름 1개면 바로 보관돼요.'}</span>
            </div>
            <button
              type="button"
              className="nl2-btn-key nl2-btn-compact"
              disabled={saving}
              onClick={onRequestSaveDraft}
            >
              {saving ? (
                <>
                  <LoaderCircle size={16} className="nl2-spin" /> 저장 중
                </>
              ) : (
                <>
                  <CloudUpload size={16} aria-hidden="true" /> 내 기록에 저장
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {record && editingNote && (
        <form className="nl2-note-editor" onSubmit={(e) => void saveNotes(e)}>
          <label htmlFor="nl2-record-note">관찰 메모</label>
          <textarea
            id="nl2-record-note"
            rows={3}
            maxLength={2000}
            value={noteText}
            placeholder="오늘 만난 이 식물의 색, 향기, 주변 풍경을 한 줄로 남겨 보세요."
            onChange={(e) => setNoteText(e.target.value)}
          />
          {noteError && (
            <p className="nl2-inline-error" role="alert">
              {noteError}
            </p>
          )}
          <div className="nl2-note-actions">
            <button
              type="button"
              className="nl2-btn-secondary"
              onClick={() => {
                setNoteText(record.notes);
                setEditingNote(false);
              }}
            >
              취소
            </button>
            <button type="submit" className="nl2-btn-key" disabled={noteSaving}>
              {noteSaving ? '저장 중…' : '메모 저장'}
            </button>
          </div>
        </form>
      )}

      {record && !editingNote && record.notes && (
        <div className="nl2-note-display">
          <span>내 관찰 메모</span>
          <p>{record.notes}</p>
        </div>
      )}

      {exactName && (profile || safeInfo || !activeGuide) && (
        <section className="nl2-result-reference" aria-label="출처가 있는 식물 도감">
          <h2>출처가 있는 식물 정보</h2>
          {profile && <SpeciesProfile profile={profile} />}
          {safeInfo && <TaxonDetails lookup={{ state: 'done', info: safeInfo }} />}
          {!profile && !safeInfo && (lookup.state === 'loading'
            ? <p role="status">학명으로 도감 자료를 찾고 있어요…</p>
            : <p>이 종과 정확히 일치하는 도감 자료를 찾지 못했어요.</p>)}
        </section>
      )}

      {loadingGuide ? (
        <div className="nl2-guide-loading" role="status">
          <LoaderCircle size={20} className="nl2-spin" />
          <span>도감 정보를 불러오고 있어요…</span>
        </div>
      ) : activeGuide ? (
        <SpeciesDeepDive key={activeGuide.scientificName} guide={activeGuide} endpoint={endpoint} />
      ) : null}
    </section>
  );
}
