const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(path.join(__dirname, '..', 'js/shared/cookie-consent.js'), 'utf8');
const version = source.match(/COOKIE_BANNER_TEXT_VERSION = '([^']+)'/)[1];

test.use({ timezoneId: 'Pacific/Honolulu' });

async function watchAnalytics(page) {
  const hits = [];
  await page.route(/cloudflareinsights\.com|\/cdn-cgi\/rum/, async (route) => {
    const request = route.request();
    hits.push({ url: request.url(), method: request.method() });
    if (request.url().includes('beacon.min.js')) {
      await route.fulfill({ status: 200, contentType: 'application/javascript', body: 'void 0;' });
      return;
    }
    await route.fulfill({ status: 204, body: '' });
  });
  return hits;
}

async function buttonParity(page) {
  return page.locator('#ckRejectAll').evaluate((decline) => {
    const agree = document.getElementById('ckAcceptAll');
    const declineStyle = getComputedStyle(decline);
    const agreeStyle = getComputedStyle(agree);
    const declineBox = decline.getBoundingClientRect();
    const agreeBox = agree.getBoundingClientRect();
    return {
      sameWidth: Math.abs(declineBox.width - agreeBox.width) < 1,
      sameHeight: Math.abs(declineBox.height - agreeBox.height) < 1,
      sameSize: declineStyle.fontSize === agreeStyle.fontSize,
      sameWeight: declineStyle.fontWeight === agreeStyle.fontWeight,
      sameFamily: declineStyle.fontFamily === agreeStyle.fontFamily,
      sameColor: declineStyle.color === agreeStyle.color,
      sameBackground: declineStyle.backgroundColor === agreeStyle.backgroundColor,
      declineOpacity: declineStyle.opacity,
      agreeFocused: document.activeElement === agree,
      declineHeight: declineBox.height,
    };
  });
}

test('first visit loads no Cloudflare analytics in either locale', async ({ page }) => {
  const hits = await watchAnalytics(page);
  const posts = [];
  page.on('request', (request) => {
    const body = request.postData() || '';
    if (body.includes('bitbi_cookie_consent') || body.includes(version)) posts.push(request.url());
  });

  for (const [pathName, declineLabel, agreeLabel, privacyHref] of [
    ['/', 'Decline', 'Agree', '/legal/privacy.html#analytics-measurement'],
    ['/de/', 'Ablehnen', 'Zustimmen', '/de/legal/privacy.html#analytics-measurement'],
  ]) {
    await page.goto(pathName);
    await expect(page.locator('#cookieBanner')).toBeVisible();
    await expect(page.locator('#ckRejectAll')).toHaveText(declineLabel);
    await expect(page.locator('#ckAcceptAll')).toHaveText(agreeLabel);
    await expect(page.locator('#ckAnalytics, #ckMarketing, #ckCustomize')).toHaveCount(0);
    await expect(page.locator('#cookieChoiceStatus')).toHaveText(pathName === '/' ? 'Current: no choice' : 'Aktuell: keine Entscheidung');
    await expect(page.locator('#cookieBanner a')).toHaveAttribute('href', privacyHref);
    await expect(page.locator('#cookieBannerDesc')).toHaveText(pathName === '/'
      ? 'Cloudflare, Inc. (USA) measures audience and performance (page views, loading times, device and browser data) only after you agree. Consent is voluntary and can be withdrawn at any time. Privacy notice, section 10.2'
      : 'Cloudflare, Inc. (USA) misst Reichweite und Leistung (Seitenaufrufe, Ladezeiten, Geräte- und Browserdaten) nur nach Ihrer Zustimmung. Die Einwilligung ist freiwillig und jederzeit widerrufbar. Datenschutzerklärung, Abschnitt 10.2');
    const parity = await buttonParity(page);
    expect(parity).toMatchObject({
      sameWidth: true,
      sameHeight: true,
      sameSize: true,
      sameWeight: true,
      sameFamily: true,
      sameColor: true,
      sameBackground: true,
      declineOpacity: '1',
      agreeFocused: false,
    });
    expect(parity.declineHeight).toBeGreaterThanOrEqual(44);
    expect(await page.locator('script[src*="cloudflareinsights"], script[src*="beacon.min.js"]').count()).toBe(0);
  }

  expect(hits).toEqual([]);
  expect(posts).toEqual([]);
});

test('pricing and canvas show the choice and the footer link before any analytics request', async ({ page }) => {
  const hits = await watchAnalytics(page);
  for (const pathName of ['/pricing.html', '/de/pricing.html', '/canvas/', '/de/canvas/']) {
    await page.goto(pathName);
    await expect(page.locator('#cookieBanner')).toBeVisible();
    await expect(page.locator('footer #openCookieSettings')).toBeVisible();
    await expect(page.locator('#ckAnalytics')).toHaveCount(0);
  }
  expect(hits).toEqual([]);
});

