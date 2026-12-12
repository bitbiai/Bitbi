import { getCurrentLocale, localeText } from './locale.js?v=__ASSET_VERSION__';

/* ============================================================
   BITBI — Analytics choice
   Cloudflare Web Analytics is inserted only after Agree.
   No decision and Decline do not insert the beacon and do not
   request static.cloudflareinsights.com or /cdn-cgi/rum.
   The choice stays in this browser. It is not sent to a server.
   ============================================================ */

export const CONSENT_STORAGE_KEY = 'bitbi_cookie_consent';

/** Bump when the first-layer banner text changes. Other versions are invalid. */
export const COOKIE_BANNER_TEXT_VERSION = '2026-12-08';

/**
 * How long a stored choice stays valid.
 * Default is 12 months. Set this to 183 * 24 * 60 * 60 * 1000
 * if the 6-month period is selected.
 */
export const COOKIE_CONSENT_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

const PRIVACY_ANCHOR = '#analytics-measurement';
const BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';
// Public Cloudflare Web Analytics site id, same value as publicBeaconId in
// scripts/test-pages-workflow.mjs. Not a credential.
const PUBLIC_WEB_ANALYTICS_SITE_ID = 'd070c325246e4047abe56431281e0588';

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/;

let booted = false;
let activeOnConsent = null;
// True once this tab has seen a valid stored choice. A remote Agree is not
// loaded into a tab that already chose; only a tab still showing the banner is.
let hadStoredChoice = false;

export function readConsentRecord(raw, now = Date.now()) {
    let data;
    try {
        data = JSON.parse(raw);
    } catch {
        return null;
    }
    if (!data || typeof data !== 'object') return null;
    if (data.v !== COOKIE_BANNER_TEXT_VERSION) return null;
    if (typeof data.analytics !== 'boolean') return null;
    if (typeof data.ts !== 'string' || !ISO_TIME.test(data.ts)) return null;
    const time = Date.parse(data.ts);
    if (!Number.isFinite(time)) return null;
    if (time > now + 5 * 60 * 1000) return null;
    if (now - time > COOKIE_CONSENT_MAX_AGE_MS) return null;
    return {
        v: COOKIE_BANNER_TEXT_VERSION,
        ts: data.ts,
        analytics: data.analytics,
    };
}

function privacyHref() {
    return (getCurrentLocale() === 'de' ? '/de/legal/privacy.html' : '/legal/privacy.html') + PRIVACY_ANCHOR;
}

function currentConsent() {
    try {
        return readConsentRecord(localStorage.getItem(CONSENT_STORAGE_KEY));
    } catch {
        return null;
    }
}

function beaconScript() {
    return document.querySelector('script[src*="cloudflareinsights"], script[src*="beacon.min.js"]');
}

function loadBeacon() {
    if (!currentConsent()?.analytics) return;
    insertBeacon();
}

function insertBeacon() {
    if (beaconScript()) return;
    const script = document.createElement('script');
    script.src = BEACON_SRC;
    script.defer = true;
    script.dataset.bitbiAnalytics = 'cloudflare';
    script.setAttribute('data-cf-beacon', JSON.stringify({ token: PUBLIC_WEB_ANALYTICS_SITE_ID }));
    document.head.appendChild(script);
}

function persist(analytics) {
    const record = {
        v: COOKIE_BANNER_TEXT_VERSION,
        ts: new Date().toISOString(),
        analytics: analytics === true,
    };
    try {
        localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record));
    } catch {
        return null;
    }
    activeOnConsent?.(record);
    document.dispatchEvent(new CustomEvent('cookieConsent', { detail: record }));
    return record;
}

function removeBanner() {
    document.getElementById('cookieBanner')?.remove();
}

function dropStoredChoice() {
    try {
        localStorage.removeItem(CONSENT_STORAGE_KEY);
    } catch {
        /* This page still applies Decline when the key cannot be removed. */
    }
}

function commit(analytics) {
    const hadBeacon = Boolean(beaconScript());
    const record = persist(analytics);
    if (record) hadStoredChoice = true;
    if (record?.analytics) {
        loadBeacon();
        removeBanner();
        return;
    }
    if (record) {
        if (hadBeacon) {
            window.location.reload();
            return;
        }
        removeBanner();
        return;
    }
    // The choice still applies on this page when it cannot be stored.
    // Nothing is written, so the next page load does not treat it as consent.
    if (analytics === true) {
        insertBeacon();
        removeBanner();
        return;
    }
    dropStoredChoice();
    if (hadBeacon) {
        window.location.reload();
        return;
    }
    removeBanner();
}

