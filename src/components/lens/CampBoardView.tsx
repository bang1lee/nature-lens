'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  Check,
  CloudUpload,
  Columns3,
  Copy,
  Eye,
  EyeOff,
  FolderHeart,
  ImagePlus,
  LayoutGrid,
  List,
  LoaderCircle,
  MessageCircle,
  Pin,
  PinOff,
  Plus,
  Presentation,
  QrCode,
  Radio,
  RefreshCw,
  Send,
  Shield,
  Sparkles,
  Trash2,
  Type,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { preparePhoto } from '@/lib/image';
import { identifyPlantPhoto } from '@/lib/lens/client';
import { identifyPlantPhotoLocalDemo } from '@/lib/lens/demo-fallback';
import type { VaultRecord } from '@/lib/lens/contract';
import type { ActiveLensSession } from '@/lib/lens/session';
import {
  CAMP_CODE_RE,
  CAMP_MISSIONS,
  CAMP_REACTION_KEYS,
  CAMP_REACTION_LABELS,
  CAMP_TEMPLATES,
  DEFAULT_CAMP_TEAMS,
  PRESET_CAMP_BOARDS,
  normalizeCampCode,
  type CampBoardResponse,
  type CampCard,
  type CampReactionKey,
} from '@/lib/lens/camp-contract';
import {
  CampApiError,
  addCampComment,
  createCampCard,
  deleteCampCard,
  fetchCampBoard,
  isRetryableCampNetworkError,
  moderateCampCard,
  resolveCampPhotoUrl,
  toggleCampReaction,
  vaultRecordToCampPhoto,
} from '@/lib/lens/camp-client';
import { subscribeDemoCampSync } from '@/lib/lens/camp-demo-store';
import {
  assertSafeCampDraftFields,
  enqueuePendingCampCard,
  flushPendingCampCards,
  listPendingCampCards,
  removePendingCampCard,
  subscribePendingCampQueue,
  type PendingCampCard,
} from '@/lib/lens/camp-offline-queue';
import { resolveSlideDeck } from '@/lib/lens/camp-export';
import CampAlbumModal from './CampAlbumModal';
import CampCreateRoomModal from './CampCreateRoomModal';
import CampMissionDashboard from './CampMissionDashboard';
import CampPresentationModal from './CampPresentationModal';
import { useModalAccessibility } from './useModalAccessibility';

type Props = {
  endpoint: string | null;
  session: ActiveLensSession | null;
  vault: VaultRecord[];
  initialClassCode?: string;
  onOpenAccount: () => void;
  onToast: (message: string) => void;
};

type ViewLayout = 'grid' | 'stream' | 'teams';

const KIDS_MODE_STORAGE_KEY = 'nature-lens:v2:camp-kids-mode';

function formatCardTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '방금';
  const diffMin = Math.floor((Date.now() - date.getTime()) / 60_000);
  if (diffMin < 1) return '방금 전';
  if (diffMin < 60) return `${diffMin}분 전`;
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${month}/${day} ${hh}:${mm}`;
}

function buildShareUrl(classCode: string): string {
  if (typeof window === 'undefined') return `?tab=camp&camp=${classCode}`;
  const url = new URL(window.location.href);
  url.searchParams.set('tab', 'camp');
  url.searchParams.set('camp', classCode);
  return url.toString();
}

export default function CampBoardView({
  endpoint,
  session,
  vault,
  initialClassCode = 'NL-KIDS-01',
  onOpenAccount,
  onToast,
}: Props) {
  const normalizedInitial = useMemo(() => {
    const clean = normalizeCampCode(initialClassCode);
    return CAMP_CODE_RE.test(clean) ? clean : 'NL-KIDS-01';
  }, [initialClassCode]);

  const [classCodeInput, setClassCodeInput] = useState(normalizedInitial);
  const [activeCode, setActiveCode] = useState(normalizedInitial);
  const [boardData, setBoardData] = useState<CampBoardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [boardError, setBoardError] = useState('');

  const [layout, setLayout] = useState<ViewLayout>('grid');
  const [selectedTeam, setSelectedTeam] = useState<string>('all');
  const [selectedMission, setSelectedMission] = useState<string>('all');
  const [kidsLargeMode, setKidsLargeMode] = useState(false);
  const [pendingComposeTarget, setPendingComposeTarget] = useState<{ teamName: string; missionId: string } | null>(
    null,
  );

  // Teacher mode state
  const [teacherModalOpen, setTeacherModalOpen] = useState(false);
  const [teacherPinInput, setTeacherPinInput] = useState('');
  const [verifiedTeacherPin, setVerifiedTeacherPin] = useState('');
  const [teacherError, setTeacherError] = useState('');
  const [teacherBusy, setTeacherBusy] = useState(false);

  // Create new room wizard modal state
  const [createRoomOpen, setCreateRoomOpen] = useState(false);

  // Presentation & album/backup modal state
  const [presentOpen, setPresentOpen] = useState(false);
  const [presentStartCardId, setPresentStartCardId] = useState<string | null>(null);
  const [albumOpen, setAlbumOpen] = useState(false);

  // QR Invite modal state
  const [qrOpen, setQrOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Compose card state
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTeam, setComposeTeam] = useState<string>(DEFAULT_CAMP_TEAMS[0]);
  const [composeMission, setComposeMission] = useState<string>(CAMP_MISSIONS[0].id);
  const [composePhoto, setComposePhoto] = useState('');
  const [composeSpecies, setComposeSpecies] = useState('');
  const [composeScientific, setComposeScientific] = useState('Plantae');
  const [composeNote, setComposeNote] = useState('');
  const [composeOneWord, setComposeOneWord] = useState('');
  const [composeBusy, setComposeBusy] = useState(false);
  const [identifyingPhoto, setIdentifyingPhoto] = useState(false);
  const [composeError, setComposeError] = useState('');

  // M4 Offline pending queue state
  const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [pendingCards, setPendingCards] = useState<PendingCampCard[]>([]);
  const [syncingPending, setSyncingPending] = useState(false);
  const [onlinePulse, setOnlinePulse] = useState(0);

  // Comments state
  const [openComments, setOpenComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentBusyId, setCommentBusyId] = useState<string | null>(null);
  const [reactBusyId, setReactBusyId] = useState<string | null>(null);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const composeFormRef = useRef<HTMLFormElement>(null);
  const teacherModalRef = useRef<HTMLElement>(null);
  const qrModalRef = useRef<HTMLElement>(null);
  const boardCardsRef = useRef<CampCard[]>([]);
  const activeCodeRef = useRef(activeCode);
  const boardReqGenRef = useRef(0);
  const photoReqGenRef = useRef(0);
  const autoSyncKeyRef = useRef('');
  const moderateBusyRef = useRef(false);
  const deleteBusyRef = useRef(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  boardCardsRef.current = boardData?.cards || [];
  activeCodeRef.current = activeCode;

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  useModalAccessibility(teacherModalOpen, teacherModalRef, () => !teacherBusy && setTeacherModalOpen(false));
  useModalAccessibility(qrOpen, qrModalRef, () => setQrOpen(false));

  useEffect(() => {
    try {
      if (window.localStorage.getItem(KIDS_MODE_STORAGE_KEY) === '1') {
        setKidsLargeMode(true);
      }
    } catch {
      // Ignore storage access restriction.
    }
  }, []);

  useEffect(() => {
    if (!session || !pendingComposeTarget) return;
    setComposeTeam(pendingComposeTarget.teamName);
    setComposeMission(pendingComposeTarget.missionId);
    setComposeOpen(true);
    setPendingComposeTarget(null);
  }, [session, pendingComposeTarget]);

  useEffect(() => {
    if (!composeOpen) return;
    const id = requestAnimationFrame(() => {
      const target = composeFormRef.current?.querySelector<HTMLElement>(
        'button:not(.nl2-icon-btn):not([disabled]), select:not([disabled]), input:not([hidden]):not([disabled])',
      );
      target?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [composeOpen]);

  useEffect(() => {
    setActiveCode(normalizedInitial);
    setClassCodeInput(normalizedInitial);
  }, [normalizedInitial]);

  const loadBoard = useCallback(
    async (codeToLoad: string, pinOverride?: string, silent = false) => {
      const clean = normalizeCampCode(codeToLoad);
      if (!CAMP_CODE_RE.test(clean)) {
        setBoardError('반 코드는 영문·숫자·하이픈 4~16자로 입력해 주세요.');
        setBoardData(null);
        setLoading(false);
        return;
      }
      const reqGen = ++boardReqGenRef.current;
      if (!silent) setLoading(true);
      setBoardError('');
      try {
        const pinToUse = pinOverride !== undefined ? pinOverride : verifiedTeacherPin;
        const data = await fetchCampBoard(endpoint, {
          classCode: clean,
          token: session?.token,
          actorId: session?.ownerId,
          teacherPin: pinToUse || undefined,
        });
        if (reqGen !== boardReqGenRef.current) return;
        setBoardData(data);
        if (data.board.teams.length) {
          setComposeTeam((prev) => (data.board.teams.includes(prev) ? prev : data.board.teams[0]));
        }
      } catch (e) {
        if (reqGen !== boardReqGenRef.current) return;
        if (!silent) {
          setBoardData(null);
          setBoardError(e instanceof Error ? e.message : '캠프 보드를 불러오지 못했어요.');
        }
      } finally {
        if (!silent && reqGen === boardReqGenRef.current) setLoading(false);
      }
    },
    [endpoint, session?.token, session?.ownerId, verifiedTeacherPin],
  );

  useEffect(() => {
    void loadBoard(activeCode);
  }, [activeCode, loadBoard]);

  // Real-time sync: BroadcastChannel for static demo, 10s visible polling for server mode.
  useEffect(() => {
    const unsubscribe = subscribeDemoCampSync((changedCode) => {
      if (changedCode === activeCode) {
        void loadBoard(activeCode, undefined, true);
      }
    });

    const interval = setInterval(() => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        (typeof navigator === 'undefined' || navigator.onLine !== false)
      ) {
        void loadBoard(activeCode, undefined, true);
      }
    }, 10_000);

    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [activeCode, loadBoard]);

  const refreshPendingQueue = useCallback(async () => {
    try {
      const items = await listPendingCampCards(activeCode, session?.ownerId);
      setPendingCards(items);
    } catch {
      // Ignore IndexedDB unavailability in restricted contexts.
    }
  }, [activeCode, session?.ownerId]);

  useEffect(() => {
    void refreshPendingQueue();
    const unsub = subscribePendingCampQueue((changedCode) => {
      if (changedCode === activeCode) {
        void refreshPendingQueue();
      }
    });
    return unsub;
  }, [activeCode, refreshPendingQueue]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      setIsOnline(true);
      setOnlinePulse((prev) => prev + 1);
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const syncPendingQueue = useCallback(
    async (silentIfEmpty = false, includePermanent = false) => {
      if (!session) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (!silentIfEmpty) {
          onToast('아직 오프라인 상태예요. 전파가 잡히면 자동으로 올라가요.');
        }
        return;
      }
      const targetCode = activeCode;
      setSyncingPending(true);
      try {
        const result = await flushPendingCampCards({
          endpoint,
          classCode: targetCode,
          session,
          existingCards: boardCardsRef.current,
          includePermanent,
        });
        if (activeCodeRef.current === targetCode) {
          await refreshPendingQueue();
        }
        if (result.uploadedCards.length > 0) {
          setBoardData((prev) => {
            if (!prev || prev.board.classCode !== targetCode) return prev;
            const merged = [...result.uploadedCards, ...prev.cards];
            const dedup = Array.from(new Map(merged.map((c) => [c.id, c])).values()).sort((a, b) => {
              if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
              return b.createdAt.localeCompare(a.createdAt);
            });
            return { ...prev, cards: dedup };
          });
          if (activeCodeRef.current === targetCode) {
            void loadBoard(targetCode, undefined, true);
          }
          onToast(`오프라인 대기열에서 ${result.uploadedCards.length}장을 보드에 올렸어요!`);
        } else if (result.skippedDuplicates > 0) {
          onToast('이미 보드에 올라간 중복 대기 카드를 정리했어요.');
        } else if (result.failed > 0 && !silentIfEmpty) {
          onToast('안전 기준이나 입력 조건에 맞지 않아 보류된 대기 카드가 있어요.');
        }
      } catch {
        if (!silentIfEmpty) {
          onToast('대기 카드를 동기화하지 못했어요. 잠시 후 다시 시도해 주세요.');
        }
      } finally {
        setSyncingPending(false);
      }
    },
    [session, endpoint, activeCode, refreshPendingQueue, loadBoard, onToast],
  );

  useEffect(() => {
    if (!isOnline || !session) return;
    const triggerKey = `${activeCode}:${session.ownerId}:${onlinePulse}`;
    if (autoSyncKeyRef.current === triggerKey) return;
    autoSyncKeyRef.current = triggerKey;

    let cancelled = false;
    void listPendingCampCards(activeCode, session.ownerId)
      .then((items) => {
        if (cancelled) return;
        if (items.some((item) => !item.permanentError)) {
          void syncPendingQueue(true, false);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [isOnline, onlinePulse, activeCode, session, syncPendingQueue]);

  function switchBoard(code: string) {
    const clean = normalizeCampCode(code);
    if (!CAMP_CODE_RE.test(clean)) {
      setBoardError('반 코드는 영문·숫자·하이픈 4~16자로 입력해 주세요.');
      return;
    }
    setVerifiedTeacherPin('');
    setTeacherPinInput('');
    setSelectedTeam('all');
    setSelectedMission('all');
    setClassCodeInput(clean);
    setActiveCode(clean);
  }

  async function handleChoosePhoto(file?: File) {
    if (!file) return;
    const reqGen = ++photoReqGenRef.current;
    setComposeError('');
    setIdentifyingPhoto(true);
    try {
      const cleanedDataUrl = await preparePhoto(file);
      if (reqGen !== photoReqGenRef.current) return;
      setComposePhoto(cleanedDataUrl);
      const canCallOnlineIdentify = Boolean(endpoint) && (typeof navigator === 'undefined' || navigator.onLine !== false);
      try {
        const result = canCallOnlineIdentify && endpoint
          ? await identifyPlantPhoto(endpoint, {
              photo: cleanedDataUrl,
              hintName: file.name,
              token: session?.token,
            })
          : identifyPlantPhotoLocalDemo(cleanedDataUrl, file.name);
        if (reqGen !== photoReqGenRef.current) return;
        const top = result.candidates[0];
        if (top) {
          setComposeSpecies(top.commonName || top.scientificName);
          setComposeScientific(top.scientificName);
        }
      } catch {
        if (reqGen !== photoReqGenRef.current) return;
        try {
          const fallback = identifyPlantPhotoLocalDemo(cleanedDataUrl, file.name);
          const top = fallback.candidates[0];
          if (top) {
            setComposeSpecies(top.commonName || top.scientificName);
            setComposeScientific(top.scientificName);
          }
        } catch {
          if (!composeSpecies) setComposeSpecies('현장 식물 관찰');
        }
      }
    } catch (e) {
      if (reqGen !== photoReqGenRef.current) return;
      setComposeError(e instanceof Error ? e.message : '사진을 읽지 못했어요. 다른 사진을 골라 주세요.');
    } finally {
      if (reqGen === photoReqGenRef.current) setIdentifyingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  }

  async function handlePickFromVault(record: VaultRecord) {
    const reqGen = ++photoReqGenRef.current;
    setComposeError('');
    setIdentifyingPhoto(true);
    try {
      const dataUrl = await vaultRecordToCampPhoto(record, endpoint, session?.token);
      if (reqGen !== photoReqGenRef.current) return;
      setComposePhoto(dataUrl);
      setComposeSpecies(record.speciesKorean);
      setComposeScientific(record.scientificName);
      if (!composeNote && record.notes) {
        setComposeNote(record.notes.slice(0, 240));
      }
      onToast(`${record.speciesKorean} 사진과 이름을 가져왔어요.`);
    } catch (e) {
      if (reqGen !== photoReqGenRef.current) return;
      setComposeError(e instanceof Error ? e.message : '보관함에서 사진을 가져오지 못했어요.');
    } finally {
      if (reqGen === photoReqGenRef.current) setIdentifyingPhoto(false);
    }
  }

  async function handleSubmitCard(event: React.FormEvent) {
    event.preventDefault();
    if (composeBusy) return;
    if (!session) {
      onOpenAccount();
      return;
    }
    if (!composePhoto) {
      setComposeError('먼저 식물이나 자연 사진을 선택해 주세요.');
      return;
    }
    if (!composeSpecies.trim()) {
      setComposeError('식물 또는 발견한 이름(예: 소나무, 신기한 잎)을 적어 주세요.');
      return;
    }
    if (!composeNote.trim()) {
      setComposeError('왜 찍었는지, 무엇을 느꼈는지 한 줄 소감을 적어 주세요.');
      return;
    }
    const targetCode = activeCode;
    setComposeBusy(true);
    setComposeError('');
    const draftPayload = {
      photo: composePhoto,
      teamName: composeTeam,
      missionId: composeMission,
      speciesKorean: composeSpecies.trim(),
      scientificName: composeScientific.trim() || 'Plantae',
      note: composeNote.trim(),
      oneWord: composeOneWord.trim(),
    };
    const clearAndCloseCompose = () => {
      setComposePhoto('');
      setComposeSpecies('');
      setComposeScientific('Plantae');
      setComposeNote('');
      setComposeOneWord('');
      setComposeOpen(false);
    };

    try {
      assertSafeCampDraftFields([
        session.displayName,
        draftPayload.teamName,
        draftPayload.missionId,
        draftPayload.speciesKorean,
        draftPayload.scientificName,
        draftPayload.note,
        draftPayload.oneWord,
      ]);

      const offlineNow = !isOnline || (typeof navigator !== 'undefined' && navigator.onLine === false);
      if (offlineNow) {
        await enqueuePendingCampCard(targetCode, draftPayload, session);
        await refreshPendingQueue();
        clearAndCloseCompose();
        onToast('오프라인 상태라 기기에 안전하게 임시 보관했어요. 전파가 잡히면 자동으로 올라가요.');
        return;
      }

      const created = await createCampCard(endpoint, targetCode, draftPayload, session);
      setBoardData((prev) =>
        prev && prev.board.classCode === targetCode
          ? { ...prev, cards: [created, ...prev.cards.filter((c) => c.id !== created.id)] }
          : prev,
      );
      clearAndCloseCompose();
      onToast(`${draftPayload.teamName} · ${session.displayName} 님의 발견을 보드에 올렸어요!`);
    } catch (e) {
      if (!(e instanceof CampApiError && e.status >= 400 && e.status < 500 && e.status !== 408) && isRetryableCampNetworkError(e)) {
        try {
          await enqueuePendingCampCard(targetCode, draftPayload, session);
          await refreshPendingQueue();
          clearAndCloseCompose();
          onToast('전파가 불안정해 기기에 임시 보관했어요. 연결되면 자동으로 올라가요.');
          return;
        } catch (queueErr) {
          setComposeError(queueErr instanceof Error ? queueErr.message : '임시 보관하지 못했어요.');
          return;
        }
      }
      setComposeError(e instanceof Error ? e.message : '보드를 올리지 못했어요.');
    } finally {
      setComposeBusy(false);
    }
  }

  async function handleToggleReaction(card: CampCard, reaction: CampReactionKey) {
    if (!session) {
      onToast('이름을 정하면 친구들 카드에 공감을 남길 수 있어요.');
      onOpenAccount();
      return;
    }
    if (reactBusyId) return;
    setReactBusyId(`${card.id}:${reaction}`);
    try {
      const updated = await toggleCampReaction(endpoint, card.id, reaction, session);
      setBoardData((prev) =>
        prev ? { ...prev, cards: prev.cards.map((c) => (c.id === updated.id ? updated : c)) } : prev,
      );
    } catch (e) {
      onToast(e instanceof Error ? e.message : '공감 반응을 반영하지 못했어요.');
    } finally {
      setReactBusyId(null);
    }
  }

  async function handleAddComment(card: CampCard) {
    if (commentBusyId) return;
    if (!session) {
      onToast('이름을 정하면 댓글을 남길 수 있어요.');
      onOpenAccount();
      return;
    }
    const text = (commentDrafts[card.id] || '').trim();
    if (!text) return;
    setCommentBusyId(card.id);
    try {
      const updated = await addCampComment(endpoint, card.id, text, session);
      setBoardData((prev) =>
        prev ? { ...prev, cards: prev.cards.map((c) => (c.id === updated.id ? updated : c)) } : prev,
      );
      setCommentDrafts((prev) => ({ ...prev, [card.id]: '' }));
    } catch (e) {
      onToast(e instanceof Error ? e.message : '댓글을 남기지 못했어요.');
    } finally {
      setCommentBusyId(null);
    }
  }

  async function handleModerate(card: CampCard, patch: { pinned?: boolean; hidden?: boolean }) {
    if (!verifiedTeacherPin) {
      setTeacherModalOpen(true);
      return;
    }
    if (moderateBusyRef.current) return;
    moderateBusyRef.current = true;
    try {
      const updated = await moderateCampCard(
        endpoint,
        card.id,
        { teacherPin: verifiedTeacherPin, ...patch },
        session,
      );
      setBoardData((prev) => {
        if (!prev) return prev;
        const nextCards = prev.cards
          .map((c) => (c.id === updated.id ? updated : c))
          .sort((a, b) => {
            if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
            return b.createdAt.localeCompare(a.createdAt);
          });
        return { ...prev, cards: nextCards };
      });
      onToast(
        patch.pinned !== undefined
          ? patch.pinned
            ? '카드를 보드 맨 위에 고정했어요.'
            : '고정을 해제했어요.'
          : patch.hidden
            ? '카드를 학생 보드에서 숨겼어요.'
            : '숨긴 카드를 다시 보이게 했어요.',
      );
    } catch (e) {
      onToast(e instanceof Error ? e.message : '선생님 관리를 적용하지 못했어요.');
    } finally {
      moderateBusyRef.current = false;
    }
  }

  async function handleDeleteCard(card: CampCard) {
    const isOwner = Boolean(session && card.authorOwnerId === session.ownerId);
    if (!isOwner && !verifiedTeacherPin) {
      onToast('내가 올린 카드거나 선생님 모드에서만 삭제할 수 있어요.');
      return;
    }
    if (deleteBusyRef.current) return;
    deleteBusyRef.current = true;
    try {
      await deleteCampCard(endpoint, card.id, { teacherPin: verifiedTeacherPin || undefined }, session);
      setBoardData((prev) =>
        prev ? { ...prev, cards: prev.cards.filter((c) => c.id !== card.id) } : prev,
      );
      onToast('캠프 보드 카드를 삭제했어요.');
    } catch (e) {
      onToast(e instanceof Error ? e.message : '카드를 삭제하지 못했어요.');
    } finally {
      deleteBusyRef.current = false;
    }
  }

  async function handleTeacherLogin(event: React.FormEvent) {
    event.preventDefault();
    if (teacherBusy) return;
    const cleanPin = teacherPinInput.trim();
    if (!cleanPin) {
      setTeacherError('선생님 PIN을 입력해 주세요.');
      return;
    }
    setTeacherBusy(true);
    setTeacherError('');
    try {
      const data = await fetchCampBoard(endpoint, {
        classCode: activeCode,
        token: session?.token,
        actorId: session?.ownerId,
        teacherPin: cleanPin,
      });
      setVerifiedTeacherPin(cleanPin);
      setBoardData(data);
      setTeacherModalOpen(false);
      setTeacherPinInput('');
      onToast('선생님 관리 모드가 켜졌어요.');
    } catch (e) {
      setTeacherError(e instanceof Error ? e.message : '선생님 PIN이 맞지 않아요.');
    } finally {
      setTeacherBusy(false);
    }
  }

  function toggleKidsLargeMode() {
    const next = !kidsLargeMode;
    setKidsLargeMode(next);
    try {
      window.localStorage.setItem(KIDS_MODE_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage restriction.
    }
    onToast(next ? '어린이 큰 글씨·스티커 모드를 켰어요.' : '기본 글씨 크기로 돌아왔어요.');
  }

  async function handleRemovePendingCard(id: string) {
    try {
      await removePendingCampCard(id, session?.ownerId);
      await refreshPendingQueue();
      onToast('임시 보관 중이던 대기 카드를 취소했어요.');
    } catch (e) {
      onToast(e instanceof Error ? e.message : '대기 카드를 취소하지 못했어요.');
    }
  }

  function handleQuickCompose(teamName: string, missionId: string) {
    const missionTitle = missions.find((m) => m.id === missionId)?.title || '오감 미션';
    if (!session) {
      setPendingComposeTarget({ teamName, missionId });
      onToast('먼저 2글자 이상 이름을 정하면 바로 카드를 올릴 수 있어요.');
      onOpenAccount();
      return;
    }
    setComposeTeam(teamName);
    setComposeMission(missionId);
    setComposeOpen(true);
    onToast(`${teamName} · ${missionTitle} 사진을 바로 올려 보세요.`);
    requestAnimationFrame(() => {
      composeFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  function handleFilterCell(teamName: string, missionId: string) {
    const missionTitle = missions.find((m) => m.id === missionId)?.title || '오감 미션';
    setSelectedTeam(teamName);
    setSelectedMission(missionId);
    onToast(`${teamName} · ${missionTitle} 발견 카드를 모았어요.`);
  }

  const board = boardData?.board || null;
  const allCards = boardData?.cards || [];
  const missions = board?.missions || CAMP_MISSIONS;
  const teams = board?.teams || [...DEFAULT_CAMP_TEAMS];
  const templateMeta = board ? CAMP_TEMPLATES[board.template] : CAMP_TEMPLATES['children-play'];

  const filteredCards = useMemo(() => {
    return allCards.filter((card) => {
      if (selectedTeam !== 'all' && card.teamName !== selectedTeam) return false;
      if (selectedMission !== 'all' && card.missionId !== selectedMission) return false;
      return true;
    });
  }, [allCards, selectedTeam, selectedMission]);

  const missionCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of allCards) {
      if (!c.hidden) map[c.missionId] = (map[c.missionId] || 0) + 1;
    }
    return map;
  }, [allCards]);

  const cardsByTeam = useMemo(() => {
    const grouped: Array<{ team: string; items: CampCard[] }> = teams.map((team) => ({
      team,
      items: filteredCards.filter((c) => c.teamName === team),
    }));
    const otherItems = filteredCards.filter((c) => !teams.includes(c.teamName));
    if (otherItems.length) grouped.push({ team: '기타 모둠', items: otherItems });
    return grouped;
  }, [teams, filteredCards]);

  const presentationDeck = useMemo(
    () => resolveSlideDeck(allCards, { teamFilter: selectedTeam, missionFilter: selectedMission }),
    [allCards, selectedTeam, selectedMission],
  );
  const publicCards = useMemo(() => resolveSlideDeck(allCards), [allCards]);

  const shareUrl = buildShareUrl(activeCode);

  function renderCard(card: CampCard) {
    const missionInfo = missions.find((m) => m.id === card.missionId);
    const isOwner = Boolean(session && card.authorOwnerId === session.ownerId);
    const canDelete = isOwner || Boolean(verifiedTeacherPin);
    const commentOpen = Boolean(openComments[card.id] || card.comments.length > 0);
    const photoSrc = resolveCampPhotoUrl(card.photoUrl, endpoint);
    const isServerPhoto = card.photoUrl.startsWith('/lens/camp/photo/') && Boolean(endpoint);

    return (
      <article
        key={card.id}
        className={`nl2-padlet-card ${card.pinned ? 'is-pinned' : ''} ${card.hidden ? 'is-hidden' : ''}`}
      >
        <div className="nl2-padlet-card-media">
          {card.hidden ? (
            <div className="nl2-padlet-hidden-placeholder" role="note">
              <EyeOff size={22} aria-hidden="true" />
              <span>숨김 처리된 사진 · 학생에게 비공개</span>
            </div>
          ) : (
            <img
              src={photoSrc}
              alt={`${card.speciesKorean} (${card.teamName})`}
              loading="lazy"
              decoding="async"
              crossOrigin={isServerPhoto ? 'anonymous' : undefined}
            />
          )}
          {card.pinned && (
            <span className="nl2-padlet-pin-badge">
              <Pin size={12} aria-hidden="true" /> 선생님 추천
            </span>
          )}
          {card.hidden && <span className="nl2-padlet-hidden-badge">숨겨짐</span>}
        </div>

        <div className="nl2-padlet-card-body">
          <div className="nl2-padlet-badges">
            <span className="nl2-team-pill">{card.teamName}</span>
            {missionInfo && (
              <span className="nl2-mission-pill">
                {missionInfo.emoji} {missionInfo.title}
              </span>
            )}
          </div>

          <div className="nl2-padlet-head">
            <div>
              <h3>{card.speciesKorean}</h3>
              {card.scientificName && card.scientificName !== 'Plantae' && <em>{card.scientificName}</em>}
            </div>
            <small>{formatCardTime(card.createdAt)}</small>
          </div>

          <p className="nl2-padlet-note">{card.note}</p>

          <div className="nl2-padlet-meta-row">
            <span className="nl2-camp-author">{card.authorName}</span>
            {card.oneWord && <span className="nl2-one-word">{card.oneWord}</span>}
          </div>

          <div className="nl2-reaction-row" role="group" aria-label={`${card.speciesKorean} 공감 반응`}>
            {CAMP_REACTION_KEYS.map((key) => {
              const info = CAMP_REACTION_LABELS[key];
              const pressed = card.myReactions.includes(key);
              const count = card.reactions[key] || 0;
              return (
                <button
                  key={key}
                  type="button"
                  className={`nl2-reaction-btn ${pressed ? 'is-pressed' : ''}`}
                  aria-pressed={pressed}
                  disabled={reactBusyId === `${card.id}:${key}`}
                  onClick={() => void handleToggleReaction(card, key)}
                >
                  <span aria-hidden="true">{info.emoji}</span>
                  <span>{info.label}</span>
                  <strong>{count}</strong>
                </button>
              );
            })}
          </div>

          {(!card.hidden || verifiedTeacherPin || canDelete) && (
            <div className="nl2-card-mod-row">
              {!card.hidden && (
                <button
                  type="button"
                  className="nl2-mod-btn"
                  aria-label={`${card.speciesKorean} 1분 발표로 보기`}
                  onClick={() => {
                    setPresentStartCardId(card.id);
                    setPresentOpen(true);
                  }}
                >
                  <Presentation size={13} aria-hidden="true" />
                  <span>발표</span>
                </button>
              )}
              {verifiedTeacherPin && (
                <>
                  <button
                    type="button"
                    className="nl2-mod-btn"
                    onClick={() => void handleModerate(card, { pinned: !card.pinned })}
                  >
                    {card.pinned ? <PinOff size={13} aria-hidden="true" /> : <Pin size={13} aria-hidden="true" />}
                    <span>{card.pinned ? '고정 해제' : '맨 위 고정'}</span>
                  </button>
                  <button
                    type="button"
                    className="nl2-mod-btn"
                    onClick={() => void handleModerate(card, { hidden: !card.hidden })}
                  >
                    {card.hidden ? <Eye size={13} aria-hidden="true" /> : <EyeOff size={13} aria-hidden="true" />}
                    <span>{card.hidden ? '다시 보이기' : '숨기기'}</span>
                  </button>
                </>
              )}
              {canDelete && (
                <button
                  type="button"
                  className="nl2-mod-btn is-danger"
                  aria-label={`${card.speciesKorean} 카드 삭제`}
                  onClick={() => void handleDeleteCard(card)}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  <span>삭제</span>
                </button>
              )}
            </div>
          )}

          <div className="nl2-comment-section">
            <button
              type="button"
              className="nl2-comment-toggle"
              aria-expanded={commentOpen}
              onClick={() => setOpenComments((prev) => ({ ...prev, [card.id]: !commentOpen }))}
            >
              <MessageCircle size={14} aria-hidden="true" />
              <span>친구 한마디 {card.comments.length}개</span>
            </button>

            {commentOpen && (
              <div className="nl2-comment-box">
                {card.comments.length > 0 && (
                  <ul className="nl2-comment-list">
                    {card.comments.map((c) => (
                      <li key={c.id}>
                        <strong>{c.authorName}</strong>
                        <span>{c.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <form
                  className="nl2-comment-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleAddComment(card);
                  }}
                >
                  <input
                    type="text"
                    maxLength={200}
                    aria-label={`${card.speciesKorean} 카드에 댓글 남기기`}
                    placeholder={session ? '발견 소감이나 질문을 남겨 보세요' : '이름을 정하면 댓글을 남길 수 있어요'}
                    value={commentDrafts[card.id] || ''}
                    onChange={(e) => setCommentDrafts((prev) => ({ ...prev, [card.id]: e.target.value }))}
                  />
                  <button
                    type="submit"
                    className="nl2-comment-send"
                    disabled={commentBusyId === card.id || !(commentDrafts[card.id] || '').trim()}
                    aria-label="댓글 보내기"
                  >
                    <Send size={14} aria-hidden="true" />
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      </article>
    );
  }

  return (
    <section className={`nl2-camp ${kidsLargeMode ? 'is-kids-mode' : ''}`} aria-labelledby="nl2-camp-title">
      <div className="nl2-camp-hero">
        <div className="nl2-camp-hero-top">
          <span className="nl2-camp-badge">
            <Radio size={13} aria-hidden="true" />{' '}
            {endpoint ? '실시간 서버 캠프 보드' : '브라우저 체험 보드 · 같은 기기 탭 연동'}
          </span>
          <span className="nl2-camp-template-chip">{templateMeta.badge}</span>
        </div>
        <h1 id="nl2-camp-title">뉴리프 자연캠프 학급 보드</h1>
        <p>
          어린이·현장 자연캠프에서 반 코드와 이름만으로 입장해, 오감으로 찾은 식물 사진과 이야기를 친구·선생님과 함께 모으는 패들렛형 보드예요.
        </p>
      </div>

      <div className="nl2-camp-join-card">
        <div className="nl2-camp-join-head">
          <label htmlFor="nl2-camp-code-input">학급 · 캠프 방 코드</label>
          <div className="nl2-camp-join-tools">
            <button
              type="button"
              className={`nl2-mini-btn ${kidsLargeMode ? 'is-teacher-on' : ''}`}
              aria-pressed={kidsLargeMode}
              onClick={toggleKidsLargeMode}
            >
              <Type size={14} aria-hidden="true" />
              <span>{kidsLargeMode ? '큰 글씨 켜짐' : '큰 글씨'}</span>
            </button>
            <button
              type="button"
              className="nl2-mini-btn"
              disabled={!board}
              onClick={() => {
                setPresentStartCardId(null);
                setPresentOpen(true);
              }}
            >
              <Presentation size={14} aria-hidden="true" />
              <span>1분 발표</span>
            </button>
            <button
              type="button"
              className="nl2-mini-btn"
              disabled={!board}
              onClick={() => setAlbumOpen(true)}
            >
              <BookOpen size={14} aria-hidden="true" />
              <span>도감 · 백업</span>
            </button>
            <button type="button" className="nl2-mini-btn" onClick={() => setQrOpen(true)}>
              <QrCode size={14} aria-hidden="true" />
              <span>QR 초대</span>
            </button>
            <button
              type="button"
              className="nl2-mini-btn"
              onClick={() => setCreateRoomOpen(true)}
            >
              <Plus size={14} aria-hidden="true" />
              <span>방 만들기</span>
            </button>
          </div>
        </div>

        <form
          className="nl2-camp-code-row"
          onSubmit={(e) => {
            e.preventDefault();
            switchBoard(classCodeInput);
          }}
        >
          <input
            id="nl2-camp-code-input"
            type="text"
            maxLength={16}
            value={classCodeInput}
            onChange={(e) => setClassCodeInput(e.target.value)}
            placeholder="예: NL-KIDS-01"
          />
          <button type="submit" className="nl2-camp-enter-btn">
            입장
          </button>
          <button type="button" className="nl2-camp-nick" onClick={onOpenAccount}>
            <Users size={14} aria-hidden="true" />
            <span>{session ? session.displayName : '이름 정하기'}</span>
          </button>
        </form>

        <div className="nl2-camp-presets" role="group" aria-label="캠프 체험 방 빠른 선택">
          {PRESET_CAMP_BOARDS.map((preset) => (
            <button
              key={preset.classCode}
              type="button"
              className={`nl2-filter-chip ${activeCode === preset.classCode ? 'is-selected' : ''}`}
              aria-pressed={activeCode === preset.classCode}
              onClick={() => switchBoard(preset.classCode)}
            >
              {preset.classCode}
            </button>
          ))}
        </div>

        {board && (
          <div className="nl2-camp-room-summary">
            <div>
              <strong>{board.title}</strong>
              <span>
                {board.location}
                {board.demoTeacherPinHint ? ` · ${board.demoTeacherPinHint}` : ''}
              </span>
            </div>
            <div className="nl2-camp-room-actions">
              <button
                type="button"
                className="nl2-mini-btn"
                aria-label="보드 새로고침"
                onClick={() => void loadBoard(activeCode)}
              >
                <RefreshCw size={13} aria-hidden="true" />
              </button>
              {verifiedTeacherPin ? (
                <button
                  type="button"
                  className="nl2-mini-btn is-teacher-on"
                  onClick={() => {
                    setVerifiedTeacherPin('');
                    void loadBoard(activeCode, '');
                    onToast('선생님 관리 모드를 껐어요.');
                  }}
                >
                  <Shield size={13} aria-hidden="true" />
                  <span>선생님 모드 켜짐</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="nl2-mini-btn"
                  onClick={() => {
                    setTeacherError('');
                    setTeacherModalOpen(true);
                  }}
                >
                  <Shield size={13} aria-hidden="true" />
                  <span>선생님 관리</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {boardError && (
        <p className="nl2-inline-error" role="alert">
          {boardError}
        </p>
      )}

      {board && (
        <>
          <div className="nl2-camp-compose-bar">
            <button
              type="button"
              className="nl2-btn-key nl2-btn-compact"
              onClick={() => {
                if (!session) {
                  onToast('먼저 2글자 이상 이름을 정하면 바로 카드를 올릴 수 있어요.');
                  onOpenAccount();
                  return;
                }
                setComposeOpen((prev) => {
                  if (prev) {
                    photoReqGenRef.current += 1;
                    setIdentifyingPhoto(false);
                  }
                  return !prev;
                });
              }}
            >
              <Plus size={17} aria-hidden="true" />
              <span>{composeOpen ? '작성 닫기' : '카드 올리기'}</span>
            </button>

            <div className="nl2-layout-switch" role="group" aria-label="보드 보기 방식">
              <button
                type="button"
                aria-pressed={layout === 'grid'}
                className={layout === 'grid' ? 'is-selected' : ''}
                onClick={() => setLayout('grid')}
              >
                <LayoutGrid size={14} aria-hidden="true" />
                <span>벽면</span>
              </button>
              <button
                type="button"
                aria-pressed={layout === 'stream'}
                className={layout === 'stream' ? 'is-selected' : ''}
                onClick={() => setLayout('stream')}
              >
                <List size={14} aria-hidden="true" />
                <span>시간순</span>
              </button>
              <button
                type="button"
                aria-pressed={layout === 'teams'}
                className={layout === 'teams' ? 'is-selected' : ''}
                onClick={() => setLayout('teams')}
              >
                <Columns3 size={14} aria-hidden="true" />
                <span>모둠별</span>
              </button>
            </div>
          </div>

          {composeOpen && (
            <form ref={composeFormRef} className="nl2-camp-compose-card" onSubmit={(e) => void handleSubmitCard(e)}>
              <div className="nl2-compose-head">
                <h2>새로운 자연 발견 나누기</h2>
                <button
                  type="button"
                  className="nl2-icon-btn"
                  aria-label="작성 창 닫기"
                  onClick={() => {
                    photoReqGenRef.current += 1;
                    setIdentifyingPhoto(false);
                    setComposeOpen(false);
                  }}
                >
                  <X size={18} />
                </button>
              </div>

              <div className="nl2-compose-photo-box">
                <input
                  ref={photoInputRef}
                  hidden
                  type="file"
                  aria-label="캠프 사진 고르기"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => void handleChoosePhoto(e.target.files?.[0])}
                />
                {composePhoto ? (
                  <div className="nl2-compose-preview">
                    <img src={composePhoto} alt="올릴 식물 사진 미리보기" />
                    <button
                      type="button"
                      className="nl2-mini-btn"
                      disabled={identifyingPhoto}
                      onClick={() => photoInputRef.current?.click()}
                    >
                      <Camera size={14} aria-hidden="true" />
                      <span>다른 사진 고르기</span>
                    </button>
                  </div>
                ) : (
                  <div className="nl2-compose-photo-actions">
                    <button
                      type="button"
                      className="nl2-btn-secondary"
                      disabled={identifyingPhoto}
                      onClick={() => photoInputRef.current?.click()}
                    >
                      {identifyingPhoto ? (
                        <LoaderCircle size={16} className="nl2-spin" aria-hidden="true" />
                      ) : (
                        <ImagePlus size={16} aria-hidden="true" />
                      )}
                      <span>{identifyingPhoto ? '식물 이름 추천 중…' : '사진 찍기 / 앨범에서 고르기'}</span>
                    </button>
                    <small>얼굴·개인정보 없는 식물 사진만 사용해요 (위치 정보 자동 제거)</small>
                  </div>
                )}

                {vault.length > 0 && (
                  <div className="nl2-compose-vault-pick">
                    <span>
                      <FolderHeart size={13} aria-hidden="true" /> 내 기록함에서 1탭 가져오기:
                    </span>
                    <div className="nl2-compose-vault-chips">
                      {vault.slice(0, 6).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="nl2-filter-chip"
                          disabled={identifyingPhoto}
                          onClick={() => void handlePickFromVault(item)}
                        >
                          {item.speciesKorean}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="nl2-compose-row">
                <div>
                  <label htmlFor="nl2-compose-team">모둠 선택</label>
                  <select
                    id="nl2-compose-team"
                    value={composeTeam}
                    onChange={(e) => setComposeTeam(e.target.value)}
                  >
                    {teams.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="nl2-compose-mission">오감 미션</label>
                  <select
                    id="nl2-compose-mission"
                    value={composeMission}
                    onChange={(e) => setComposeMission(e.target.value)}
                  >
                    {missions.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.emoji} {m.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="nl2-compose-row">
                <div>
                  <label htmlFor="nl2-compose-species">식물 또는 발견 이름</label>
                  <input
                    id="nl2-compose-species"
                    type="text"
                    maxLength={100}
                    value={composeSpecies}
                    onChange={(e) => setComposeSpecies(e.target.value)}
                    placeholder="예: 단풍나무, 소나무"
                  />
                </div>
                <div>
                  <label htmlFor="nl2-compose-oneword">오늘의 한 단어</label>
                  <input
                    id="nl2-compose-oneword"
                    type="text"
                    maxLength={24}
                    value={composeOneWord}
                    onChange={(e) => setComposeOneWord(e.target.value)}
                    placeholder="예: #일곱별잎"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="nl2-compose-note">왜 찍었나요? 관찰 한 줄 소감</label>
                <textarea
                  id="nl2-compose-note"
                  rows={2}
                  maxLength={240}
                  value={composeNote}
                  onChange={(e) => setComposeNote(e.target.value)}
                  placeholder="잎 모양이나 냄새, 발견한 자리의 느낌을 적어 주세요. (전화번호·먹기 가능 여부 제외)"
                />
              </div>

              {composeError && (
                <p className="nl2-inline-error" role="alert">
                  {composeError}
                </p>
              )}

              <button type="submit" className="nl2-btn-key" disabled={composeBusy || identifyingPhoto}>
                <Sparkles size={16} aria-hidden="true" />
                <span>
                  {composeBusy
                    ? '보관·전송 중…'
                    : isOnline
                      ? '친구들과 나누기'
                      : '오프라인 임시 보관하기'}
                </span>
              </button>
            </form>
          )}

          {!isOnline && (
            <div className="nl2-offline-banner" role="status">
              <WifiOff size={16} aria-hidden="true" />
              <span>
                산·갯벌 음영지역(오프라인)이에요. 카드를 올리면 기기에 안전 보관했다가 전파가 잡히면 자동 업로드해요.
              </span>
            </div>
          )}

          {pendingCards.length > 0 && (
            <section className="nl2-pending-tray" aria-label="오프라인 전송 대기 목록">
              <header className="nl2-pending-head">
                <div className="nl2-pending-title">
                  <CloudUpload size={16} aria-hidden="true" />
                  <strong>전송 대기 {pendingCards.length}장</strong>
                  <span className="nl2-pending-badge">
                    {syncingPending ? '업로드 중…' : isOnline ? '동기화 준비됨' : '오프라인 보관 중'}
                  </span>
                </div>
                <button
                  type="button"
                  className="nl2-mini-btn nl2-quick-mission-btn"
                  disabled={!isOnline || syncingPending}
                  onClick={() => void syncPendingQueue(false, true)}
                >
                  <RefreshCw size={13} className={syncingPending ? 'nl2-spin' : ''} aria-hidden="true" />
                  <span>{syncingPending ? '동기화 중…' : '지금 동기화'}</span>
                </button>
              </header>
              <ul className="nl2-pending-list">
                {pendingCards.map((item) => (
                  <li key={item.id} className="nl2-pending-item">
                    <img
                      src={resolveCampPhotoUrl(item.photo, endpoint)}
                      alt={item.speciesKorean}
                      className="nl2-pending-thumb"
                    />
                    <div className="nl2-pending-meta">
                      <strong>{item.speciesKorean}</strong>
                      <span>
                        {item.teamName} · {missions.find((m) => m.id === item.missionId)?.title || item.missionId}
                      </span>
                      <p>{item.note}</p>
                      {item.lastError && <small>{item.lastError}</small>}
                    </div>
                    <button
                      type="button"
                      className="nl2-mod-btn is-danger"
                      aria-label={`${item.speciesKorean} 대기 카드 취소`}
                      onClick={() => void handleRemovePendingCard(item.id)}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                      <span>취소</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <CampMissionDashboard
            key={board.classCode}
            template={board.template}
            teams={teams}
            missions={missions}
            cards={allCards}
            kidsLargeMode={kidsLargeMode}
            onQuickCompose={handleQuickCompose}
            onFilterCell={handleFilterCell}
          />

          <div className="nl2-camp-filter-block">
            <div className="nl2-camp-presets" role="group" aria-label="모둠 필터">
              <button
                type="button"
                className={`nl2-filter-chip ${selectedTeam === 'all' ? 'is-selected' : ''}`}
                aria-pressed={selectedTeam === 'all'}
                onClick={() => setSelectedTeam('all')}
              >
                전체 모둠 ({allCards.length})
              </button>
              {teams.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`nl2-filter-chip ${selectedTeam === t ? 'is-selected' : ''}`}
                  aria-pressed={selectedTeam === t}
                  onClick={() => setSelectedTeam(t)}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="nl2-camp-presets" role="group" aria-label="오감 미션 필터">
              <button
                type="button"
                className={`nl2-filter-chip ${selectedMission === 'all' ? 'is-selected' : ''}`}
                aria-pressed={selectedMission === 'all'}
                onClick={() => setSelectedMission('all')}
              >
                오감 미션 전체
              </button>
              {missions.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`nl2-filter-chip ${selectedMission === m.id ? 'is-selected' : ''}`}
                  aria-pressed={selectedMission === m.id}
                  onClick={() => setSelectedMission(m.id)}
                >
                  {m.emoji} {m.title} ({missionCounts[m.id] || 0})
                </button>
              ))}
            </div>
          </div>

          <div className="nl2-camp-feed-head">
            <h2>{board.classCode} 실시간 공유 보드</h2>
            <span>총 {filteredCards.length}장의 발견</span>
          </div>

          {loading ? (
            <div className="nl2-guide-loading">
              <LoaderCircle size={18} className="nl2-spin" aria-hidden="true" />
              <span>캠프 보드를 불러오고 있어요…</span>
            </div>
          ) : filteredCards.length === 0 ? (
            <div className="nl2-vault-empty">
              <Sparkles size={32} aria-hidden="true" />
              <h3>아직 조건에 맞는 카드가 없어요</h3>
              <p>위의 카드 올리기 버튼을 눌러 첫 번째 숲·들판 관찰을 친구들과 나누어 보세요.</p>
            </div>
          ) : layout === 'teams' ? (
            <div className="nl2-team-columns">
              {cardsByTeam.map((group) => (
                <section key={group.team} className="nl2-team-group">
                  <header className="nl2-team-group-head">
                    <h3>{group.team}</h3>
                    <span>{group.items.length}건</span>
                  </header>
                  {group.items.length === 0 ? (
                    <p className="nl2-team-empty">아직 올라온 관찰이 없어요.</p>
                  ) : (
                    <div className="nl2-padlet-stream">{group.items.map((c) => renderCard(c))}</div>
                  )}
                </section>
              ))}
            </div>
          ) : (
            <div className={layout === 'grid' ? 'nl2-padlet-grid' : 'nl2-padlet-stream'}>
              {filteredCards.map((c) => renderCard(c))}
            </div>
          )}
        </>
      )}

      {teacherModalOpen && (
        <div className="nl2-sheet-backdrop" onClick={() => !teacherBusy && setTeacherModalOpen(false)}>
          <section
            ref={teacherModalRef}
            className="nl2-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="nl2-teacher-title"
            onClick={(e) => e.stopPropagation()}
          >
            <header>
              <div>
                <h2 id="nl2-teacher-title">선생님 관리 모드</h2>
                <p>핀 고정, 부적절한 글 숨김, 카드 정리를 할 수 있어요.</p>
              </div>
              <button
                type="button"
                className="nl2-icon-btn"
                aria-label="닫기"
                onClick={() => setTeacherModalOpen(false)}
              >
                <X size={18} />
              </button>
            </header>
            <form className="nl2-guest-form" onSubmit={(e) => void handleTeacherLogin(e)}>
              <label htmlFor="nl2-teacher-pin-input">
                선생님 PIN 입력 {board?.demoTeacherPinHint ? `(${board.demoTeacherPinHint})` : ''}
              </label>
              <input
                id="nl2-teacher-pin-input"
                type="password"
                inputMode="numeric"
                maxLength={16}
                value={teacherPinInput}
                onChange={(e) => setTeacherPinInput(e.target.value)}
                placeholder="숫자 PIN 4~8자리"
              />
              {teacherError && (
                <p className="nl2-inline-error" role="alert">
                  {teacherError}
                </p>
              )}
              <button type="submit" className="nl2-btn-key" disabled={teacherBusy}>
                {teacherBusy ? '확인 중…' : '선생님 모드 켜기'}
              </button>
            </form>
          </section>
        </div>
      )}

      <CampCreateRoomModal
        open={createRoomOpen}
        endpoint={endpoint}
        session={session}
        onClose={() => setCreateRoomOpen(false)}
        onRequireAccount={onOpenAccount}
        onCreated={(created, teacherPin) => {
          setBoardData(created);
          setActiveCode(created.board.classCode);
          setClassCodeInput(created.board.classCode);
          setVerifiedTeacherPin(teacherPin);
          setCreateRoomOpen(false);
          setQrOpen(true);
          onToast(`${created.board.classCode} 새 캠프 방을 열었어요! QR 코드로 친구들을 초대해 보세요.`);
        }}
      />

      {board && (
        <>
          <CampPresentationModal
            open={presentOpen}
            board={board}
            cards={presentationDeck}
            missions={missions}
            endpoint={endpoint}
            initialCardId={presentStartCardId}
            onClose={() => setPresentOpen(false)}
          />
          <CampAlbumModal
            open={albumOpen}
            board={board}
            cards={publicCards}
            missions={missions}
            endpoint={endpoint}
            session={session}
            onClose={() => setAlbumOpen(false)}
            onRequireAccount={onOpenAccount}
            onImported={() => loadBoard(activeCode)}
            onToast={onToast}
          />
        </>
      )}

      {qrOpen && (
        <div className="nl2-sheet-backdrop" onClick={() => setQrOpen(false)}>
          <section
            ref={qrModalRef}
            className="nl2-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="nl2-qr-title"
            onClick={(e) => e.stopPropagation()}
          >
            <header>
              <div>
                <h2 id="nl2-qr-title">{activeCode} QR 초대장</h2>
                <p>휴대폰 카메라로 비추면 바로 이 학급 보드로 들어와요.</p>
              </div>
              <button
                type="button"
                className="nl2-icon-btn"
                aria-label="QR 초대 창 닫기"
                onClick={() => setQrOpen(false)}
              >
                <X size={18} />
              </button>
            </header>

            <div className="nl2-qr-card">
              <QRCodeSVG value={shareUrl} size={184} bgColor="#FFFFFF" fgColor="#0B1912" level="M" />
            </div>
            <p className="nl2-qr-code-caption">반 코드: {activeCode}</p>

            <div className="nl2-confirm-actions">
              <button
                type="button"
                className="nl2-btn-secondary"
                onClick={() => {
                  if (!navigator.clipboard?.writeText) {
                    onToast('이 브라우저에서는 자동 복사가 어려워 주소창을 복사해 주세요.');
                    return;
                  }
                  void navigator.clipboard
                    .writeText(shareUrl)
                    .then(() => {
                      setCopiedLink(true);
                      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
                      copiedTimerRef.current = setTimeout(() => setCopiedLink(false), 2000);
                    })
                    .catch(() => {
                      onToast('클립보드 복사를 허용하지 않았어요. 반 코드를 직접 알려주세요.');
                    });
                }}
              >
                {copiedLink ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                <span>{copiedLink ? '주소 복사됨!' : '초대 주소 복사'}</span>
              </button>
              <button type="button" className="nl2-btn-key" onClick={() => setQrOpen(false)}>
                닫기
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