test('decline stores the choice and agree inserts exactly one beacon', async ({ page }) => {
  const hits = await watchAnalytics(page);
  await page.goto('/');
  await page.locator('#ckRejectAll').click();
  await expect(page.locator('#cookieBanner')).toHaveCount(0);
  const declined = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), 'bitbi_cookie_consent');
  expect(declined).toEqual({ v: version, ts: expect.any(String), analytics: false });
  expect(declined.ts).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  expect(declined.uid).toBeUndefined();
  expect(hits).toEqual([]);

  await page.evaluate((key) => localStorage.removeItem(key), 'bitbi_cookie_consent');
  await page.reload();
  await page.locator('#ckAcceptAll').click();
  await expect.poll(() => hits.length).toBe(1);
  expect(hits[0].url).toContain('https://static.cloudflareinsights.com/beacon.min.js');
  expect(hits[0].method).toBe('GET');
  await expect(page.locator('script[data-bitbi-analytics="cloudflare"]')).toHaveCount(1);
  const agreed = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), 'bitbi_cookie_consent');
  expect(agreed.analytics).toBe(true);
  expect(agreed.v).toBe(version);

  await page.locator('#openCookieSettings').click();
  await expect(page.locator('#ckAnalytics')).toHaveCount(0);
  await expect(page.locator('#cookieChoiceStatus')).toHaveText('Current: accepted');
  await page.locator('#ckRejectAll').click();
  await page.waitForLoadState('domcontentloaded');
  expect(hits).toHaveLength(1);
  await expect(page.locator('script[src*="cloudflareinsights"], script[src*="beacon.min.js"]')).toHaveCount(0);
  await page.locator('#openCookieSettings').click();
  await expect(page.locator('#cookieChoiceStatus')).toHaveText('Current: declined');
  const withdrawn = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), 'bitbi_cookie_consent');
  expect(withdrawn.analytics).toBe(false);
});

test('soft navigation keeps the banner and a consented beacon without a second request', async ({ page }) => {
  const hits = await watchAnalytics(page);
  await page.goto('/legal/terms.html');
  await expect(page.locator('#cookieBanner')).toBeVisible();
  await page.evaluate(() => { window.__bitbiSoftNavMark = 1; });
  await page.locator('#cookieBanner a[href*="#analytics-measurement"]').click();
  await expect(page).toHaveURL(/\/legal\/privacy\.html$/);
  await expect(page.locator('#analytics-measurement')).toBeVisible();
  await expect(page.locator('#cookieBanner')).toBeVisible();
  expect(await page.evaluate(() => window.__bitbiSoftNavMark)).toBe(1);
  expect(hits).toEqual([]);

  await page.locator('#ckAcceptAll').click();
  await expect.poll(() => hits.length).toBe(1);
  await page.locator('footer a[href="imprint.html"]').click();
  await expect(page).toHaveURL(/\/legal\/imprint\.html$/);
  expect(await page.evaluate(() => window.__bitbiSoftNavMark)).toBe(1);
  await expect(page.locator('#cookieBanner')).toHaveCount(0);
  await expect(page.locator('script[data-bitbi-analytics="cloudflare"]')).toHaveCount(1);
  expect(hits).toHaveLength(1);

  await page.locator('#openCookieSettings').click();
  await page.locator('#ckRejectAll').click();
  await page.waitForLoadState('domcontentloaded');
  expect(hits).toHaveLength(1);
  await expect(page.locator('script[data-bitbi-analytics="cloudflare"]')).toHaveCount(0);
});

test('expired and superseded choices are asked again and do not load analytics', async ({ page }) => {
  const hits = await watchAnalytics(page);
  await page.addInitScript((bannerVersion) => {
    localStorage.setItem('bitbi_cookie_consent', JSON.stringify({
      v: bannerVersion,
      ts: new Date(Date.now() - (366 * 24 * 60 * 60 * 1000)).toISOString(),
      analytics: true,
    }));
  }, version);
  await page.goto('/');
  await expect(page.locator('#cookieBanner')).toBeVisible();
  expect(hits).toEqual([]);

  await page.evaluate(() => {
    localStorage.setItem('bitbi_cookie_consent', JSON.stringify({
      v: '1',
      ts: new Date().toISOString(),
      analytics: true,
      marketing: true,
    }));
  });
  await page.reload();
  await expect(page.locator('#cookieBanner')).toBeVisible();
  await expect(page.locator('script[src*="cloudflareinsights"], script[src*="beacon.min.js"]')).toHaveCount(0);
  expect(hits).toEqual([]);
});