function onStoredChoice(event) {
    if (event.key !== null && event.key !== CONSENT_STORAGE_KEY) return;
    const next = readConsentRecord(event.newValue);
    if (next?.analytics === true) {
        // This tab has not chosen and is still asking. Adopt that Agree here.
        // A tab that already chose does not start measurement from the other tab.
        if (!hadStoredChoice && document.getElementById('cookieBanner')) {
            hadStoredChoice = true;
            removeBanner();
            loadBeacon();
        }
        return;
    }
    if (beaconScript()) window.location.reload();
}

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
}

function showBanner() {
    removeBanner();
    const stored = currentConsent();
    const overlay = element('div', 'cookie-banner');
    overlay.id = 'cookieBanner';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'false');
    overlay.setAttribute('aria-labelledby', 'cookieBannerTitle');
    overlay.setAttribute('aria-describedby', 'cookieBannerDesc');

    const card = element('div', 'cookie-banner__card');
    card.tabIndex = -1;

    const header = element('div', 'cookie-banner__header');
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('class', 'cookie-banner__icon');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('fill', 'none');
    icon.setAttribute('stroke', 'currentColor');
    icon.setAttribute('stroke-width', '2');
    icon.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    path.setAttribute('d', 'M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z');
    icon.append(path);

    const headingWrap = document.createElement('div');
    const title = element('h2', 'cookie-banner__title', localeText('cookie.title'));
    title.id = 'cookieBannerTitle';
    const desc = element('p', 'cookie-banner__desc');
    desc.id = 'cookieBannerDesc';
    desc.append(document.createTextNode(localeText('cookie.intro') + ' '));
    const privacy = element('a', null, localeText('cookie.privacy'));
    privacy.href = privacyHref();
    desc.append(privacy);
    headingWrap.append(title, desc);
    header.append(icon, headingWrap);

    const status = element('p', 'cookie-banner__status');
    status.id = 'cookieChoiceStatus';
    status.textContent = !stored
        ? localeText('cookie.currentNone')
        : (stored.analytics ? localeText('cookie.currentAccepted') : localeText('cookie.currentDeclined'));

    const actions = element('div', 'cookie-banner__actions');
    const decline = element('button', 'cookie-banner__btn cookie-banner__btn--choice', localeText('cookie.decline'));
    decline.type = 'button';
    decline.id = 'ckRejectAll';
    const agree = element('button', 'cookie-banner__btn cookie-banner__btn--choice', localeText('cookie.agree'));
    agree.type = 'button';
    agree.id = 'ckAcceptAll';
    actions.append(decline, agree);

    card.append(header, status, actions);
    overlay.append(card);
    document.body.append(overlay);

    decline.addEventListener('click', () => commit(false));
    agree.addEventListener('click', () => commit(true));

    try {
        card.focus({ preventScroll: true });
    } catch {
        card.focus();
    }
}

function ensureFooterCookieLink() {
    if (document.getElementById('openCookieSettings')) return;
    const link = element('a', 'site-footer__link', localeText('nav.cookieSettings'));
    link.id = 'openCookieSettings';
    link.href = '#openCookieSettings';
    let footer = document.querySelector('footer');
    if (!footer) {
        footer = element('footer', 'site-footer site-footer--cookie-choice');
        const nav = element('nav', 'site-footer__links');
        nav.setAttribute('aria-label', localeText('cookie.label'));
        nav.append(link);
        footer.append(nav);
        document.body.append(footer);
        return;
    }
    const slot = footer.querySelector('.site-footer__links, nav') || footer;
    slot.append(link);
}

function bindOpeners() {
    if (bindOpeners.done) return;
    bindOpeners.done = true;
    document.addEventListener('click', (event) => {
        const opener = event.target?.closest?.('#openCookieSettings, #mobileOpenCookieSettings');
        if (!opener) return;
        event.preventDefault();
        showBanner();
    });
}

function applyChoice() {
    ensureFooterCookieLink();
    const stored = currentConsent();
    if (!stored) {
        if (!document.getElementById('cookieBanner')) showBanner();
        return;
    }
    hadStoredChoice = true;
    activeOnConsent?.(stored);
    document.dispatchEvent(new CustomEvent('cookieConsent', { detail: stored }));
    if (stored.analytics) loadBeacon();
}

function onPageChange() {
    ensureFooterCookieLink();
    const stored = currentConsent();
    if (!stored) {
        if (!document.getElementById('cookieBanner')) showBanner();
        return;
    }
    if (stored.analytics) loadBeacon();
}

export function initCookieConsent(options = {}) {
    if (options.onConsent) activeOnConsent = options.onConsent;
    bindOpeners();
    ensureFooterCookieLink();
    if (booted) {
        onPageChange();
        return;
    }
    booted = true;
    window.addEventListener('bitbi:page-change', onPageChange);
    window.addEventListener('storage', onStoredChoice);
    applyChoice();
}
