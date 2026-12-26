#!/usr/bin/env node
// Weekly keep-alive for a Supabase Free project (Free projects pause after 7 days without activity).
// Reads only the public, anonymous-readable view `community_feed` (1 row). Never needs or prints a secret key.
//
//   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_PUBLISHABLE_KEY=sb_publishable_... node scripts/supabase-keepalive.mjs
//   node scripts/supabase-keepalive.mjs --dry-run   # prints the request it would make, sends nothing
//
// Exit codes: 0 ok, 2 missing env, 3 project paused or unreachable, 4 unexpected answer.

export function keepaliveRequest(env) {
  const base = (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
  const key = env.SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base) || !key) return null;
  if (/^sb_secret_|service_role/.test(key)) throw new Error('refusing a secret key: use the publishable key');
  return {
    url: `${base}/rest/v1/community_feed?select=id&limit=1`,
    headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json' },
  };
}

async function main() {
  const req = keepaliveRequest(process.env);
  if (!req) {
    console.error('missing SUPABASE_URL (https://<ref>.supabase.co) or SUPABASE_PUBLISHABLE_KEY');
    process.exit(2);
  }
  if (process.argv.includes('--dry-run')) {
    console.log(`GET ${req.url}`);
    return;
  }
  let res;
  try {
    res = await fetch(req.url, { headers: req.headers, signal: AbortSignal.timeout(20000) });
  } catch (e) {
    console.error(`unreachable: ${e.message}`);
    process.exit(3);
  }
  const stamp = new Date().toISOString();
  if (res.ok) return console.log(`${stamp} ok ${res.status}`);
  if (res.status === 540 || res.status === 503) {
    console.error(`${stamp} project paused or starting (${res.status}) — resume it in the Supabase dashboard`);
    process.exit(3);
  }
  console.error(`${stamp} unexpected ${res.status}`);
  process.exit(4);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
