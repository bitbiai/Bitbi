import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

function htmlFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (['node_modules', 'docs', '.git', 'playwright-report', 'test-results', 'candidate', '_site'].includes(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) htmlFiles(path, out);
    else if (name.endsWith('.html')) out.push(path);
  }
  return out;
}

test('every site page has a footer Cookie Settings control', () => {
  const missing = htmlFiles(root)
    .map((file) => relative(root, file))
    .filter((file) => !readFileSync(join(root, file), 'utf8').includes('id="openCookieSettings"'));
  assert.deepEqual(missing, []);
});

test('analytics consent does not observe or preload the beacon', () => {
  const source = readFileSync(join(root, 'js/shared/cookie-consent.js'), 'utf8');
  assert.doesNotMatch(source, /MutationObserver|isLikelyEU|beacon\.min\.js\/v/);
  assert.match(source, /COOKIE_BANNER_TEXT_VERSION/);
  assert.match(source, /COOKIE_CONSENT_MAX_AGE_MS = 365 \* 24 \* 60 \* 60 \* 1000/);
  assert.match(source, /static\.cloudflareinsights\.com\/beacon\.min\.js/);
  const loadAt = source.indexOf('function loadBeacon');
  const srcAt = source.indexOf('script.src = BEACON_SRC');
  assert.ok(loadAt !== -1 && srcAt > loadAt);
});
