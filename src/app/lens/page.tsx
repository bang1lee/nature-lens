import type { Metadata, Viewport } from 'next';
import LensApp from '@/components/lens/LensApp';

const base = process.env.NEXT_PUBLIC_BASE_PATH || '';

export const metadata: Metadata = {
  title: 'Nature Lens | 뉴리프 식물 도감 & 관찰 기록함',
  description: '찍기만 하면 바로 알아보고 깊이 배우며 나만의 서버에 안전하게 보관하는 뉴리프 다크 그린 식물 도감',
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
