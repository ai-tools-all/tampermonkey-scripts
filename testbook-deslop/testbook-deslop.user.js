// ==UserScript==
// @name         Testbook Deslop (content only + copy unlock)
// @namespace    https://github.com/abhishek/testbook-deslop
// @version      1.4.1
// @description  Hides Testbook chrome, promos, popups, ads and footers; keeps one background loop that kills overlays injected later; restores text selection and copy.
// @author       abhishek
// @match        https://testbook.com/*
// @match        https://*.testbook.com/*
// @run-at       document-start
// @noframes
// @grant        none
// @updateURL    https://raw.githubusercontent.com/ai-tools-all/tampermonkey-scripts/main/testbook-deslop/testbook-deslop.user.js
// @downloadURL  https://raw.githubusercontent.com/ai-tools-all/tampermonkey-scripts/main/testbook-deslop/testbook-deslop.user.js
// @supportURL   https://github.com/ai-tools-all/tampermonkey-scripts/issues
// ==/UserScript==

(function () {
  'use strict';

  // A leftover copy of an older build could die mid-startup (v1.1 threw on
  // observe(null) before the DOM existed) while leaving a bare `true` behind.
  // So the guard is a live-instance record, not a boolean: only an instance
  // that actually installed itself may make a later copy bail out.
  const KEY = '__testbookDeslop';
  const prev = window[KEY];
  if (prev && prev.alive) return;
  const INSTANCE = (window[KEY] = { alive: true, version: '1.4.1', installedAt: Date.now() });

  // At @run-at document-start (Chrome, Tampermonkey) there is no <html> yet:
  // document.documentElement is null, document.head is null, document.body is
  // null. Nothing here may assume otherwise, and nothing may throw: a single
  // exception would abort the rest of this file before the DOM ever exists.
  const state = { css: false, booted: false };

  /* ------------------------------------------------------------------ *
   * 1. Static kill list — everything here is not question content.
   * ------------------------------------------------------------------ */
  const CSS = `
    /* --- fixed site chrome --- */
    .top-header,                                    /* nav bar, z=1000 */
    .nav-container, .nav-menu, .nav-links-container,
    .dropdown--web, .btn--language,                 /* floating language picker, z=1999 */
    #tbStrip, .tb-strip,                            /* fixed announcement strip, z=999999 */

    /* --- sticky signup nags --- */
    #signup-sticky-bottom, .sticky-signup,          /* bottom sticky signup bar, z=999 */

    /* --- in-page promos --- */
    .signup-banner,                                 /* "India's #1 Learning Platform" block */
    .super-banner, .super-banner--mcq,              /* "Super Teachers" / ebook ad card */
    .super-banner--mcq .banner-container,
    .section__free-tests,                           /* "Free Tests / View all Free tests" promo */
    .section__suggested-ts,                         /* "Suggested Test Series" pass promos */
    .latest-updates,                                /* "Latest <exam> Updates" feed */
    .pyp-view-all,                                  /* "View all ... Papers" CTA band */
    .solution .buttons-container,                   /* PDF / Share band under the solution */
    .download-app-btn, .get-app, .app-download,

    /* --- popups / modals / overlays --- */
    #landing-popup, #leaving-popup,                 /* iframed login popups */
    .modal, .modal-backdrop, .modal-content,
    /* :not(body) matters: <body class="modal-show"> matches [class*="modal"] */
    [id*="popup"]:not(body):not(html), [class*="popup"]:not(body):not(html),
    [id*="modal"]:not(body):not(html), [class*="modal"]:not(body):not(html),
    [id*="overlay"]:not(body):not(html), [class*="overlay"]:not(body):not(html),
    [id*="backdrop"]:not(body):not(html), [class*="backdrop"]:not(body):not(html),

    /* --- webmanage / ads / push prompts / trackers --- */
    #webengage-notification-inbox-container,
    iframe[src*="webengage"], iframe[src*="creative-login"],
    #webpush-onsite, iframe[id*="webpush"], iframe[id*="push-onsite"],
    [id*="onesignal"], [class*="onesignal"],
    .adsbygoogle, ins.adsbygoogle, [id^="div-gpt-ad"], [id^="google_ads"],
    [id*="cookie"], [class*="cookie"], [id*="consent"], [class*="consent"],

    /* --- share / social nags --- */
    .qna-card__actions, .tb-share-cta-inline, .tb-share-cta-btn, .ui-js-native-share,

    /* --- SEO link-farm footers --- */
    .sub-footer, .primary-footer, .footer-wrapper, .category-container, .links-container
    {
      display: none !important;
      visibility: hidden !important;
      pointer-events: none !important;
    }

    /* --- reclaim the space the fixed header reserved (99-110px) --- */
    .main-container { margin-top: 0 !important; padding-top: 0 !important; }
    body { padding-top: 0 !important; }

    /* --- never let a popup lock scrolling again --- */
    html, body { overflow-y: auto !important; }
    body.modal-show { overflow-y: auto !important; }

    /* --- allow selecting and copying --- */
    html, body, * {
      -webkit-user-select: text !important;
      -moz-user-select: text !important;
      -ms-user-select: text !important;
      user-select: text !important;
      -webkit-touch-callout: default !important;
    }
    *::selection { background: #b6d7ff !important; color: #000 !important; }
  `;

  function injectCSS() {
    if (state.css) return true;
    const doc = document;
    const root = doc.head || doc.documentElement;
    if (!root) return false;                      // parser has not made <html> yet
    if (doc.getElementById('tb-deslop-style')) { state.css = true; return true; }
    const style = doc.createElement('style');
    style.id = 'tb-deslop-style';
    style.textContent = CSS;
    root.appendChild(style);
    state.css = true;
    return true;
  }

  function retry(fn, label) {
    let tries = 0;
    const tick = () => {
      try { if (fn()) return true; } catch (e) { /* keep waiting */ }
      if (++tries > 1200) return false;           // ~2 minutes at 100ms
      return undefined;
    };
    if (tick() !== undefined) return;             // done or gave up immediately
    const timer = setInterval(() => {
      if (tick() !== undefined) clearInterval(timer);
    }, 100);
  }

  /* ------------------------------------------------------------------ *
   * 2. Copy unlock. Capture-phase listeners registered first stop the
   *    page's own copy/selectstart/contextmenu handlers from running;
   *    we never call preventDefault, so the browser default still works.
   * ------------------------------------------------------------------ */
  const COPY_EVENTS = ['copy', 'cut', 'selectstart', 'contextmenu', 'dragstart', 'beforecopy', 'beforecut'];

  function unlockCopy() {
    COPY_EVENTS.forEach((type) => {
      window.addEventListener(type, (e) => { e.stopImmediatePropagation(); }, true);
      document.addEventListener(type, (e) => { e.stopImmediatePropagation(); }, true);
    });

    ['oncopy', 'oncut', 'oncontextmenu', 'onselectstart', 'ondragstart'].forEach((prop) => {
      try { document[prop] = null; } catch (_) {}
      try { window[prop] = null; } catch (_) {}
    });

    window.addEventListener('keydown', (e) => {
      const k = (e.key || '').toLowerCase();
      if ((e.metaKey || e.ctrlKey) && (k === 'c' || k === 'x' || k === 'a')) {
        e.stopImmediatePropagation();
      }
    }, true);
  }

  /* ------------------------------------------------------------------ *
   * 3. Background loop — delayed leave-intent popups, webengage surveys
   *    and app interstitials arrive after load, so sweep forever.
   * ------------------------------------------------------------------ */
  const ANNOYING = /(popup|modal|overlay|backdrop|lightbox|interstitial|paywall|login-?wall|signup|sign-?up|subscribe|newsletter|app-?download|get-?app|banner|advert|adsbygoogle|sponsor|promo|cookie|consent|gdpr|notif|webengage|webpush|onesignal|chat|intercom|survey|sticky)/i;

  const CONTENT = /(answer-card|solution-card|questionBody|solution|ques-container|main-container|breadcrumbs|relatedQuestion|next-prev)/i;

  const SKIP_TAGS = 'SCRIPT,STYLE,LINK,META,HEAD,NOSCRIPT,BR,SVG,USE,PATH';

  function signature(el) {
    let s = '';
    if (el.id) s += ' ' + el.id;
    if (typeof el.className === 'string' && el.className) s += ' ' + el.className;
    const role = el.getAttribute && el.getAttribute('role');
    const aria = el.getAttribute && el.getAttribute('aria-modal');
    if (role) s += ' ' + role;
    if (aria) s += ' ' + aria;
    return s;
  }

  function kill(el) {
    if (!el || !el.style) return false;
    if (el === document.body || el === document.documentElement) return false;
    if (el.querySelector && el.querySelector('#main-container, .questionBody, .solution')) return false;
    el.style.setProperty('display', 'none', 'important');
    el.style.setProperty('visibility', 'hidden', 'important');
    el.style.setProperty('pointer-events', 'none', 'important');
    el.setAttribute('data-tb-deslop', '1');
    return true;
  }

  function looksLikeOverlay(el) {
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed' && cs.position !== 'sticky') return false;
    const z = parseInt(cs.zIndex, 10);
    if (!Number.isFinite(z) || z < 900) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 60 || r.height < 20) return false;
    const wide = r.width >= window.innerWidth * 0.6;
    const tall = r.height >= window.innerHeight * 0.5;
    const edgeBand = wide && r.height <= window.innerHeight * 0.5 &&
                     (r.top <= 8 || r.bottom >= window.innerHeight - 8);
    return wide && (tall || edgeBand);
  }

  function sweep() {
    if (!document.body) return;
    try {
      // 3a. named offenders, wherever they are
      document.querySelectorAll(
        '[id*="popup"],[class*="popup"],[id*="modal"],[class*="modal"],' +
        '[class*="overlay"],[class*="backdrop"],[class*="sticky"],' +
        '[id*="tbStrip"],[class*="tb-strip"],iframe[src*="webengage"],' +
        '[id*="webpush"],[id*="onesignal"],ins.adsbygoogle,[class*="adsbygoogle"]'
      ).forEach((el) => {
        if (el.closest('[data-tb-deslop]')) return;
        if (CONTENT.test(signature(el))) return;
        kill(el);
      });

      // 3b. anonymous overlays: fixed/sticky + high z-index + viewport-sized
      document.querySelectorAll('body > *, body > * > *').forEach((el) => {
        if (SKIP_TAGS.includes(el.tagName)) return;
        if (CONTENT.test(signature(el))) return;
        if (!looksLikeOverlay(el)) return;
        if (ANNOYING.test(signature(el)) || el.tagName === 'IFRAME' || !el.textContent.trim()) kill(el);
      });

      // 3c. undo the scroll lock the popups leave behind
      if (document.body.classList.contains('modal-show')) {
        const liveOverlay = [...document.querySelectorAll('body *')].some(
          (el) => el.getAttribute('data-tb-deslop') !== '1' && looksLikeOverlay(el)
        );
        if (!liveOverlay) {
          document.body.classList.remove('modal-show');
          document.documentElement.style.removeProperty('overflow');
          document.body.style.removeProperty('overflow');
        }
      }
    } catch (_) { /* never let one bad node stop the sweep */ }
  }

  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; sweep(); });
  }

  /* ------------------------------------------------------------------ *
   * 4. Boot
   * ------------------------------------------------------------------ */
  unlockCopy();                 // window exists at document-start, always safe
  retry(injectCSS, 'style');

  function boot() {
    if (state.booted) return;
    if (!document.documentElement) return;       // not parsed yet, retry later
    state.booted = true;
    injectCSS();
    sweep();
    try {
      new MutationObserver(schedule).observe(document.documentElement, {
        childList: true, subtree: true, attributes: true,
        attributeFilter: ['class', 'style', 'id']
      });
    } catch (_) {}
    setInterval(sweep, 700);                     // belt and braces for delayed popups
    window.addEventListener('load', sweep);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return true;
  }

  retry(boot, 'boot');
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { retry(boot, 'boot'); }, { once: true });
  }
  window.addEventListener('load', () => { retry(boot, 'boot'); });
})();
