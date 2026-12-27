import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';

const CODE_EXTENSIONS = /\.[cm]?[jt]sx?$/;
const CAMP_SEGMENT_RE = /(?:^|[-_/])camp(?:[-_.]|[A-Z]|$)/;
const ALLOWED_ENDPOINT_PREFIXES = ['/lens/camp/', '/lens/vault/photo/'];
const ALLOWED_VALIDATED_URL_PREFIXES = ['/lens/camp/photo/', '/lens/vault/photo/', '/lens/camp/'];
const STATIC_ASSET_PREFIX = '/lens-plants/';
const GLOBAL_FETCH_HOSTS = new Set(['globalThis', 'window', 'self']);
const FORBIDDEN_CONSTRUCTORS = new Set(['XMLHttpRequest', 'WebSocket', 'EventSource']);

function isCampFile(relPath) {
  const normalized = relPath.split(path.sep).join('/');
  const base = path.basename(normalized);
  if (/^camp/i.test(base)) return true;
  return normalized.split('/').some((seg) => CAMP_SEGMENT_RE.test(seg));
}

function listCampFiles(root) {
  const targets = [];
  for (const dirName of ['src', 'server', 'worker']) {
    const dir = path.join(root, dirName);
    if (!existsSync(dir)) continue;
    (function walk(current) {
      for (const entry of readdirSync(current, { withFileTypes: true })) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.isFile() && CODE_EXTENSIONS.test(entry.name)) {
          const rel = path.relative(root, full);
          if (isCampFile(rel)) targets.push(full);
        }
      }
    })(dir);
  }
  return targets.sort();
}

function getStaticString(node) {
  if (!node) return null;
  if (node.type === 'StringLiteral') return node.value;
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0]?.value?.cooked ?? null;
  }
  return null;
}

function getMemberPropertyName(node) {
  if (!node || node.type !== 'MemberExpression') return null;
  if (!node.computed && node.property.type === 'Identifier') return node.property.name;
  if (node.computed) return getStaticString(node.property);
  return null;
}

function isDirectFetchExpr(node) {
  if (!node) return false;
  if (node.type === 'Identifier' && node.name === 'fetch') return true;
  if (node.type === 'MemberExpression' && node.object.type === 'Identifier' && GLOBAL_FETCH_HOSTS.has(node.object.name)) {
    return getMemberPropertyName(node) === 'fetch';
  }
  return false;
}

function referencesFetchExpr(node) {
  if (!node) return false;
  if (isDirectFetchExpr(node)) return true;
  if (node.type === 'LogicalExpression' || node.type === 'ConditionalExpression') {
    return referencesFetchExpr(node.left) || referencesFetchExpr(node.right) || referencesFetchExpr(node.consequent) || referencesFetchExpr(node.alternate);
  }
  if (node.type === 'TSAsExpression' || node.type === 'TSTypeAssertion' || node.type === 'TSNonNullExpression') {
    return referencesFetchExpr(node.expression);
  }
  return false;
}

function exprFingerprint(node) {
  if (!node) return '';
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'MemberExpression') {
    const prop = getMemberPropertyName(node);
    if (prop) return `${exprFingerprint(node.object)}.${prop}`;
  }
  return '';
}

function collectAnchoredStaticAssetRegexes(ast) {
  const names = new Set();
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (
      node.type === 'VariableDeclarator' &&
      node.id.type === 'Identifier' &&
      node.init?.type === 'RegExpLiteral' &&
      node.init.pattern.startsWith('^\\/lens-plants\\/')
    ) {
      names.add(node.id.name);
    }
    for (const val of Object.values(node)) {
      if (Array.isArray(val)) val.forEach(walk);
      else if (val && typeof val === 'object' && val.type) walk(val);
    }
  }
  walk(ast);
  return names;
}

