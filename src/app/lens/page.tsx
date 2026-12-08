import type { Metadata, Viewport } from 'next';
import LensApp from '@/components/lens/LensApp';

const base = process.env.NEXT_PUBLIC_BASE_PATH || '';

export const metadata: Metadata = {
  title: 'Nature Lens | 뉴리프 식물 도감 & 관찰 기록함',
  description: '사진으로 식물 이름을 찾고 생태 도감을 읽으며 내 기록함에 관찰을 모으는 뉴리프 식물 도감',
  manifest: `${base}/lens.webmanifest`,
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0B1912',
};

export default function LensPage() {
  return <LensApp />;
}
