'use client';

import { useEffect, useRef, useState } from 'react';
import { Aperture, Camera, Clock, ImagePlus, LoaderCircle, MapPin, Smile, Sparkles, Users, X } from 'lucide-react';
import { browserStore, readStartConsent, saveStartConsent, transmissionFromStart, type StartConsent, type StartConsentWho } from '@/lib/consent/start';
import { saveLocationConsent } from '@/lib/location-consent';
import { preparePhoto } from '@/lib/image';
import { identifyWithMobilePlantService, mobilePlantIdentificationReady } from '@/lib/lens/mobile-identification';
import { wakeIdentificationServer, withWakeRetry } from '@/lib/lens/identify-retry';
import type { LensIdentifyResponse } from '@/lib/lens/contract';
import { identifyPlantPhotoLocalDemo } from '@/lib/lens/demo-fallback';

type Props = {
  introSeen: boolean;
  onDismissIntro: () => void;
  onClose: () => void;
  onIdentified: (payload: { photoDataUrl: string; result: LensIdentifyResponse }) => void;
};

const base = process.env.NEXT_PUBLIC_BASE_PATH || '';

const QUICK_SAMPLES = [
  { label: '단풍나무 샘플', hint: 'maple', assetPath: '/lens-plants/maple.jpg' },
  { label: '민들레 샘플', hint: 'dandelion', assetPath: '/lens-plants/dandelion.jpg' },
  { label: '몬스테라 샘플', hint: 'monstera', assetPath: '/lens-plants/monstera.jpg' },
] as const;