function analyzeValidatedUrlsInNode(scopeNode) {
  const endpointUrlVars = new Set();
  const resolvedAgainstEndpoint = new Map(); // varName -> endpointUrlVarName
  const originChecked = new Map(); // varName -> Set<endpointUrlVarName>
  const prefixChecked = new Set(); // varName

  function scanExpr(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'BinaryExpression' && ['!==', '!=', '===', '=='].includes(node.operator)) {
      const leftProp = getMemberPropertyName(node.left);
      const rightProp = getMemberPropertyName(node.right);
      if (leftProp === 'origin' && rightProp === 'origin' && node.left.object.type === 'Identifier' && node.right.object.type === 'Identifier') {
        const a = node.left.object.name;
        const b = node.right.object.name;
        if (!originChecked.has(a)) originChecked.set(a, new Set());
        if (!originChecked.has(b)) originChecked.set(b, new Set());
        originChecked.get(a).add(b);
        originChecked.get(b).add(a);
      }
    }
    if (
      node.type === 'CallExpression' &&
      node.callee.type === 'MemberExpression' &&
      getMemberPropertyName(node.callee) === 'startsWith' &&
      node.callee.object.type === 'MemberExpression' &&
      getMemberPropertyName(node.callee.object) === 'pathname' &&
      node.callee.object.object.type === 'Identifier'
    ) {
      const prefix = getStaticString(node.arguments?.[0]);
      if (prefix && ALLOWED_VALIDATED_URL_PREFIXES.some((allowed) => prefix.startsWith(allowed))) {
        prefixChecked.add(node.callee.object.object.name);
      }
    }
    for (const [key, val] of Object.entries(node)) {
      if (key === 'loc' || key === 'start' || key === 'end') continue;
      if (Array.isArray(val)) val.forEach(scanExpr);
      else if (val && typeof val === 'object' && val.type) scanExpr(val);
    }
  }

  const statements = Array.isArray(scopeNode.body) ? scopeNode.body : [];
  for (const stmt of statements) {
    if (stmt.type === 'VariableDeclaration') {
      for (const decl of stmt.declarations || []) {
        if (decl.id.type === 'Identifier' && decl.init?.type === 'NewExpression') {
          const callee = decl.init.callee;
          if (callee.type === 'Identifier' && callee.name === 'URL') {
            const args = decl.init.arguments || [];
            if (args.length === 1 && args[0].type === 'Identifier' && args[0].name === 'endpoint') {
              endpointUrlVars.add(decl.id.name);
            } else if (args.length === 2 && args[1].type === 'Identifier' && endpointUrlVars.has(args[1].name)) {
              resolvedAgainstEndpoint.set(decl.id.name, args[1].name);
            }
          }
        }
      }
    } else if (stmt.type === 'IfStatement') {
      scanExpr(stmt.test);
    }
  }

  const validVars = new Set();
  for (const [urlVar, baseVar] of resolvedAgainstEndpoint) {
    if (originChecked.get(urlVar)?.has(baseVar) && prefixChecked.has(urlVar)) {
      validVars.add(urlVar);
    }
  }
  return validVars;
}

function collectGuardedStaticAssetVars(ifAncestors, staticRegexNames) {
  const guardedExprs = new Set();
  for (const ifNode of ifAncestors) {
    function scanTest(node) {
      if (!node || typeof node !== 'object') return;
      if (
        node.type === 'CallExpression' &&
        node.callee.type === 'MemberExpression' &&
        node.callee.object.type === 'Identifier' &&
        staticRegexNames.has(node.callee.object.name) &&
        getMemberPropertyName(node.callee) === 'test'
      ) {
        const fp = exprFingerprint(node.arguments?.[0]);
        if (fp) guardedExprs.add(fp);
      }
      for (const val of Object.values(node)) {
        if (Array.isArray(val)) val.forEach(scanTest);
        else if (val && typeof val === 'object' && val.type) scanTest(val);
      }
    }
    scanTest(ifNode.test);
  }
  return guardedExprs;
}

function isAllowedFetchTarget(target, context) {
  if (!target) return false;

  // 1. Static literal for bundled same-origin plant asset only (e.g. '/lens-plants/maple.jpg')
  const staticUrl = getStaticString(target);
  if (staticUrl !== null) {
    return staticUrl.startsWith(STATIC_ASSET_PREFIX) && !staticUrl.includes('..') && !staticUrl.includes('//');
  }

  // 2. Template literal starting with `${endpoint}/lens/camp/...` or `${endpoint}/lens/vault/photo/...`
  if (target.type === 'TemplateLiteral' && target.expressions.length >= 1) {
    const firstQuasi = target.quasis[0]?.value?.cooked ?? '';
    const firstExpr = target.expressions[0];
    const secondQuasi = target.quasis[1]?.value?.cooked ?? '';
    const quasisSafe = target.quasis.every((q) => {
      const text = q.value?.cooked ?? '';
      return !text.includes('..') && !text.includes('//');
    });
    if (
      firstQuasi === '' &&
      firstExpr?.type === 'Identifier' &&
      firstExpr.name === 'endpoint' &&
      ALLOWED_ENDPOINT_PREFIXES.some((prefix) => secondQuasi.startsWith(prefix)) &&
      quasisSafe
    ) {
      return true;
    }
  }

  // 3. Validated URL object (`photoUrl.href` or `targetUrl.href` or `targetUrl`) guarded by same-origin + allowlisted pathname
  let candidateUrlVar = null;
  if (target.type === 'Identifier') {
    candidateUrlVar = target.name;
  } else if (
    target.type === 'MemberExpression' &&
    target.object.type === 'Identifier' &&
    getMemberPropertyName(target) === 'href'
  ) {
    candidateUrlVar = target.object.name;
  }
  if (candidateUrlVar && context.validatedUrlVars.has(candidateUrlVar)) {
    return true;
  }

  // 4. Static plant asset variable resolved via resolveCampPhotoUrl(expr, ...) under STATIC_PLANT_ASSET_RE.test(expr)
  if (target.type === 'Identifier') {
    const resolvedFrom = context.resolvedStaticAssets.get(target.name);
    if (resolvedFrom && context.guardedStaticExprs.has(resolvedFrom)) {
      return true;
    }
  }

  return false;
}

