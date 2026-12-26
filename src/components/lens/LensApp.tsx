'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Camera, FolderHeart, Leaf, Sparkles, User, Users, WifiOff, X } from 'lucide-react';
import {
  LensHttpError,
  deleteVaultObservation,
  fetchLensCapabilities,
  fetchSpeciesGuide,
  listVaultRecords,
  resolveLensEndpoint,
  revokeGuestSession,
  saveVaultObservation,
  updateVaultObservation,
} from '@/lib/lens/client';
import {
  speciesGuideSchema,
  type GuestSession,
  type LensCandidate,
  type LensIdentifyResponse,
  type SpeciesGuide,
  type VaultRecord,
} from '@/lib/lens/contract';
import {
  deleteLocalDemoVault,
  listLocalDemoVault,
  saveLocalDemoVault,
  updateLocalDemoVault,
} from '@/lib/lens/demo-fallback';
import {
  clearSavedGuestSession,
  createClientId,
  hasSeenLensIntro,
  loadSavedGuestSession,
  markLensIntroSeen,
  saveGuestSession,
  type ActiveLensSession,
} from '@/lib/lens/session';
import {
  CURATED_SPECIES_CATALOG,
  HOME_SPOTLIGHT_SCIENTIFIC_NAMES,
  matchExactGuide,
  type CuratedSpeciesGuide,
} from '@/lib/lens/species-catalog';
import { cloudConfig } from '@/lib/cloud/config';
import { getSupabase } from '@/lib/cloud/client';
import AccountSheet from './AccountSheet';
import LensYearbook from './LensYearbook';
import CameraFlow from './CameraFlow';
import { mobilePlantIdentificationReady } from '@/lib/lens/mobile-identification';
import CampPreviewView from './CampPreviewView';
import GuideListView from './GuideListView';
import PlantResultView, { type DraftResult } from './PlantResultView';
import { useModalAccessibility } from './useModalAccessibility';
import VaultImage from './VaultImage';
import VaultView from './VaultView';
import './lens-v2.css';

type Tab = 'home' | 'guides' | 'vault' | 'camp' | 'yearbook';

const base = process.env.NEXT_PUBLIC_BASE_PATH || '';

