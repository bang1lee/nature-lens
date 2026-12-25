import type { Metadata, Viewport } from 'next';
import './globals.css';
const base = process.env.NEXT_PUBLIC_BASE_PATH || '';
const annual = process.env.NL_YEARBOOK === '1';
export const metadata: Metadata = {
  title: annual ? '한 해 도감 · 네이처렌즈' : 'Nature Lens | 가까이 볼수록, 새로운 세계',
  description: annual
    ? '매주 관찰한 사진을 모아 우리 동네 사계절을 기록하세요.'
    : '자연의 작은 발견을 기록하고, 검수된 관찰을 한 권의 기록집으로 엮으세요. 뉴리프의 로컬 우선 관찰 작업실.',
  manifest: annual ? '/almanac.webmanifest' : `${base}/manifest.webmanifest`,
  icons: { icon: `${base}/icon.svg`, apple: `${base}/icon-192.png` },
};
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#254f3b',
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        {annual ? (
          <link rel="preload" as="image" href="/lens-plants/cherry.jpg" fetchPriority="high" />
        ) : (
          <link
            rel="stylesheet"
            href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;450;500;550;600;650;700&family=Noto+Serif+KR:wght@400;500;600&display=swap"
          />
        )}
      </head>
      <body>
        <a className="skip-link" href="#main">
          본문으로 건너뛰기
        </a>
        {children}
      </body>
    </html>
  );
}
