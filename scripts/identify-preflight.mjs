// Read-only: never prints secrets, sends photos, or calls paid providers.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const VALID_PREFLIGHT_SCOPES = ['all', 'core', 'lens', 'pages', 'worker'];
const MIN_SECRET_LENGTH = 32;
const MIN_QUOTA_BYTES = 1_048_576;
const PUBLIC_SECRET_PATTERN =
  /(SECRET|SERVICE_ROLE|PRIVATE|API_KEY|PLANTNET|KINDWISE|GEMINI|GOOGLE_API|TEACHER_PIN)/i;

/**
 * @typedef {'configured' | 'default' | 'optional-unset' | 'missing-or-invalid'} PreflightCheckStatus
 * @typedef {'core' | 'lens' | 'pages' | 'worker'} PreflightSectionName
 * @typedef {'all' | PreflightSectionName} PreflightScope
 * @typedef {{
 *   name: string;
 *   scope: PreflightSectionName;
 *   required: boolean;
 *   status: PreflightCheckStatus;
 *   hint?: string;
 * }} PreflightCheck
 * @typedef {{ ready: boolean; checks: PreflightCheck[] }} PreflightSectionResult
 * @typedef {{
 *   error?: string;
 *   scope: string;
 *   ready: boolean;
 *   coreReady: boolean;
 *   lensReady: boolean;
 *   pagesReady: boolean;
 *   workerReady: boolean;
 *   allTargetsReady: boolean;
 *   checks: PreflightCheck[];
 *   sections: Record<PreflightSectionName, PreflightSectionResult>;
 *   note: string;
 * }} PreflightEvaluation
 */

function isHttpsUrl(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const url = new URL(trimmed);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      !url.hostname.includes('*')
    );
  } catch {
    return false;
  }
}

function isHttpsOrigin(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || !isHttpsUrl(trimmed)) return false;
  try {
    return new URL(trimmed).origin === trimmed;
  } catch {
    return false;
  }
}

function isAbsoluteCleanPath(value) {
  if (typeof value !== 'string') return false;
  if (!value.startsWith('/') || value.length <= 1 || value.includes('\0')) return false;
  const segments = value.split('/');
  return !segments.includes('..');
}

