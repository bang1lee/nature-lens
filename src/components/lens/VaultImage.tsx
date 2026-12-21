'use client';

import { useEffect, useState } from 'react';
import { Leaf } from 'lucide-react';
import { fetchAuthorizedPhotoObjectUrl } from '@/lib/lens/client';

type Props = {
  src: string;
  alt: string;
  endpoint: string | null;
  token?: string;
  className?: string;
};

export default function VaultImage({ src, alt, endpoint, token, className }: Props) {
  const isProtected = src.startsWith('/lens/vault/photo/');
  const [resolved, setResolved] = useState<string>(() => (isProtected ? '' : src));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isProtected) {
      setResolved(src);
      setFailed(false);
      return;
    }
    if (!endpoint || !token) {
      setResolved('');
      setFailed(true);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    let createdUrl = '';
    setResolved('');
    setFailed(false);

    void fetchAuthorizedPhotoObjectUrl(endpoint, src, token, controller.signal)
      .then((objectUrl) => {
        if (cancelled) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
        createdUrl = objectUrl;
        setResolved(objectUrl);
      })
      .catch(() => {
        if (!cancelled && !controller.signal.aborted) {
          setFailed(true);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [src, endpoint, token, isProtected]);

  if (failed || !resolved) {
    return (
      <div className={`nl2-img-fallback ${className || ''}`} role="img" aria-label={alt}>
        <Leaf size={28} aria-hidden="true" />
      </div>
    );
  }

  return <img className={className} src={resolved} alt={alt} loading="lazy" decoding="async" />;
}
