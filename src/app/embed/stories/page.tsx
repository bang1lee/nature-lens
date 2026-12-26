import type { Metadata } from 'next';
import HomepageStories from '@/components/mobile/HomepageStories';

export const metadata: Metadata = { title: '자연 이야기 | Nature Lens' };

export default function StoriesPage() {
  return <HomepageStories />;
}