export function checkCampFetch(rootDir) {
  const root = path.resolve(rootDir);
  const files = listCampFiles(root);
  const violations = [];

  for (const file of files) {
    const rel = path.relative(root, file);
    const source = readFileSync(file, 'utf8');
    const ast = parse(source, {
      sourceType: 'unambiguous',
      plugins: ['typescript', 'jsx'],
    });
    const staticRegexNames = collectAnchoredStaticAssetRegexes(ast);

    function visit(node, scope) {
      if (!node || typeof node !== 'object') return;

      const isBlockOrFn = [
        'Program',
        'BlockStatement',
        'FunctionDeclaration',
        'FunctionExpression',
        'ArrowFunctionExpression',
        'ClassMethod',
      ].includes(node.type);

      let nextScope = scope;
      if (isBlockOrFn) {
        const localValidated = analyzeValidatedUrlsInNode(node);
        nextScope = {
          fetchAliases: new Set(scope.fetchAliases),
          validatedUrlVars: new Set([...scope.validatedUrlVars, ...localValidated]),
          resolvedStaticAssets: new Map(scope.resolvedStaticAssets),
          ifAncestors: scope.ifAncestors,
        };
      }

      if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') {
        if (referencesFetchExpr(node.init)) {
          nextScope.fetchAliases.add(node.id.name);
        }
        if (
          node.init?.type === 'CallExpression' &&
          node.init.callee.type === 'Identifier' &&
          node.init.callee.name === 'resolveCampPhotoUrl'
        ) {
          const fp = exprFingerprint(node.init.arguments?.[0]);
          if (fp) nextScope.resolvedStaticAssets.set(node.id.name, fp);
        }
      } else if (
        node.type === 'VariableDeclarator' &&
        node.id.type === 'ObjectPattern' &&
        node.init?.type === 'Identifier' &&
        GLOBAL_FETCH_HOSTS.has(node.init.name)
      ) {
        for (const prop of node.id.properties) {
          if (
            prop.type === 'ObjectProperty' &&
            ((prop.key.type === 'Identifier' && prop.key.name === 'fetch') || getStaticString(prop.key) === 'fetch') &&
            prop.value.type === 'Identifier'
          ) {
            nextScope.fetchAliases.add(prop.value.name);
          }
        }
      }

      if (node.type === 'NewExpression' && node.callee.type === 'Identifier' && FORBIDDEN_CONSTRUCTORS.has(node.callee.name)) {
        violations.push({
          file: rel,
          line: node.loc?.start.line ?? 0,
          message: `disallowed network primitive in camp module: new ${node.callee.name}()`,
        });
      }

      if (node.type === 'CallExpression') {
        const callee = node.callee;
        if (
          callee.type === 'MemberExpression' &&
          callee.object.type === 'Identifier' &&
          callee.object.name === 'navigator' &&
          getMemberPropertyName(callee) === 'sendBeacon'
        ) {
          violations.push({
            file: rel,
            line: node.loc?.start.line ?? 0,
            message: 'disallowed external beacon in camp module: navigator.sendBeacon()',
          });
        } else {
          const isFetchCall =
            isDirectFetchExpr(callee) ||
            (callee.type === 'Identifier' && nextScope.fetchAliases.has(callee.name));
          if (isFetchCall) {
            const guardedStaticExprs = collectGuardedStaticAssetVars(nextScope.ifAncestors, staticRegexNames);
            const allowed = isAllowedFetchTarget(node.arguments?.[0], {
              validatedUrlVars: nextScope.validatedUrlVars,
              resolvedStaticAssets: nextScope.resolvedStaticAssets,
              guardedStaticExprs,
            });
            if (!allowed) {
              violations.push({
                file: rel,
                line: node.loc?.start.line ?? 0,
                message: 'camp module fetch target is outside the allowlist (allowed: ${endpoint}/lens/camp/*, ${endpoint}/lens/vault/photo/*, same-origin validated photo URL, or guarded /lens-plants/* asset)',
              });
            }
          }
        }
      }

      if (node.type === 'IfStatement') {
        visit(node.test, nextScope);
        const consequentScope = { ...nextScope, ifAncestors: [...nextScope.ifAncestors, node] };
        visit(node.consequent, consequentScope);
        if (node.alternate) visit(node.alternate, nextScope);
        return;
      }

      for (const [key, val] of Object.entries(node)) {
        if (key === 'loc' || key === 'start' || key === 'end') continue;
        if (Array.isArray(val)) val.forEach((item) => visit(item, nextScope));
        else if (val && typeof val === 'object' && val.type) visit(val, nextScope);
      }
    }

    visit(ast.program, {
      fetchAliases: new Set(),
      validatedUrlVars: new Set(),
      resolvedStaticAssets: new Map(),
      ifAncestors: [],
    });
  }

  return { files, violations };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = path.resolve(process.argv[2] || fileURLToPath(new URL('..', import.meta.url)));
  const { files, violations } = checkCampFetch(root);
  if (violations.length > 0) {
    for (const v of violations) {
      console.error(`${v.file}:${v.line}: ${v.message}`);
    }
    process.exitCode = 1;
  } else {
    console.log(`Camp fetch allowlist check passed: ${files.length} camp module files checked.`);
  }
}
