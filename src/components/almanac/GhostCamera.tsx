'use client';
import { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { ghostOpacity, GHOST_DEFAULT_OPACITY, stillSize } from '@/lib/ghost-frame';

/**
 * Re-photograph the same subject: the last photo sits over the live camera so
 * the person can line up the same angle. Works in any browser with camera
 * access (no WebXR). The camera stops when the view closes or the page hides.
 */
export function GhostCamera({ ghost, onCapture, onClose }: { ghost: string; onCapture: (file: File) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [opacity, setOpacity] = useState(Math.round(GHOST_DEFAULT_OPACITY * 100));
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let stream: MediaStream | null = null;
    let alive = true;
    const stop = () => {
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      setReady(false);
    };
    const start = () => {
      if (!alive || stream || document.visibilityState === 'hidden') return;
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('이 브라우저에서는 카메라 화면을 열 수 없어요. 사진 찍기 버튼을 써 주세요.');
        return;
      }
      navigator.mediaDevices
        .getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
        .then((media) => {
          if (!alive || document.visibilityState === 'hidden') {
            media.getTracks().forEach((t) => t.stop());
            return;
          }
          stream = media;
          if (video.current) {
            video.current.srcObject = media;
            void video.current.play().catch(() => {});
          }
          // Ready only once the frame size is known (loadedmetadata), see below.
          setError('');
        })
        .catch(() => {
          if (alive) setError('카메라를 열지 못했어요. 권한을 확인하거나 사진 찍기 버튼을 써 주세요.');
        });
    };
    const onVisibility = () => (document.visibilityState === 'hidden' ? stop() : start());
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, []);

  function shoot() {
    const v = video.current;
    if (!v || !ready) return;
    try {
      const size = stillSize(v.videoWidth, v.videoHeight);
      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const brush = canvas.getContext('2d');
      if (!brush) throw new Error('사진을 만들 수 없어요.');
      brush.drawImage(v, 0, 0, size.width, size.height);
      canvas.toBlob(
        (blob) => {
          if (!blob) return setError('사진을 만들 수 없어요. 다시 시도해 주세요.');
          onCapture(new File([blob], 'ghost-capture.jpg', { type: 'image/jpeg' }));
        },
        'image/jpeg',
        0.9,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : '사진을 만들 수 없어요.');
    }
  }

  return (
    <section className="yb-ghost" aria-label="지난 사진에 맞춰 찍기">
      <div className="yb-ghost-view">
        <video
          ref={video}
          playsInline
          muted
          aria-label="카메라 화면"
          onLoadedMetadata={(e) => setReady(e.currentTarget.videoWidth > 0 && e.currentTarget.videoHeight > 0)}
        />
        <img src={ghost} alt="" aria-hidden="true" style={{ opacity: ghostOpacity(opacity) }} />
      </div>
      {error && <p role="alert" className="yb-error">{error}</p>}
      <label className="yb-ghost-slider">
        지난 사진 겹치기 {opacity}%
        <input type="range" min={0} max={80} step={5} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} />
      </label>
      <div className="yb-uploads">
        <button type="button" onClick={shoot} disabled={!ready}>
          <Camera aria-hidden="true" />
          이 구도로 찍기
        </button>
        <button type="button" onClick={onClose}>
          <X aria-hidden="true" />
          닫기
        </button>
      </div>
    </section>
  );
}
