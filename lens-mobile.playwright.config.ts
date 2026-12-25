import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'tests',testMatch:'lens-mobile-identification.spec.ts',workers:1,
 // WebKit on CI sometimes waits >30s for next dev to compile the camera sheet on first open (seen 12-26 on two runs).
 // One retry, reported as "flaky" in the log, instead of a silent red; a second failure still fails the job.
 timeout:60000,retries:process.env.CI?1:0,
 use:{baseURL:'http://127.0.0.1:3129',viewport:{width:390,height:844},headless:true},
 webServer:{
  command:'NATURE_LENS_DIST_DIR=.next-lens-mobile NEXT_PUBLIC_TAXON_INFO=off NEXT_PUBLIC_LENS_API_URL=https://mock.lens.test NEXT_PUBLIC_IDENTIFY_URL=https://mock.identify.test NEXT_PUBLIC_SUPABASE_URL=https://mock.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_test_abcdefghijklmnop next dev --hostname 127.0.0.1 --port 3129',
  url:'http://127.0.0.1:3129/lens/',reuseExistingServer:false,timeout:90000,
 },
});