function isPathInside(childPath, parentPath) {
  const resolvedParent = path.resolve(parentPath);
  const resolvedChild = path.resolve(childPath);
  const rel = path.relative(resolvedParent, resolvedChild);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function isOptionalStrictBool(value) {
  return value === undefined || value === '' || value === 'true' || value === 'false';
}

/**
 * @param {string | undefined} value
 * @param {number} min
 * @returns {'configured' | 'default' | 'missing-or-invalid'}
 */
function checkOptionalPositiveInt(value, min) {
  if (value === undefined || value === '') return 'default';
  if (!/^\d+$/.test(value)) return 'missing-or-invalid';
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= min ? 'configured' : 'missing-or-invalid';
}

function isValidEmbedOrigin(value) {
  if (typeof value !== 'string' || !value) return false;
  try {
    const parent = new URL(value);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(parent.hostname);
    return (
      [parent.origin, `${parent.origin}/`].includes(value) &&
      !parent.hostname.includes('*') &&
      (parent.protocol === 'https:' || (local && parent.protocol === 'http:'))
    );
  } catch {
    return false;
  }
}

function jwtRole(key) {
  const parts = key.split('.');
  const part = parts[1];
  if (parts.length !== 3 || !part) return null;
  try {
    const json = Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    const role = JSON.parse(json)?.role;
    return typeof role === 'string' ? role : null;
  } catch {
    return null;
  }
}

function isValidPublicSupabaseKey(value) {
  if (typeof value !== 'string') return false;
  const key = value.trim();
  if (!key || key.length < 20 || /\s/.test(key)) return false;
  const role = jwtRole(key);
  if (key.startsWith('sb_secret_') || role === 'service_role') return false;
  return key.startsWith('sb_publishable_') || role === 'anon';
}

function hasLeakedPublicSecret(env) {
  for (const [key, value] of Object.entries(env)) {
    if (!key.startsWith('NEXT_PUBLIC_')) continue;
    if (typeof value !== 'string' || !value.trim()) continue;
    if (key === 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY') {
      if (!isValidPublicSupabaseKey(value)) return true;
      continue;
    }
    if (PUBLIC_SECRET_PATTERN.test(key)) return true;
  }
  return false;
}

function evaluateWranglerConfigs(rootDir) {
  try {
    const mainPath = path.join(rootDir, 'wrangler.jsonc');
    const qaPath = path.join(rootDir, 'wrangler.qa.jsonc');
    const pagesPath = path.join(rootDir, 'deploy/pages/wrangler.jsonc');
    if (!existsSync(mainPath) || !existsSync(qaPath) || !existsSync(pagesPath)) return false;

    const mainCfg = JSON.parse(readFileSync(mainPath, 'utf8'));
    const qaCfg = JSON.parse(readFileSync(qaPath, 'utf8'));
    const pagesCfg = JSON.parse(readFileSync(pagesPath, 'utf8'));

    const mainValid =
      mainCfg?.assets?.directory === './out' &&
      Array.isArray(mainCfg?.assets?.run_worker_first) &&
      mainCfg.assets.run_worker_first.includes('/api/*') &&
      mainCfg?.assets?.html_handling === 'force-trailing-slash';
    const qaValid =
      qaCfg?.assets?.directory === './out' &&
      qaCfg?.assets?.run_worker_first === undefined &&
      qaCfg?.d1_databases === undefined;
    const pagesValid = pagesCfg?.pages_build_output_dir === '../../out';

    return Boolean(mainValid && qaValid && pagesValid);
  } catch {
    return false;
  }
}

/**
 * @param {PreflightSectionName} scope
 * @param {string} name
 * @param {PreflightCheckStatus} status
 * @param {boolean} [required=true]
 * @param {string} [hint]
 * @returns {PreflightCheck}
 */
function makeCheck(scope, name, status, required = true, hint) {
  return hint ? { name, scope, required, status, hint } : { name, scope, required, status };
}

function isSectionReady(checks) {
  return checks.every((c) => c.required === false || c.status === 'configured' || c.status === 'default');
}

/**
 * @param {Record<string, string | undefined>} [env]
 * @param {{ rootDir?: string; scope?: string }} [options]
 * @returns {PreflightEvaluation}
 */
export function evaluatePreflight(env = process.env, options = {}) {
  const rootDir = options.rootDir || DEFAULT_ROOT_DIR;
  const scope = options.scope || 'all';
  const note =
    'Configuration only; provider contracts, policy content, credentials, TLS and persistent storage still need live verification.';

  const allowedOriginsRaw = env.IDENTIFY_ALLOWED_ORIGINS;
  const allowedOriginsValid =
    typeof allowedOriginsRaw === 'string' &&
    allowedOriginsRaw.trim() !== '' &&
    allowedOriginsRaw.split(',').every((item) => isHttpsOrigin(item));

  const coreChecks = [
    makeCheck('core', 'server-enabled', env.IDENTIFY_ENABLED === 'true' ? 'configured' : 'missing-or-invalid'),
    makeCheck('core', 'supabase-url', isHttpsUrl(env.SUPABASE_URL) ? 'configured' : 'missing-or-invalid'),
    makeCheck(
      'core',
      'supabase-key',
      isValidPublicSupabaseKey(env.SUPABASE_PUBLISHABLE_KEY) ? 'configured' : 'missing-or-invalid',
    ),
    makeCheck(
      'core',
      'provider-key',
      Boolean(env.PLANTNET_API_KEY?.trim() || env.KINDWISE_INSECT_API_KEY?.trim())
        ? 'configured'
        : 'missing-or-invalid',
    ),
    makeCheck('core', 'policy-url', isHttpsUrl(env.IDENTIFY_POLICY_URL) ? 'configured' : 'missing-or-invalid'),
    makeCheck(
      'core',
      'allowed-origins',
      allowedOriginsValid ? 'configured' : 'missing-or-invalid',
      true,
      'https:// origin list without trailing slashes or wildcards',
    ),
    makeCheck(
      'core',
      'web-gateway-url',
      isHttpsUrl(env.NEXT_PUBLIC_IDENTIFY_URL) ? 'configured' : 'missing-or-invalid',
    ),
    makeCheck(
      'core',
      'web-auth-url',
      isHttpsUrl(env.NEXT_PUBLIC_SUPABASE_URL) && env.NEXT_PUBLIC_SUPABASE_URL === env.SUPABASE_URL
        ? 'configured'
        : 'missing-or-invalid',
    ),
    makeCheck(
      'core',
      'web-auth-key',
      isValidPublicSupabaseKey(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) &&
        env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY === env.SUPABASE_PUBLISHABLE_KEY
        ? 'configured'
        : 'missing-or-invalid',
    ),
    makeCheck(
      'core',
      'persistent-ledger',
      (
        env.IDENTIFY_LEDGER_BACKEND === 'supabase'
          ? Boolean(env.SUPABASE_SERVICE_ROLE_KEY?.trim())
          : isAbsoluteCleanPath(env.IDENTIFY_LEDGER_PATH)
      )
        ? 'configured'
        : 'missing-or-invalid',
    ),
  ];

  // /lens/ & /lens/camp/* production readiness
  const lensApiRaw = env.NEXT_PUBLIC_LENS_API_URL;
  const lensEndpointValid =
    typeof lensApiRaw === 'string' && lensApiRaw !== ''
      ? isHttpsUrl(lensApiRaw)
      : isHttpsUrl(env.NEXT_PUBLIC_IDENTIFY_URL);

  const demoRaw = env.LENS_DEMO_IDENTIFY;
  /** @type {PreflightCheckStatus} */
  const demoStatus =
    demoRaw === 'false'
      ? 'configured'
      : demoRaw === undefined || demoRaw === ''
        ? 'default'
        : 'missing-or-invalid';

  const guestEnabledRaw = env.LENS_GUEST_AUTH_ENABLED;
  const guestSecretRaw = env.LENS_GUEST_AUTH_SECRET;
  const guestSecretPathRaw = env.LENS_GUEST_SECRET_PATH;
  const vaultDirRaw = env.LENS_VAULT_DIR;
  const hasSecretPath = typeof guestSecretPathRaw === 'string' && guestSecretPathRaw !== '';
  const hasGuestSecret = typeof guestSecretRaw === 'string' && guestSecretRaw !== '';
  const guestSecretValid = hasGuestSecret && guestSecretRaw.trim().length >= MIN_SECRET_LENGTH && guestSecretRaw.length >= MIN_SECRET_LENGTH;
  const secretPathOutsideVault =
    isAbsoluteCleanPath(guestSecretPathRaw) &&
    (!isAbsoluteCleanPath(vaultDirRaw) || !isPathInside(guestSecretPathRaw, vaultDirRaw));

  /** @type {PreflightCheckStatus} */
  let guestAuthStatus = 'default';
  if (!isOptionalStrictBool(guestEnabledRaw)) {
    guestAuthStatus = 'missing-or-invalid';
  } else if (hasGuestSecret && !guestSecretValid) {
    guestAuthStatus = 'missing-or-invalid';
  } else if (hasSecretPath && !secretPathOutsideVault) {
    guestAuthStatus = 'missing-or-invalid';
  } else if (guestEnabledRaw === 'true') {
    guestAuthStatus = guestSecretValid || (hasSecretPath && secretPathOutsideVault) ? 'configured' : 'missing-or-invalid';
  } else if (guestSecretValid || (hasSecretPath && secretPathOutsideVault)) {
    guestAuthStatus = 'configured';
  }

  const quotaStatuses = [
    checkOptionalPositiveInt(env.LENS_MAX_VAULT_BYTES, MIN_QUOTA_BYTES),
    checkOptionalPositiveInt(env.LENS_MAX_CAMP_BYTES, MIN_QUOTA_BYTES),
    checkOptionalPositiveInt(env.LENS_MAX_CAMP_BOARDS, 1),
  ];
  /** @type {PreflightCheckStatus} */
  const quotasStatus = quotaStatuses.includes('missing-or-invalid')
    ? 'missing-or-invalid'
    : quotaStatuses.includes('configured')
      ? 'configured'
      : 'default';

  const trustRaw = env.TRUST_PROXY;
  /** @type {PreflightCheckStatus} */
  const trustStatus =
    trustRaw === undefined || trustRaw === ''
      ? 'default'
      : trustRaw === 'true' || trustRaw === 'false'
        ? 'configured'
        : 'missing-or-invalid';

  const rlsMigrationsPresent =
    existsSync(path.join(rootDir, 'supabase/migrations/20261204000000_private_vault_and_camp_schema.sql')) &&
    existsSync(path.join(rootDir, 'supabase/migrations/20261206000000_camp_padlet_rls.sql'));

  const lensChecks = [
    makeCheck('lens', 'lens-web-endpoint', lensEndpointValid ? 'configured' : 'missing-or-invalid'),
    makeCheck(
      'lens',
      'lens-plant-provider-key',
      env.IDENTIFY_ENABLED === 'true' && Boolean(env.PLANTNET_API_KEY?.trim()) ? 'configured' : 'missing-or-invalid',
    ),
    makeCheck('lens', 'lens-vault-dir', isAbsoluteCleanPath(vaultDirRaw) ? 'configured' : 'missing-or-invalid'),
    makeCheck(
      'lens',
      'lens-demo-disabled',
      demoStatus,
      true,
      'Set LENS_DEMO_IDENTIFY=false in production so local heuristic demo answers are disabled',
    ),
    makeCheck(
      'lens',
      'lens-guest-auth-config',
      guestAuthStatus,
      true,
      'When enabled, require 32+ char LENS_GUEST_AUTH_SECRET or external LENS_GUEST_SECRET_PATH outside LENS_VAULT_DIR',
    ),
    makeCheck('lens', 'lens-storage-quotas', quotasStatus),
    makeCheck('lens', 'lens-trust-proxy', trustStatus),
    makeCheck(
      'lens',
      'lens-supabase-rls-migrations',
      rlsMigrationsPresent ? 'configured' : 'missing-or-invalid',
    ),
    makeCheck(
      'lens',
      'lens-ai-guide-key',
      Boolean(env.GEMINI_API_KEY?.trim() || env.GOOGLE_API_KEY?.trim()) ? 'configured' : 'optional-unset',
      false,
    ),
  ];

  // Static Pages build configuration
  const basePathRaw = env.NEXT_PUBLIC_BASE_PATH;
  /** @type {PreflightCheckStatus} */
  const basePathStatus =
    basePathRaw === undefined || basePathRaw === ''
      ? 'default'
      : /^\/[a-z0-9._-]+(?:\/[a-z0-9._-]+)*$/i.test(basePathRaw)
        ? 'configured'
        : 'missing-or-invalid';

  const embedOriginRaw = env.NEWLEAF_EMBED_ORIGIN;
  /** @type {PreflightCheckStatus} */
  const embedOriginStatus =
    embedOriginRaw === undefined || embedOriginRaw === ''
      ? 'default'
      : isValidEmbedOrigin(embedOriginRaw)
        ? 'configured'
        : 'missing-or-invalid';

  const pagesChecks = [
    makeCheck('pages', 'pages-base-path', basePathStatus),
    makeCheck('pages', 'pages-embed-origin', embedOriginStatus),
    makeCheck(
      'pages',
      'pages-no-secret-in-public',
      !hasLeakedPublicSecret(env) ? 'configured' : 'missing-or-invalid',
    ),
  ];

  // Cloudflare Worker + D1 configuration
  const ipHashValid = typeof env.IP_HASH_SECRET === 'string' && env.IP_HASH_SECRET.trim().length >= MIN_SECRET_LENGTH;
  const workerLimitStatuses = [
    checkOptionalPositiveInt(env.TRANSFER_ACTIVE_LIMIT, 1),
    checkOptionalPositiveInt(env.TRANSFER_CREATE_LIMIT, 1),
    checkOptionalPositiveInt(env.TRANSFER_IP_CREATE_LIMIT, 1),
    checkOptionalPositiveInt(env.TRANSFER_IP_FAILURE_LIMIT, 1),
  ];
  /** @type {PreflightCheckStatus} */
  const workerLimitsStatus = workerLimitStatuses.includes('missing-or-invalid')
    ? 'missing-or-invalid'
    : workerLimitStatuses.includes('configured')
      ? 'configured'
      : 'default';

  const workerChecks = [
    makeCheck('worker', 'worker-ip-hash-secret', ipHashValid ? 'configured' : 'missing-or-invalid'),
    makeCheck('worker', 'worker-transfer-limits', workerLimitsStatus),
    makeCheck(
      'worker',
      'worker-wrangler-config',
      evaluateWranglerConfigs(rootDir) ? 'configured' : 'missing-or-invalid',
    ),
  ];

  /** @type {Record<PreflightSectionName, PreflightSectionResult>} */
  const sections = {
    core: { ready: isSectionReady(coreChecks), checks: coreChecks },
    lens: { ready: isSectionReady(lensChecks), checks: lensChecks },
    pages: { ready: isSectionReady(pagesChecks), checks: pagesChecks },
    worker: { ready: isSectionReady(workerChecks), checks: workerChecks },
  };

  if (!VALID_PREFLIGHT_SCOPES.includes(scope)) {
    return {
      error: 'invalid-scope',
      scope,
      ready: false,
      coreReady: sections.core.ready,
      lensReady: sections.lens.ready,
      pagesReady: sections.pages.ready,
      workerReady: sections.worker.ready,
      allTargetsReady: false,
      checks: [],
      sections,
      note,
    };
  }

  const coreReady = sections.core.ready;
  const lensReady = sections.lens.ready;
  const pagesReady = sections.pages.ready;
  const workerReady = sections.worker.ready;
  const allTargetsReady = coreReady && lensReady && pagesReady && workerReady;

  /** @type {PreflightCheck[]} */
  const checks =
    scope === 'all'
      ? [...coreChecks, ...lensChecks, ...pagesChecks]
      : sections[/** @type {PreflightSectionName} */ (scope)].checks;
  const ready =
    scope === 'all'
      ? coreReady && lensReady && pagesReady
      : sections[/** @type {PreflightSectionName} */ (scope)].ready;

  return {
    scope,
    ready,
    coreReady,
    lensReady,
    pagesReady,
    workerReady,
    allTargetsReady,
    checks,
    sections,
    note,
  };
}

function parseScopeArg(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--scope=')) {
      return arg.slice('--scope='.length);
    }
    if (arg === '--scope' && i + 1 < argv.length) {
      return argv[i + 1];
    }
  }
  return 'all';
}

const isDirectCli =
  Boolean(process.argv[1]) &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));

if (isDirectCli) {
  const scope = parseScopeArg(process.argv.slice(2));
  if (!VALID_PREFLIGHT_SCOPES.includes(scope)) {
    console.error(
      JSON.stringify({
        error: 'invalid-scope',
        validScopes: VALID_PREFLIGHT_SCOPES,
      }),
    );
    process.exitCode = 2;
  } else {
    const result = evaluatePreflight(process.env, { scope });
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.ready ? 0 : 1;
  }
}
