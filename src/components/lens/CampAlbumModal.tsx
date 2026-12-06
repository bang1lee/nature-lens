'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Download,
  FolderOutput,
  LoaderCircle,
  Pin,
  Printer,
  Upload,
  X,
} from 'lucide-react';
import { preparePhoto } from '@/lib/image';
import { restoreLibrary } from '@/lib/storage';
import type { CampBoardSummary, CampCard, CampMission } from '@/lib/lens/camp-contract';
import { CAMP_REACTION_KEYS } from '@/lib/lens/camp-contract';
import { resolveCampPhotoUrl } from '@/lib/lens/camp-client';
import {
  downloadCampBackupFile,
  importCampBackupCards,
  parseCampBackupJson,
  prepareCampBackupPayloadWithPhotos,
  prepareStudioBackupFromCamp,
  serializeCampBackup,
  serializeStudioBackup,
} from '@/lib/lens/camp-export';
import type { ActiveLensSession } from '@/lib/lens/session';
import { useModalAccessibility } from './useModalAccessibility';

type Props = {
  open: boolean;
  board: CampBoardSummary;
  cards: readonly CampCard[];
  missions: readonly CampMission[];
  endpoint: string | null;
  session: ActiveLensSession | null;
  onClose: () => void;
  onRequireAccount: () => void;
  onImported: () => Promise<void> | void;
  onToast: (message: string) => void;
};

const base = process.env.NEXT_PUBLIC_BASE_PATH || '';

