import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

const COLUMNS =
  'id,kind,scientific_name,korean_name,title,body,photo,author_name,sources,observed_on,published_at,visibility,hidden';
const LIMIT = 12;

const sourceSchema = z.object({
  title: z.string().trim().min(1).max(200),
  url: z.url({ protocol: /^https?$/ }),
});
// The view already filters these; the page checks again so a wrong view cannot publish a hidden item.
const open = { visibility: z.literal('public'), hidden: z.literal(false) };
const shared = {
  id: z.uuid(),
  scientific_name: z.string().trim().min(1).max(140),
  korean_name: z.string().trim().min(1).max(100),
  author_name: z.string().trim().min(1).max(60),
  published_at: z.string().min(1),
  ...open,
};
const rowSchema = z.discriminatedUnion('kind', [
  z.object({
    ...shared,
    kind: z.literal('observation'),
    photo: z.string().regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/),
    observed_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  z.object({
    ...shared,
    kind: z.literal('post'),
    title: z.string().trim().min(1).max(120),
    body: z.string().trim().min(1).max(4000),
    sources: z.array(sourceSchema).min(1),
  }),
]);

type Base = { id: string; scientificName: string; koreanName: string; authorName: string };
export type HomepageStory =
  | (Base & { kind: 'observation'; photo: string; observedOn: string })
  | (Base & { kind: 'post'; title: string; body: string; sources: { title: string; url: string }[] });

/** Keeps only expert-reviewed observations and sourced research-team posts; drops anything else. */
export function parseHomepageStories(rows: unknown): HomepageStory[] {
  return z.array(z.unknown()).parse(rows).flatMap((raw): HomepageStory[] => {
    const parsed = rowSchema.safeParse(raw);
    if (!parsed.success) return [];
    const row = parsed.data;
    const base = {
      id: row.id,
      scientificName: row.scientific_name,
      koreanName: row.korean_name,
      authorName: row.author_name,
    };
    return row.kind === 'observation'
      ? [{ ...base, kind: row.kind, photo: row.photo, observedOn: row.observed_on }]
      : [{ ...base, kind: row.kind, title: row.title, body: row.body, sources: row.sources }];
  });
}

export async function listHomepageStories(client: SupabaseClient): Promise<HomepageStory[]> {
  const { data, error } = await client
    .from('homepage_stories')
    .select(COLUMNS)
    .order('published_at', { ascending: false })
    .limit(LIMIT);
  if (error) throw new Error('homepage-stories-unavailable');
  return parseHomepageStories(data ?? []);
}
