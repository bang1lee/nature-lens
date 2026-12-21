import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'tests',testMatch:'lens-mobile-identification.spec.ts',workers:1,
 use:{baseURL:'http://127.0.0.1:3129',viewport:{width:390,height:844},headless:true},
 webServer:{
  command:'NATURE_LENS_DIST_DIR=.next-lens-mobile NEXT_PUBLIC_TAXON_INFO=off NEXT_PUBLIC_LENS_API_URL=https://mock.lens.test NEXT_PUBLIC_IDENTIFY_URL=https://mock.identify.test NEXT_PUBLIC_SUPABASE_URL=https://mock.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_test_abcdefghijklmnop next dev --hostname 127.0.0.1 --port 3129',
  url:'http://127.0.0.1:3129/lens/',reuseExistingServer:false,timeout:90000,
 },
});