export default function CampAlbumModal({
  open,
  board,
  cards,
  missions,
  endpoint,
  session,
  onClose,
  onRequireAccount,
  onImported,
  onToast,
}: Props) {
  const safeCards = useMemo(() => cards.filter((c) => !c.hidden), [cards]);
  const [busy, setBusy] = useState<'export' | 'import' | 'studio-sync' | 'studio-json' | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [studioSyncedNote, setStudioSyncedNote] = useState('');

  const modalRef = useRef<HTMLElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  useModalAccessibility(open, modalRef, () => !busy && onClose());

  useEffect(() => {
    if (!open) {
      setErrorMessage('');
      setStudioSyncedNote('');
    }
  }, [open]);

  const coveredMissionCount = useMemo(() => {
    const covered = new Set(safeCards.map((c) => c.missionId));
    return missions.filter((m) => covered.has(m.id)).length;
  }, [safeCards, missions]);

  async function handleExportJson() {
    setBusy('export');
    setErrorMessage('');
    try {
      const payload = await prepareCampBackupPayloadWithPhotos(board, safeCards, endpoint);
      const { blob, filename, cardCount } = serializeCampBackup(payload);
      downloadCampBackupFile(blob, filename);
      onToast(`${board.classCode} 도감 백업(${cardCount}장)을 JSON 파일로 저장했어요.`);
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : '캠프 백업 파일을 만들지 못했어요.');
    } finally {
      setBusy(null);
    }
  }

  async function handleSendToStudio() {
    setBusy('studio-sync');
    setErrorMessage('');
    try {
      const prepared = await prepareStudioBackupFromCamp(board, safeCards, endpoint, {
        prepare: preparePhoto,
      });
      const added = await restoreLibrary(prepared.backup);
      const msg =
        added > 0
          ? `출판 작업실(/)에 ${added}건을 초안 컬렉션「${prepared.collectionName}」으로 보냈어요. 검수 후 한 권의 기록집으로 엮어 보세요.`
          : '이미 출판 작업실에 모두 들어 있는 기록이에요. 출판 작업실에서 검수·편집을 이어가세요.';
      setStudioSyncedNote(msg);
      onToast(msg);
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : '출판 작업실로 기록을 보내지 못했어요.');
    } finally {
      setBusy(null);
    }
  }

  async function handleExportStudioJson() {
    setBusy('studio-json');
    setErrorMessage('');
    try {
      const prepared = await prepareStudioBackupFromCamp(board, safeCards, endpoint, {
        prepare: preparePhoto,
      });
      const { blob, filename, observationCount } = serializeStudioBackup(prepared.backup, board.classCode);
      downloadCampBackupFile(blob, filename);
      const msg = `${board.classCode} 출판 작업실 호환 백업(${observationCount}건)을 JSON 파일로 저장했어요.`;
      setStudioSyncedNote(msg);
      onToast(msg);
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : '출판 작업실 호환 JSON을 만들지 못했어요.');
    } finally {
      setBusy(null);
    }
  }

  async function handleImportFile(file?: File) {
    if (!file) return;
    if (!session) {
      onToast('이름을 정하면 JSON 백업을 이 방으로 불러올 수 있어요.');
      onClose();
      onRequireAccount();
      return;
    }
    setBusy('import');
    setErrorMessage('');
    try {
      const rawText = await file.text();
      const backup = parseCampBackupJson(rawText);
      const result = await importCampBackupCards({
        endpoint,
        targetClassCode: board.classCode,
        existingCards: safeCards,
        backup,
        session,
      });
      await onImported();
      onToast(
        result.imported > 0
          ? `백업에서 ${result.imported}장을 새로 불러왔어요${result.skipped ? ` (중복·한도 ${result.skipped}장 건너뜀)` : ''}.`
          : `이미 모두 들어 있는 카드예요 (${result.skipped}장 건너뜀).`,
      );
    } catch (e) {
      await Promise.resolve(onImported()).catch(() => {});
      setErrorMessage(e instanceof Error ? e.message : 'JSON 백업 파일을 불러오지 못했어요.');
    } finally {
      setBusy(null);
      if (importInputRef.current) importInputRef.current.value = '';
    }
  }

  if (!open) return null;

  const todayLabel = new Date().toLocaleDateString('ko-KR');

  return (
    <div className="nl2-sheet-backdrop nl2-album-backdrop" onClick={() => !busy && onClose()}>
      <section
        ref={modalRef}
        className="nl2-album-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nl2-album-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="nl2-album-toolbar no-print">
          <div className="nl2-album-toolbar-head">
            <div>
              <span className="nl2-present-eyebrow">
                <BookOpen size={14} aria-hidden="true" />
                <span>자연캠프 기록집 · 백업</span>
              </span>
              <h2 id="nl2-album-title">캠프 도감 · 사진집</h2>
              <p>
                {board.classCode} · 공개 카드 {safeCards.length}장 · 숨김 카드는 자동으로 빠집니다
              </p>
            </div>
            <button
              type="button"
              className="nl2-mini-btn"
              aria-label="도감·앨범 닫기"
              disabled={Boolean(busy)}
              onClick={onClose}
            >
              <X size={15} aria-hidden="true" />
              <span>도감·앨범 닫기</span>
            </button>
          </div>

          <div className="nl2-album-actions">
            <button
              type="button"
              className="nl2-btn-key nl2-btn-compact"
              disabled={safeCards.length === 0 || Boolean(busy)}
              onClick={() => {
                if (typeof window !== 'undefined' && typeof window.print === 'function') {
                  window.print();
                }
              }}
            >
              <Printer size={15} aria-hidden="true" />
              <span>PDF 인쇄 · 저장</span>
            </button>

            <button
              type="button"
              className="nl2-mini-btn"
              disabled={Boolean(busy)}
              onClick={() => void handleExportJson()}
            >
              {busy === 'export' ? (
                <LoaderCircle size={14} className="nl2-spin" aria-hidden="true" />
              ) : (
                <Download size={14} aria-hidden="true" />
              )}
              <span>{busy === 'export' ? '백업 생성 중…' : 'JSON 백업 저장'}</span>
            </button>

            <input
              ref={importInputRef}
              hidden
              type="file"
              accept="application/json,.json"
              aria-label="캠프 JSON 백업 파일 선택"
              onChange={(e) => void handleImportFile(e.target.files?.[0])}
            />
            <button
              type="button"
              className="nl2-mini-btn"
              disabled={Boolean(busy)}
              onClick={() => {
                if (!session) {
                  onToast('먼저 이름을 정하면 JSON 백업을 불러올 수 있어요.');
                  onClose();
                  onRequireAccount();
                  return;
                }
                importInputRef.current?.click();
              }}
            >
              {busy === 'import' ? (
                <LoaderCircle size={14} className="nl2-spin" aria-hidden="true" />
              ) : (
                <Upload size={14} aria-hidden="true" />
              )}
              <span>{busy === 'import' ? '불러오는 중…' : 'JSON 백업 불러오기'}</span>
            </button>
          </div>

          <section className="nl2-studio-bridge" aria-label="출판 작업실 연계">
            <div className="nl2-studio-bridge-head">
              <div>
                <strong>출판 작업실(/) · 기록집 연계</strong>
                <p>캠프 기록을 출판 작업실 초안 컬렉션으로 보내 검수·순서 편집 후 정식 A4 기록집으로 엮을 수 있어요.</p>
              </div>
            </div>
            <div className="nl2-studio-bridge-actions">
              <button
                type="button"
                className="nl2-mini-btn nl2-quick-mission-btn"
                disabled={safeCards.length === 0 || Boolean(busy)}
                onClick={() => void handleSendToStudio()}
              >
                {busy === 'studio-sync' ? (
                  <LoaderCircle size={14} className="nl2-spin" aria-hidden="true" />
                ) : (
                  <FolderOutput size={14} aria-hidden="true" />
                )}
                <span>{busy === 'studio-sync' ? '보내는 중…' : '출판 작업실로 보내기'}</span>
              </button>

              <button
                type="button"
                className="nl2-mini-btn"
                disabled={safeCards.length === 0 || Boolean(busy)}
                onClick={() => void handleExportStudioJson()}
              >
                {busy === 'studio-json' ? (
                  <LoaderCircle size={14} className="nl2-spin" aria-hidden="true" />
                ) : (
                  <Download size={14} aria-hidden="true" />
                )}
                <span>{busy === 'studio-json' ? '변환 중…' : '출판 작업실 JSON 저장'}</span>
              </button>

              <a href={`${base}/`} className="nl2-mini-btn nl2-studio-link">
                <span>출판 작업실 열기</span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </div>
            {studioSyncedNote && (
              <p className="nl2-studio-synced" role="status">
                {studioSyncedNote}
              </p>
            )}
          </section>

          {errorMessage && (
            <p className="nl2-inline-error" role="alert">
              {errorMessage}
            </p>
          )}
        </div>

        <div className="nl2-album-sheet">
          <header className="nl2-album-cover">
            <span className="nl2-album-imprint">사단법인 뉴리프 · NATURE LENS 자연캠프 도감</span>
            <p className="nl2-album-cover-title">{board.title}</p>
            <p className="nl2-album-cover-meta">
              {board.location} · 학급 방 코드 {board.classCode}
            </p>

            <dl className="nl2-album-stats">
              <div>
                <dt>참여 모둠</dt>
                <dd>{board.teams.length}개 모둠</dd>
              </div>
              <div>
                <dt>기록된 사진</dt>
                <dd>{safeCards.length}장</dd>
              </div>
              <div>
                <dt>오감 미션</dt>
                <dd>
                  {coveredMissionCount}/{missions.length}종
                </dd>
              </div>
              <div>
                <dt>엮은 날짜</dt>
                <dd>{todayLabel}</dd>
              </div>
            </dl>

            <p className="nl2-album-safety-note">
              본 도감의 모든 사진은 EXIF/GPS 위치 정보가 자동 제거되었으며, 안전을 위해 식용·약용·독성 정보는 포함하지
              않았습니다.
            </p>
          </header>

          {safeCards.length === 0 ? (
            <div className="nl2-vault-empty">
              <BookOpen size={30} aria-hidden="true" />
              <h3>아직 도감에 실을 사진이 없어요</h3>
              <p>카드를 올리거나 다른 방에서 저장한 JSON 백업 파일을 불러와 도감을 채워 보세요.</p>
            </div>
          ) : (
            <div className="nl2-album-entries">
              {safeCards.map((card, index) => {
                const mission = missions.find((m) => m.id === card.missionId);
                const reactionSum = CAMP_REACTION_KEYS.reduce((sum, key) => sum + (card.reactions[key] || 0), 0);
                return (
                  <article key={card.id} className="nl2-album-entry">
                    <div className="nl2-album-entry-media">
                      <img
                        src={resolveCampPhotoUrl(card.photoUrl, endpoint)}
                        alt={card.speciesKorean}
                        crossOrigin={
                          card.photoUrl.startsWith('/lens/camp/photo/') && Boolean(endpoint) ? 'anonymous' : undefined
                        }
                      />
                      <span className="nl2-album-index">{String(index + 1).padStart(2, '0')}</span>
                    </div>
                    <div className="nl2-album-entry-body">
                      <div className="nl2-album-entry-tags">
                        <span>{card.teamName}</span>
                        {mission && (
                          <span>
                            {mission.emoji} {mission.title}
                          </span>
                        )}
                        {card.pinned && (
                          <span className="is-pinned-tag">
                            <Pin size={11} aria-hidden="true" /> 선생님 추천
                          </span>
                        )}
                      </div>
                      <h3>{card.speciesKorean}</h3>
                      {card.scientificName && card.scientificName !== 'Plantae' && <em>{card.scientificName}</em>}
                      <p>{card.note}</p>
                      <footer className="nl2-album-entry-foot">
                        <span>기록자: {card.authorName}</span>
                        {card.oneWord && <strong>{card.oneWord}</strong>}
                        <span>
                          공감 {reactionSum} · 한마디 {card.comments.length}
                        </span>
                      </footer>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
