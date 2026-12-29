import { configFromEnv, createIdentifyGateway } from './handler.ts';

const env: Record<string, string | undefined> = {
  IDENTIFY_ENABLED: Deno.env.get('IDENTIFY_ENABLED'),
  IDENTIFY_ALLOWED_ORIGINS: Deno.env.get('IDENTIFY_ALLOWED_ORIGINS'),
  IDENTIFY_POLICY_URL: Deno.env.get('IDENTIFY_POLICY_URL'),
  DISCOVERY_ENABLED: Deno.env.get('DISCOVERY_ENABLED'),
  PLANTNET_API_KEY: Deno.env.get('PLANTNET_API_KEY'),
  KINDWISE_INSECT_API_KEY: Deno.env.get('KINDWISE_INSECT_API_KEY'),
  SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
  SUPABASE_ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY'),
  SUPABASE_PUBLISHABLE_KEY: Deno.env.get('SUPABASE_PUBLISHABLE_KEY'),
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
};

Deno.serve(createIdentifyGateway(configFromEnv(env)));
