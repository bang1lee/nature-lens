import { describe, expect, it } from 'vitest';
import { keepaliveRequest } from '../scripts/supabase-keepalive.mjs';

describe('supabase keepalive', () => {
  it('reads one row of the public feed with the publishable key', () => {
    const req = keepaliveRequest({ SUPABASE_URL: 'https://abcd1234.supabase.co/', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' })!;
    expect(req.url).toBe('https://abcd1234.supabase.co/rest/v1/community_feed?select=id&limit=1');
    expect(req.headers.apikey).toBe('sb_publishable_x');
  });
  it('falls back to the NEXT_PUBLIC names', () => {
    expect(keepaliveRequest({ NEXT_PUBLIC_SUPABASE_URL: 'https://abcd1234.supabase.co', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' })).not.toBeNull();
  });
  it('returns null without a proper project URL', () => {
    expect(keepaliveRequest({ SUPABASE_URL: 'http://evil.example', SUPABASE_PUBLISHABLE_KEY: 'k' })).toBeNull();
  });
  it('refuses a secret key', () => {
    expect(() => keepaliveRequest({ SUPABASE_URL: 'https://abcd1234.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_secret_x' })).toThrow();
  });
});