export default function LensApp() {
  const [endpoint, setEndpoint] = useState<string | null>(null);
  useEffect(() => { setEndpoint(resolveLensEndpoint()); }, []);
  const [tab, setTab] = useState<Tab>('home');
  const [initialCampCode, setInitialCampCode] = useState<string>('NL-KIDS-01');
  const [session, setSession] = useState<ActiveLensSession | null>(null);
  const [vault, setVault] = useState<VaultRecord[]>([]);
  const [vaultLoading, setVaultLoading] = useState(false);
  const [serverOffline, setServerOffline] = useState(false);

  const [capturing, setCapturing] = useState(false);
  const [activeRecord, setActiveRecord] = useState<VaultRecord | null>(null);
  const [draft, setDraft] = useState<DraftResult | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);

  const [accountOpen, setAccountOpen] = useState(false);
  const [pendingSaveAfterAuth, setPendingSaveAfterAuth] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState('');
  const [introSeen, setIntroSeen] = useState(true);

  const sessionGenRef = useRef(0);
  const draftIdRef = useRef<string | null>(null);
  const saveLockRef = useRef(false);
  const captureGenRef = useRef(0);
  const deleteModalRef = useRef<HTMLElement>(null);

  draftIdRef.current = draft?.draftId ?? null;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useModalAccessibility(
    Boolean(deleteTarget),
    deleteModalRef,
    () => {
      if (!deleting) setDeleteTarget(null);
    },
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3400);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (
      'serviceWorker' in navigator &&
      process.env.NODE_ENV === 'production' &&
      process.env.NEXT_PUBLIC_NATIVE_SHELL !== 'true'
    ) {
      void navigator.serviceWorker.register(`${base}/sw.js`).catch(() => {});
    }
    if (!endpoint) {
      setServerOffline(false);
      return;
    }
    void fetchLensCapabilities(endpoint)
      .then(() => setServerOffline(false))
      .catch(() => setServerOffline(true));
  }, [endpoint]);

  const reloadVault = useCallback(
    async (active: ActiveLensSession | null, gen?: number) => {
      if (!active) {
        if (gen === undefined || sessionGenRef.current === gen) setVault([]);
        return;
      }
      setVaultLoading(true);
      try {
        const items = endpoint
          ? await listVaultRecords(endpoint, active.token)
          : await listLocalDemoVault(active.ownerId);
        if (gen !== undefined && sessionGenRef.current !== gen) return;
        setVault(items);
        setServerOffline(false);
      } catch (e) {
        if (gen !== undefined && sessionGenRef.current !== gen) return;
        if (e instanceof LensHttpError && e.status === 401) {
          clearSavedGuestSession();
          setSession(null);
          setVault([]);
          showToast('계정 연결이 만료되었어요. 이름을 다시 연결해 주세요.');
        } else {
          showToast(e instanceof Error ? e.message : '보관함을 불러오지 못했어요.');
        }
      } finally {
        if (gen === undefined || sessionGenRef.current === gen) setVaultLoading(false);
      }
    },
    [endpoint, showToast],
  );

  const syncSessionAndVault = useCallback(async (): Promise<{ active: ActiveLensSession | null; gen: number }> => {
    const gen = ++sessionGenRef.current;
    setIntroSeen(hasSeenLensIntro());

    const savedGuest = loadSavedGuestSession();
    if (savedGuest) {
      const next: ActiveLensSession = {
        mode: 'guest-name',
        ownerId: savedGuest.ownerId,
        displayName: savedGuest.displayName,
        token: savedGuest.token,
        claimCode: savedGuest.claimCode,
      };
      if (sessionGenRef.current === gen) setSession(next);
      return { active: next, gen };
    }

    if (cloudConfig.enabled) {
      try {
        const supabase = await getSupabase();
        const { data } = await supabase.auth.getSession();
        if (sessionGenRef.current !== gen) return { active: null, gen };
        const userSession = data.session;
        if (userSession && !userSession.user.is_anonymous) {
          const next: ActiveLensSession = {
            mode: 'supabase',
            ownerId: userSession.user.id,
            displayName: userSession.user.email?.split('@')[0] || '회원',
            token: userSession.access_token,
          };
          setSession(next);
          return { active: next, gen };
        }
      } catch {
        // Cloud auth unavailable offline.
      }
    }
    if (sessionGenRef.current === gen) setSession(null);
    return { active: null, gen };
  }, []);

  useEffect(() => {
    void syncSessionAndVault().then(({ active, gen }) => reloadVault(active, gen));
  }, [syncSessionAndVault, reloadVault]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const reqTab = params.get('tab');
    const reqCamp = params.get('camp');
    if (reqCamp) {
      setInitialCampCode(reqCamp);
    }
    if (reqTab === 'camp' || reqTab === 'guides' || reqTab === 'vault' || reqTab === 'home' || reqTab === 'yearbook') {
      setTab(reqTab);
    }
  }, []);

  async function persistDraftWithSession(targetDraft: DraftResult, active: ActiveLensSession) {
    if (targetDraft.readOnlyGuide) throw new Error('도감 예시는 촬영 후 저장할 수 있어요.');
    if (saveLockRef.current) return;
    saveLockRef.current = true;
    const expectedSessionGen = sessionGenRef.current;
    try {
      const chosen = targetDraft.candidates[targetDraft.selectedIndex] ?? targetDraft.candidates[0];
      const guide = chosen ? matchExactGuide(chosen.scientificName, targetDraft.guide) : null;

      const payload = {
        id: targetDraft.draftId,
        photo: targetDraft.photoDataUrl,
        speciesKorean:
          guide?.koreanName ||
          chosen?.commonName ||
          chosen?.scientificName ||
          '관찰 식물',
        scientificName:
          chosen?.scientificName || 'Plantae',
        confidence: chosen?.score ?? 0.5,
        candidates: targetDraft.candidates,
        guide,
        notes: '',
      };
      const saved = endpoint
        ? await saveVaultObservation(endpoint, active.token, payload)
        : await saveLocalDemoVault(active.ownerId, payload);

      if (expectedSessionGen !== sessionGenRef.current) return;
      setVault((prev) => [saved, ...prev.filter((item) => item.id !== saved.id)]);
      if (draftIdRef.current === targetDraft.draftId) {
        setDraft(null);
        setActiveRecord(saved);
      }
      showToast(`${active.displayName} 님의 ${endpoint ? '서버' : '이 브라우저'} 보관함에 저장했어요.`);
    } finally {
      saveLockRef.current = false;
    }
  }

  async function handleIdentified(payload: { photoDataUrl: string; result: LensIdentifyResponse }) {
    const expectedCaptureGen = captureGenRef.current;
    const draftId = createClientId();
    const chosen = payload.result.candidates[0];
    if (!chosen) return;
    const guide = matchExactGuide(chosen.scientificName, payload.result.guide) ??
      matchExactGuide(chosen.scientificName, await fetchSpeciesGuide(null, chosen.scientificName));
    if (expectedCaptureGen !== captureGenRef.current) return;

    const nextDraft: DraftResult = {
      draftId,
      photoDataUrl: payload.photoDataUrl,
      candidates: payload.result.candidates,
      selectedIndex: 0,
      guide,
      identificationReview: payload.result.provider === 'plantnet' ? 'candidate' : 'sample',
      readOnlyGuide: payload.result.provider === 'local-demo',
    };

    // Identification proposes candidates; only an explicit save creates a record.
    setActiveRecord(null);
    setDraft(nextDraft);
    draftIdRef.current = draftId;
    setCapturing(false);
  }

  async function handleGuestCreated(guest: GuestSession) {
    const gen = ++sessionGenRef.current;
    saveGuestSession(guest);
    const next: ActiveLensSession = {
      mode: 'guest-name',
      ownerId: guest.ownerId,
      displayName: guest.displayName,
      token: guest.token,
      claimCode: guest.claimCode,
    };
    setSession(next);
    setAccountOpen(false);

    if (pendingSaveAfterAuth && draft && draftIdRef.current === draft.draftId && !draft.readOnlyGuide) {
      setPendingSaveAfterAuth(false);
      setSavingDraft(true);
      try {
        await persistDraftWithSession(draft, next);
      } catch (e) {
        showToast(e instanceof Error ? e.message : '사진을 보관함에 저장하지 못했어요.');
      } finally {
        setSavingDraft(false);
      }
      return;
    }

    showToast(`${guest.displayName} 님의 ${endpoint ? '서버' : '이 브라우저'} 보관함이 열렸어요.`);
    void reloadVault(next, gen);
  }

  async function handleSupabaseAuthenticated() {
    // Login may complete after the sheet closes. Never turn that callback into a photo upload.
    setPendingSaveAfterAuth(false);
    clearSavedGuestSession();
    const { active, gen } = await syncSessionAndVault();
    await reloadVault(active, gen);
  }

  function handleSignOut() {
    ++sessionGenRef.current;
    if (session?.mode === 'guest-name' && endpoint) {
      void revokeGuestSession(endpoint, session.token).catch(() => {});
    }
    clearSavedGuestSession();
    if (cloudConfig.enabled) {
      void getSupabase().then((c) => c.auth.signOut()).catch(() => {});
    }
    setSession(null);
    setVault([]);
    setActiveRecord(null);
    setAccountOpen(false);
    showToast('계정 연결을 해제했어요.');
  }

  async function handleUpdateRecord(
    id: string,
    notes: string,
    candidate?: LensCandidate,
    guide?: SpeciesGuide | null,
  ) {
    if (!session) throw new Error('로그인이 필요해요.');
    try {
      const exactGuide = candidate ? matchExactGuide(candidate.scientificName, guide) : guide;
      const patch = {
        notes,
        ...(candidate
          ? {
              speciesKorean:
                exactGuide?.koreanName ||
                candidate.commonName ||
                candidate.scientificName,
              scientificName: candidate.scientificName,
              confidence: candidate.score,
            }
          : {}),
        ...(exactGuide ? { guide: exactGuide } : {}),
      };
      const updated = endpoint
        ? await updateVaultObservation(endpoint, session.token, id, patch)
        : await updateLocalDemoVault(session.ownerId, id, candidate ? { ...patch, guide: exactGuide ?? null } : patch);
      setVault((prev) =>
        [updated, ...prev.filter((item) => item.id !== updated.id)].sort((a, b) =>
          b.updatedAt.localeCompare(a.updatedAt),
        ),
      );
      setActiveRecord((current) => (current?.id === updated.id ? updated : current));
      showToast('기록을 업데이트했어요.');
    } catch (e) {
      if (e instanceof LensHttpError && e.status === 404) {
        setActiveRecord(null);
        void reloadVault(session);
      }
      throw e;
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || !session || deleting) return;
    setDeleting(true);
    try {
      if (endpoint) {
        await deleteVaultObservation(endpoint, session.token, deleteTarget.id);
      } else {
        await deleteLocalDemoVault(session.ownerId, deleteTarget.id);
      }
      setVault((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      if (activeRecord?.id === deleteTarget.id) {
        setActiveRecord(null);
        setTab('vault');
      }
      setDeleteTarget(null);
      showToast(endpoint ? '서버에서 기록을 완전히 삭제했어요.' : '이 브라우저 보관함에서 기록을 삭제했어요.');
    } catch (e) {
      if (e instanceof LensHttpError && e.status === 404) {
        setVault((prev) => prev.filter((item) => item.id !== deleteTarget.id));
        if (activeRecord?.id === deleteTarget.id) {
          setActiveRecord(null);
          setTab('vault');
        }
        setDeleteTarget(null);
      }
      showToast(e instanceof Error ? e.message : '삭제하지 못했어요.');
    } finally {
      setDeleting(false);
    }
  }

  function openCuratedPlant(plant: CuratedSpeciesGuide) {
    const { aliases: _aliases, ...rest } = plant;
    const guide = speciesGuideSchema.parse(rest);
    setActiveRecord(null);
    setDraft({
      draftId: `guide-${plant.scientificName}`,
      photoDataUrl: plant.imagePath ? `${base}${plant.imagePath}` : '',
      candidates: [{ scientificName: guide.scientificName, commonName: guide.koreanName, score: 1 }],
      selectedIndex: 0,
      guide,
      readOnlyGuide: true,
    });
  }

  const spotlightPlants = CURATED_SPECIES_CATALOG.filter((item) =>
    (HOME_SPOTLIGHT_SCIENTIFIC_NAMES as readonly string[]).includes(item.scientificName),
  );

  const showingResult = Boolean(activeRecord || draft);
  const fullScreenMode = capturing || showingResult;

  if (tab === 'yearbook' && !fullScreenMode) {
    return <LensYearbook onExit={() => setTab('home')} />;
  }

  return (
    <div className="nl2-root">
      <a href="#main" className="nl2-skip-link">
        본문으로 바로가기
      </a>
      <aside className="nl2-desktop-guide" aria-label="데스크톱 안내">
        <div className="nl2-brand-mark">
          <Leaf size={22} aria-hidden="true" />
          <span>nature lens · newleaf</span>
        </div>
        <h2>사진 한 장으로 시작하는 숲의 깊이</h2>
        <p>
          사진을 고르고 전송에 동의하면 식물 이름 후보와 생태 도감을 확인할 수 있어요.
        </p>
        <div className="nl2-desktop-meta">
          <span>사단법인 뉴리프 키 컬러 적용</span>
          <a href={`${base}/`}>출판 작업실 · 기록집 열기</a>
          <a href={`${base}/board/`}>내 관찰 보드 보기</a>
          <a href={`${base}/mobile/`}>기존 관찰실 보기</a>
        </div>
      </aside>

      <div className="nl2-shell">
        {!fullScreenMode && (
          <header className="nl2-header">
            <a className="nl2-brand" href={`${base}/lens/`}>
              <span className="nl2-brand-dot" aria-hidden="true">
                <Leaf size={17} />
              </span>
              <span>nature lens</span>
            </a>

            <button
              type="button"
              className="nl2-profile-chip"
              aria-label="계정 및 이름 설정"
              onClick={() => {
                setPendingSaveAfterAuth(false);
                setAccountOpen(true);
              }}
            >
              <User size={15} aria-hidden="true" />
              <span>{session ? session.displayName : '시작하기'}</span>
            </button>
          </header>
        )}

        <main id="main" className={`nl2-main ${fullScreenMode ? 'is-fullscreen' : ''}`} tabIndex={-1}>
          {!mobilePlantIdentificationReady && !fullScreenMode ? (
            <div className="nl2-offline-bar" role="status">
              <Sparkles size={15} aria-hidden="true" />
              <span>샘플 사진 체험판 · 실제 사진 식별은 연결되지 않았어요.</span>
            </div>
          ) : serverOffline && !fullScreenMode ? (
            <div className="nl2-offline-bar" role="status">
              <WifiOff size={15} aria-hidden="true" />
              <span>식별 서버 연결이 잠시 꺼져 있어요. {CURATED_SPECIES_CATALOG.length}종 식물 도감은 바로 볼 수 있어요.</span>
            </div>
          ) : null}

          {capturing ? (
            <CameraFlow
              introSeen={introSeen}
              onDismissIntro={() => {
                markLensIntroSeen();
                setIntroSeen(true);
              }}
              onClose={() => {
                captureGenRef.current += 1;
                setCapturing(false);
              }}
              onIdentified={(payload) => void handleIdentified(payload)}
            />
          ) : showingResult ? (
            <PlantResultView
              endpoint={endpoint}
              session={session}
              record={activeRecord}
              draft={draft}
              saving={savingDraft}
              onBack={() => {
                setActiveRecord(null);
                setDraft(null);
              }}
              onStartCapture={() => {
                setActiveRecord(null);
                setDraft(null);
                setCapturing(true);
              }}
              onDraftChange={({ selectedIndex, guide }) => {
                setDraft((prev) => (prev ? { ...prev, selectedIndex, guide } : prev));
              }}
              onRequestSaveDraft={() => {
                if (savingDraft || saveLockRef.current) return;
                if (session && draft) {
                  setSavingDraft(true);
                  void persistDraftWithSession(draft, session)
                    .catch((e) => showToast(e instanceof Error ? e.message : '저장 실패'))
                    .finally(() => setSavingDraft(false));
                } else {
                  setPendingSaveAfterAuth(true);
                  setAccountOpen(true);
                }
              }}
              onUpdateNotes={handleUpdateRecord}
              onRequestDelete={(id, label) => setDeleteTarget({ id, label })}
            />
          ) : tab === 'guides' ? (
            <GuideListView onSelectSpecies={openCuratedPlant} />
          ) : tab === 'vault' ? (
            <VaultView
              endpoint={endpoint}
              session={session}
              records={vault}
              loading={vaultLoading}
              onOpenAccount={() => {
                setPendingSaveAfterAuth(false);
                setAccountOpen(true);
              }}
              onOpenCapture={() => setCapturing(true)}
              onOpenRecord={(record) => {
                setDraft(null);
                setActiveRecord(record);
              }}
              onRequestDelete={(id, label) => setDeleteTarget({ id, label })}
            />
          ) : tab === 'camp' ? (
            <CampPreviewView
              endpoint={endpoint}
              session={session}
              vault={vault}
              initialClassCode={initialCampCode}
              onOpenAccount={() => {
                setPendingSaveAfterAuth(false);
                setAccountOpen(true);
              }}
              onToast={showToast}
            />
          ) : (
            <div className="nl2-home">
              <section className="nl2-hero">
                <h1>
                  찍기만 하면
                  <br />
                  식물이 말을 걸어요
                </h1>
                <p>복잡한 설정은 빼고, 이름 찾기부터 심층 생태 도감·내 기록 보관까지 한 번에.</p>
                <button type="button" className="nl2-btn-key nl2-hero-cta" onClick={() => setCapturing(true)}>
                  <Camera size={20} aria-hidden="true" /> 사진 찍고 바로 알아보기
                </button>
              </section>

              {!session && (
                <section className="nl2-quick-id-strip" aria-label="개인 보관함 시작 안내">
                  <div>
                    <strong>나만의 식물 기록함 시작</strong>
                    <span>별명을 정하면 새로 찍은 사진이 {endpoint ? '서버' : '이 브라우저'}에 자동으로 저장돼요.</span>
                  </div>
                  <button
                    type="button"
                    className="nl2-btn-secondary"
                    onClick={() => {
                      setPendingSaveAfterAuth(false);
                      setAccountOpen(true);
                    }}
                  >
                    <Sparkles size={15} aria-hidden="true" /> 이름 정하기
                  </button>
                </section>
              )}

              {vault.length > 0 && (
                <section className="nl2-home-section" aria-labelledby="nl2-recent-heading">
                  <div className="nl2-section-head">
                    <h2 id="nl2-recent-heading">최근 내 기록</h2>
                    <button type="button" className="nl2-link-btn" onClick={() => setTab('vault')}>
                      전체 {vault.length}건
                    </button>
                  </div>
                  <div className="nl2-recent-row">
                    {vault.slice(0, 4).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="nl2-recent-card"
                        onClick={() => {
                          setDraft(null);
                          setActiveRecord(item);
                        }}
                      >
                        <VaultImage
                          src={item.photoUrl}
                          alt={item.speciesKorean}
                          endpoint={endpoint}
                          token={session?.token}
                        />
                        <strong>{item.speciesKorean}</strong>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              <section className="nl2-home-section nl2-yearbook-entry" aria-labelledby="nl2-yearbook-heading">
                <div className="nl2-section-head">
                  <h2 id="nl2-yearbook-heading">한 해 도감</h2>
                  <button type="button" className="nl2-link-btn" onClick={() => setTab('yearbook')}>
                    열기
                  </button>
                </div>
                <p>한 주에 한 장, 같은 나무를 다시 찍어 사계절을 엮어요. 사진은 이 브라우저에 먼저 저장돼요.</p>
              </section>

              <section className="nl2-home-section" aria-labelledby="nl2-explore-heading">
                <div className="nl2-section-head">
                  <h2 id="nl2-explore-heading">깊이 보는 한국 식물 도감</h2>
                  <button type="button" className="nl2-link-btn" onClick={() => setTab('guides')}>
                    전체 {CURATED_SPECIES_CATALOG.length}종 보기
                  </button>
                </div>
                <div className="nl2-spotlight-grid">
                  {spotlightPlants.map((plant) => (
                    <button
                      key={plant.scientificName}
                      type="button"
                      className="nl2-spotlight-card"
                      onClick={() => openCuratedPlant(plant)}
                    >
                      {plant.imagePath && (
                        <div className="nl2-spotlight-thumb">
                          <img
                            src={`${base}${plant.imagePath}`}
                            alt={plant.koreanName}
                            loading="lazy"
                            decoding="async"
                          />
                        </div>
                      )}
                      <div className="nl2-spotlight-body">
                        <span className="nl2-spotlight-family">{plant.familyKorean}</span>
                        <strong>{plant.koreanName}</strong>
                        <em>{plant.scientificName}</em>
                        <p>{plant.tagline}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              <footer className="nl2-public-links" aria-label="뉴리프와 네이처렌즈 공유">
                <a className="nl2-link-btn" href="https://newleaf.or.kr/">뉴리프 공식 홈페이지 ↗</a>
                <button type="button" className="nl2-link-btn" onClick={async () => {
                  try {
                    await navigator.clipboard.writeText('https://nature-lens-mvp.pages.dev/lens/');
                    showToast('공개 링크를 복사했어요. 개인 기록은 공유되지 않아요.');
                  } catch {
                    showToast('복사가 안 되면 주소창의 공개 링크를 복사해 주세요.');
                  }
                }}>공개 링크 복사</button>
              </footer>
            </div>
          )}
        </main>

        {!fullScreenMode && (
          <nav className="nl2-dock" aria-label="주요 메뉴">
            <button
              type="button"
              className={tab === 'home' ? 'is-active' : ''}
              aria-current={tab === 'home' ? 'page' : undefined}
              onClick={() => setTab('home')}
            >
              <Leaf size={20} aria-hidden="true" />
              <span>홈</span>
            </button>

            <button
              type="button"
              className={tab === 'guides' ? 'is-active' : ''}
              aria-current={tab === 'guides' ? 'page' : undefined}
              onClick={() => setTab('guides')}
            >
              <BookOpen size={20} aria-hidden="true" />
              <span>도감</span>
            </button>

            <button
              type="button"
              className="nl2-dock-shutter"
              aria-label="식물 사진 촬영하기"
              onClick={() => setCapturing(true)}
            >
              <span>
                <Camera size={24} aria-hidden="true" />
              </span>
            </button>

            <button
              type="button"
              className={tab === 'vault' ? 'is-active' : ''}
              aria-current={tab === 'vault' ? 'page' : undefined}
              onClick={() => setTab('vault')}
            >
              <FolderHeart size={20} aria-hidden="true" />
              <span>내 기록</span>
            </button>

            <button
              type="button"
              className={tab === 'camp' ? 'is-active' : ''}
              aria-current={tab === 'camp' ? 'page' : undefined}
              aria-label="뉴리프 자연캠프"
              onClick={() => setTab('camp')}
            >
              <Users size={20} aria-hidden="true" />
              <span>자연캠프</span>
            </button>
          </nav>
        )}

        <AccountSheet
          open={accountOpen}
          onClose={() => {
            setPendingSaveAfterAuth(false);
            setAccountOpen(false);
          }}
          endpoint={endpoint}
          session={session}
          vaultCount={vault.length}
          pendingSavePrompt={pendingSaveAfterAuth}
          onGuestCreated={(g) => void handleGuestCreated(g)}
          onSupabaseAuthenticated={() => void handleSupabaseAuthenticated()}
          onSignOut={handleSignOut}
        />

        {deleteTarget && (
          <div className="nl2-sheet-backdrop" onClick={() => !deleting && setDeleteTarget(null)}>
            <section
              ref={deleteModalRef}
              className="nl2-confirm-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="nl2-delete-title"
              onClick={(e) => e.stopPropagation()}
            >
              <header>
                <h2 id="nl2-delete-title">{endpoint ? '서버' : '이 브라우저'}에서 기록을 삭제할까요?</h2>
                <button
                  type="button"
                  className="nl2-icon-btn"
                  aria-label="삭제 취소"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                >
                  <X size={18} />
                </button>
              </header>
              <p>
                <strong>{deleteTarget.label}</strong> 사진과 메모가 {endpoint ? '비공개 서버 보관함' : '이 브라우저 보관함'}에서 영구 삭제돼요.
              </p>
              <div className="nl2-confirm-actions">
                <button
                  type="button"
                  className="nl2-btn-secondary"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                >
                  유지하기
                </button>
                <button
                  type="button"
                  className="nl2-btn-danger"
                  disabled={deleting}
                  onClick={() => void confirmDelete()}
                >
                  {deleting ? '삭제 중…' : '영구 삭제'}
                </button>
              </div>
            </section>
          </div>
        )}

        {toast && (
          <div className="nl2-toast" role="status" aria-live="polite">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