export default function CameraFlow({
  introSeen,
  onDismissIntro,
  onClose,
  onIdentified,
}: Props) {
  const albumRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const lockRef = useRef(false);
  const [liveStream, setLiveStream] = useState<MediaStream | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState('');
  const [error, setError] = useState('');
  const [waking, setWaking] = useState(false);
  const [wakeUntil, setWakeUntil] = useState(0);
  const [wakeRetry, setWakeRetry] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!waking) return;
    const tick = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(tick);
  }, [waking]);
  const wakeSeconds = Math.max(0, Math.ceil((wakeUntil - now) / 1000));
  // One consent at first use, then identification stays on (src/lib/consent/start.ts).
  const [startConsent, setStartConsent] = useState<StartConsent | null>(null);
  useEffect(() => { setStartConsent(readStartConsent(browserStore())); }, []);
  const attemptRef = useRef<AbortController | null>(null);
  useEffect(() => () => attemptRef.current?.abort(), []);

  function queuePhoto(photo: string) {
    setPreviewPhoto(photo);
    if (mobilePlantIdentificationReady) wakeIdentificationServer();
    setError('');
  }
  const [cameraPermissionDenied, setCameraPermissionDenied] = useState(false);
  const hasPreview = Boolean(previewPhoto);

  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    let pending = false;
    let generation = 0;

    function stopStream() {
      generation++;
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      if (active) {
        setLiveStream(null);
        setCameraReady(false);
      }
    }

    function startCamera() {
      if (!active || hasPreview || pending || stream || document.visibilityState === 'hidden') return;
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraReady(false);
        return;
      }
      pending = true;
      const requestGeneration = generation;
      void navigator.mediaDevices
        .getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
        .then((media) => {
          if (!active || generation !== requestGeneration || document.visibilityState === 'hidden') {
            media.getTracks().forEach((t) => t.stop());
            return;
          }
          stream = media;
          setLiveStream(media);
          setCameraReady(true);
          setCameraPermissionDenied(false);
        })
        .catch((err) => {
          if (!active || generation !== requestGeneration) return;
          setCameraReady(false);
          if (err && typeof err === 'object' && 'name' in err && err.name === 'NotAllowedError') {
            setCameraPermissionDenied(true);
          }
        })
        .finally(() => {
          pending = false;
          // If a permission request crossed a hidden/visible transition, retry only when visible.
          if (generation !== requestGeneration) startCamera();
        });
    }

    if (hasPreview) stopStream();
    else startCamera();
    const onVis = () => {
      if (document.visibilityState === 'hidden') stopStream();
      else startCamera();
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVis);
      stopStream();
    };
  }, [hasPreview]);

  useEffect(() => {
    if (videoRef.current && liveStream && !previewPhoto) {
      videoRef.current.srcObject = liveStream;
    }
  }, [liveStream, previewPhoto]);

  function startAndFind(who: StartConsentWho) {
    const store = browserStore();
    const record = saveStartConsent(store, who);
    saveLocationConsent(store, who, record.at);
    setStartConsent(record);
    void submitPhoto(record);
  }

  async function submitPhoto(record: StartConsent | null = startConsent) {
    if (!previewPhoto || !record || !mobilePlantIdentificationReady || lockRef.current) return;
    lockRef.current = true;
    const attempt = new AbortController();
    attemptRef.current = attempt;
    setScanning(true);
    setError('');
    try {
      const photo = previewPhoto;
      const result = await withWakeRetry(
        () => identifyWithMobilePlantService(photo, attempt.signal, transmissionFromStart(record)),
        attempt.signal,
        (retry, waitMs) => {
          setWakeRetry(retry);
          setWakeUntil(Date.now() + waitMs);
          setNow(Date.now());
          setWaking(true);
        },
      );
      if (attempt.signal.aborted) return;
      if (result.state !== 'candidates') {
        setError('뚜렷한 후보를 찾지 못했어요. 잎이나 꽃이 선명한 다른 각도의 사진으로 다시 확인해 주세요.');
        return;
      }
      onDismissIntro();
      onIdentified({ photoDataUrl: previewPhoto, result });
    } catch (e) {
      if (!attempt.signal.aborted) {
        if ((e instanceof DOMException && e.name === 'TimeoutError') || (e instanceof Error && e.name === 'SlowServerError')) {
          setError('연결 시간이 초과됐어요. 사진은 그대로 두었으니 잠시 후 다시 시도해 주세요.');
        } else {
          setError(e instanceof Error && !(e instanceof TypeError) ? e.message : '식별 서버가 아직 응답하지 않아요. 사진은 그대로 두었으니 잠시 뒤 다시 눌러 주세요.');
        }
      }
    } finally {
      lockRef.current = false;
      setWaking(false);
      if (!attempt.signal.aborted) setScanning(false);
    }
  }

  async function handleFileChange(file?: File) {
    if (!file || lockRef.current) return;
    lockRef.current = true;
    setError('');
    try {
      const cleanedDataUrl = await preparePhoto(file);
      queuePhoto(cleanedDataUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : '사진을 읽지 못했어요. 다른 사진을 골라 주세요.');
    } finally {
      lockRef.current = false;
      if (albumRef.current) albumRef.current.value = '';
      if (cameraRef.current) cameraRef.current.value = '';
    }
  }

  async function captureLiveFrame() {
    const video = videoRef.current;
    if (!cameraReady || !video || !video.videoWidth || !video.videoHeight) {
      cameraRef.current?.click();
      return;
    }
    if (lockRef.current) return;
    lockRef.current = true;
    try {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
      queuePhoto(dataUrl);
    } finally {
      lockRef.current = false;
    }
  }

  async function handleQuickSample(sample: (typeof QUICK_SAMPLES)[number]) {
    if (lockRef.current) return;
    lockRef.current = true;
    setError('');
    try {
      const response = await fetch(`${base}${sample.assetPath}`);
      if (!response.ok) throw new Error('샘플 사진을 불러오지 못했어요.');
      const blob = await response.blob();
      const file = new File([blob], `${sample.hint}.jpg`, { type: 'image/jpeg' });
      const cleanedDataUrl = await preparePhoto(file);
      if (mobilePlantIdentificationReady) queuePhoto(cleanedDataUrl);
      else onIdentified({ photoDataUrl: cleanedDataUrl, result: identifyPlantPhotoLocalDemo(cleanedDataUrl, sample.hint) });
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      const isRawFetchError = !msg || /fetch|network|load failed|aborted/i.test(msg);
      setError(isRawFetchError ? '샘플 사진을 불러오지 못했어요.' : msg);
    } finally {
      lockRef.current = false;
    }
  }

  return (
    <section className="nl2-camera" aria-label="식물 바로 촬영 및 식별">
      <header className="nl2-camera-top">
        <button
          type="button"
          className="nl2-icon-btn"
          aria-label="촬영 화면 닫기"
          onClick={() => {
            attemptRef.current?.abort();
            onClose();
          }}
        >
          <X size={22} />
        </button>
        <span>식물 바로 알아보기</span>
        <span className="nl2-camera-spacer" aria-hidden="true" />
      </header>

      {!introSeen && (
        <div className="nl2-intro-banner" role="note">
          <span>사람·개인정보가 없는 식물 사진만 사용해요. 위치 정보(EXIF)는 자동 제거됩니다.</span>
          <button type="button" onClick={onDismissIntro} aria-label="안내 닫기">
            확인
          </button>
        </div>
      )}

      <div className="nl2-viewfinder">
        {previewPhoto ? (
          <img className="nl2-viewfinder-media" src={previewPhoto} alt="확인할 식물 사진" />
        ) : cameraReady ? (
          <video ref={videoRef} className="nl2-viewfinder-media" autoPlay playsInline muted />
        ) : (
          <div className="nl2-viewfinder-idle">
            <Camera size={38} strokeWidth={1.5} aria-hidden="true" />
            <h1>식물을 화면 중앙에<br />맞춰 주세요</h1>
            <p>
              {cameraPermissionDenied
                ? '카메라 권한이 꺼져 있어도 아래 앨범이나 샘플로 바로 알아볼 수 있어요.'
                : '사진을 고른 뒤 전송에 동의하면 이름 후보와 도감을 보여 드려요.'}
            </p>
          </div>
        )}

        <div className="nl2-reticle" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>

        {scanning && (
          <div className="nl2-scan-overlay" role="status" aria-live="polite">
            <div className="nl2-scan-beam" aria-hidden="true" />
            <div className="nl2-scan-pill">
              <LoaderCircle size={18} className="nl2-spin" aria-hidden="true" />
              <span>{waking
                ? (wakeSeconds > 0 ? `식별 서버를 깨우는 중이에요 · ${wakeRetry === 0 ? `약 ${wakeSeconds}초` : `${wakeSeconds}초 뒤 다시 시도`}` : '식별 서버를 깨우는 중이에요 · 다시 시도하는 중')
                : '잎과 꽃 특징을 읽고 있어요…'}</span>
            </div>
          </div>
        )}
      </div>

      {error && (
        <p className="nl2-camera-error" role="alert">
          {error}
        </p>
      )}

      {previewPhoto && (
        <fieldset className="nl2-identify-consent" disabled={scanning}>
          <legend className="nl2-sr-only">이 사진의 식물 찾기</legend>
          {mobilePlantIdentificationReady ? (
            startConsent ? (
              <button type="button" className="nl2-btn-key" disabled={scanning} onClick={() => void submitPhoto()}>식물 이름 후보 찾기</button>
            ) : (
              <div className="nl2-start-consent">
                <ul aria-label="처음 한 번만 확인해요">
                  <li><Sparkles size={18} aria-hidden="true" /><span>사진을 보내 이름을 찾아요</span></li>
                  <li><Users size={18} aria-hidden="true" /><span>남긴 기록은 뉴리프에서 함께 봐요</span></li>
                  <li><Smile size={18} aria-hidden="true" /><span>사람 얼굴은 찍지 않아요</span></li>
                  <li><MapPin size={18} aria-hidden="true" /><span>위치는 같은 나무 찾기에만 쓰고 보호종은 빼요</span></li>
                </ul>
                <button type="button" className="nl2-btn-key" disabled={scanning} onClick={() => startAndFind('self')}>시작하고 식물 찾기 · 만 14세 이상</button>
                <button type="button" className="nl2-btn-secondary" disabled={scanning} onClick={() => startAndFind('guardian')}>만 14세 미만 · 보호자와 함께 시작</button>
              </div>
            )
          ) : <p role="status">이 주소에서는 실제 사진 식별이 연결되지 않았어요. 아래 샘플만 체험할 수 있어요. <a href="https://nature-lens-mvp.pages.dev/mobile/">실제 식별이 연결된 모바일판 열기</a></p>}
          {mobilePlantIdentificationReady && (
            <p className="nl2-wake-note">
              <Clock size={14} aria-hidden="true" />
              <span>시험 기간 무료 서버라 15분 넘게 쉬면 첫 식별에 1분쯤 걸려요.</span>
            </p>
          )}
        </fieldset>
      )}

      <input
        ref={albumRef}
        hidden
        type="file"
        aria-label="앨범에서 사진 고르기"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => void handleFileChange(e.target.files?.[0])}
      />
      <input
        ref={cameraRef}
        hidden
        type="file"
        aria-label="기기 카메라로 촬영"
        capture="environment"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => void handleFileChange(e.target.files?.[0])}
      />

      <div className="nl2-shutter-dock">
        <button
          type="button"
          className="nl2-album-btn"
          disabled={scanning}
          onClick={() => albumRef.current?.click()}
        >
          <ImagePlus size={22} aria-hidden="true" />
          <span>앨범</span>
        </button>

        <button
          type="button"
          className="nl2-shutter-btn"
          aria-label={cameraReady ? '지금 촬영해 미리 보기' : '기기 카메라로 촬영'}
          disabled={scanning}
          onClick={() => void captureLiveFrame()}
        >
          <span className="nl2-shutter-core">
            <Camera size={24} aria-hidden="true" />
          </span>
        </button>

        {cameraReady ? (
          <button
            type="button"
            className="nl2-album-btn"
            disabled={scanning}
            onClick={() => cameraRef.current?.click()}
          >
            <Aperture size={22} aria-hidden="true" />
            <span>고화질 촬영</span>
          </button>
        ) : (
          <span className="nl2-shutter-balance" aria-hidden="true" />
        )}
      </div>

      <div className="nl2-sample-strip" aria-label="빠른 샘플 체험">
        <span className="nl2-sample-label">
          <Sparkles size={13} aria-hidden="true" /> 샘플:
        </span>
        {QUICK_SAMPLES.map((s) => (
          <button
            key={s.hint}
            type="button"
            className="nl2-sample-chip"
            disabled={scanning}
            onClick={() => void handleQuickSample(s)}
          >
            {s.label}
          </button>
        ))}
      </div>
    </section>
  );
}
