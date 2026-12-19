// ==UserScript==
// @name         X Search Collector
// @namespace    https://github.com/ai-tools-all/tampermonkey-scripts
// @version      1.1.1
// @description  Save rendered search posts locally on demand and export them as JSON.
// @homepageURL  https://github.com/ai-tools-all/tampermonkey-scripts/tree/main/x-search-collector
// @match        https://x.com/search
// @match        https://x.com/search?*
// @match        https://twitter.com/search
// @match        https://twitter.com/search?*
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_listValues
// @updateURL    https://raw.githubusercontent.com/ai-tools-all/tampermonkey-scripts/main/x-search-collector/x-search-collector.user.js
// @downloadURL  https://raw.githubusercontent.com/ai-tools-all/tampermonkey-scripts/main/x-search-collector/x-search-collector.user.js
// ==/UserScript==

(function () {
  'use strict';

  const prefix = 'post:v1:';
  const cardSelector = 'article[data-testid="tweet"], div[role="article"]';

  function searchQuery() {
    const url = new URL(location.href);
    if (!['https://x.com', 'https://twitter.com'].includes(url.origin) ||
        url.pathname !== '/search') return '';
    return url.searchParams.get('q')?.trim() || '';
  }

  const label = node => node?.innerText?.trim() || '';
  const attr = (node, key) => node?.getAttribute(key) || '';
  const compact = object => Object.fromEntries(Object.entries(object).filter(([, value]) =>
    value !== '' && value != null && (!Array.isArray(value) || value.length)));

  // Keep the literal attribute as well as its resolved web URL. Never fetch it.
  function web(raw) {
    if (!raw) return;
    try {
      const url = new URL(raw, location.href);
      if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url;
    } catch { /* malformed attribute */ }
  }

  function linkData(node) {
    const href = attr(node, 'href') || attr(node, 'data-href');
    const url = web(href);
    if (!url) return;
    return compact({ href, url: url.href, label: label(node), title: attr(node, 'title'),
      ariaLabel: attr(node, 'aria-label'), expandedUrl: web(attr(node, 'data-expanded-url')) && attr(node, 'data-expanded-url') });
  }

  function imageData(node) {
    const source = attr(node, 'src');
    const srcset = attr(node, 'srcset');
    return compact({
      src: web(source) && source, currentSrc: web(node.currentSrc)?.href,
      srcset: srcset && !/(?:blob|data):/i.test(srcset) ? srcset : undefined,
      alt: node.getAttribute('alt') ?? undefined, title: attr(node, 'title'),
      width: attr(node, 'width'), height: attr(node, 'height')
    });
  }

  function mediaData(node) {
    const video = node.tagName === 'VIDEO';
    const wrapper = node.closest('a[href], [data-href]:not([role="article"])');
    const href = attr(wrapper, 'href') || attr(wrapper, 'data-href');
    const poster = attr(node, 'poster');
    const sources = video ? Array.from(node.querySelectorAll('source'), source => {
      const src = attr(source, 'src');
      return web(src) && compact({ src, type: attr(source, 'type') });
    }).filter(Boolean) : [];
    return compact({ kind: video ? 'video' : 'image', ...imageData(node),
      href: web(href) && href, poster: web(poster) && poster, sources,
      ariaLabel: attr(node, 'aria-label') || attr(node.closest('[role="group"]'), 'aria-label'),
      durationSeconds: video && Number.isFinite(node.duration) ? node.duration : undefined,
      pixelWidth: node.videoWidth || node.naturalWidth || undefined,
      pixelHeight: node.videoHeight || node.naturalHeight || undefined });
  }

  // Only exact integers are counts. Keep abbreviated/localized strings verbatim.
  function numberFrom(value) {
    const match = value.match(/^\s*(\d{1,3}(?:,\d{3})+|\d+)(?=\s|$)(?!\s+(?:\d|[KMB]\b))/i);
    if (!match) return;
    const n = Number(match[1].replaceAll(',', ''));
    if (Number.isSafeInteger(n)) return n;
  }

  function metricsFor(all, summary) {
    const metrics = {};
    const kinds = new Map(Object.entries({
      reply: 'replies', retweet: 'reposts', unretweet: 'reposts', repost: 'reposts',
      like: 'likes', unlike: 'likes', bookmark: 'bookmarks', removeBookmark: 'bookmarks',
      view: 'views', views: 'views', quote: 'quotes', share: 'shares'
    }));
    for (const match of summary.matchAll(/(?:^|,\s*|\s+)([\d,.]+[KMB]?\s+(repl(?:y|ies)|reposts?|retweets?|likes?|bookmarks?|views?|quotes?|shares?))\b/gi)) {
      const name = match[2].toLowerCase().replace(/^replies$/, 'reply').replace(/s$/, '');
      const key = kinds.get(name);
      if (key) metrics[key] = compact({ summaryLabel: match[1], count: numberFrom(match[1]) });
    }
    for (const node of all('[data-engagement-action], [data-testid], a[href*="/analytics"]')) {
      const kind = kinds.get(attr(node, 'data-engagement-action') || attr(node, 'data-testid'))
        || (attr(node, 'href').endsWith('/analytics') && 'views');
      if (!kind) continue;
      const control = node.matches('button, a, [role="button"]') ? node :
        node.querySelector('button, a, [role="button"]') || node;
      const ariaLabel = attr(control, 'aria-label') || attr(node, 'aria-label');
      const display = label(control);
      const detail = compact({ ariaLabel, display, count: numberFrom(ariaLabel) ?? numberFrom(display) });
      if (Object.keys(detail).length) metrics[kind] = { ...detail, ...metrics[kind] };
    }
    return metrics;
  }

  const authorSelector = '[id$="-author"], [data-testid="User-Name"]';
  const textSelector = '[id$="-text"], [data-testid="tweetText"]';
  const quoteSelector = '[data-testid="quoteTweet"], [data-testid="quotedTweet"], div[role="link"]';

  function readPost(card, depth = 0) {
    // Some quote wrappers are links, others contain a complete inner article.
    const children = Array.from(card.querySelectorAll(cardSelector + ', ' + quoteSelector))
      .filter(node => node.matches(cardSelector) || node.matches('[data-testid="quoteTweet"], [data-testid="quotedTweet"]')
        || node.querySelector(authorSelector + ', ' + textSelector + ', a[href] time, a[id$="-time"]'));
    const roots = children.filter(node => !children.some(other => other !== node && other.contains(node)));
    const all = selector => Array.from(card.querySelectorAll(selector))
      .filter(node => !roots.some(child => child.contains(node)));
    const own = selector => all(selector)[0];
    const time = own('a[id$="-time"], a[href] time');
    const timeLink = time?.closest('a[href]');
    const href = attr(card, 'data-href') || attr(timeLink, 'href')
      || attr(own(':scope > a[aria-hidden="true"][href]'), 'href');
    const url = web(href);
    const match = url && ['https://x.com', 'https://twitter.com'].includes(url.origin)
      && /^\/([\w]{1,15})\/status\/(\d+)(?:\/(?:photo|video)\/\d+)?\/?$/.exec(url.pathname);
    if (!match && (!depth || href)) return;
    const identity = match ? { id: match[2], url: `https://x.com/${match[1].toLowerCase()}/status/${match[2]}`,
      handle: '@' + match[1], permalink: href } : {};
    const author = own(authorSelector);
    const body = own(textSelector);
    if (!match && !author && !body) return;
    const profile = author?.querySelector('a[href]:not([href*="/status/"])');
    const displayHandle = Array.from(author?.querySelectorAll('[dir="ltr"], a[href]') || [])
      .map(label).find(value => /^@[a-z0-9_]{1,15}$/i.test(value));
    const avatar = own('[data-post-avatar] img, [data-testid^="UserAvatar"] img, [data-testid="Tweet-User-Avatar"] img')
      || all('a[href] img').find(img => attr(img, 'alt').toLowerCase() === identity.handle?.toLowerCase());
    const badges = author ? Array.from(author.querySelectorAll(
      'svg[aria-label], [role="img"][aria-label], [role="button"][aria-label], img[alt], [data-testid*="verified" i][title]'),
      node => attr(node, 'aria-label') || attr(node, 'title') || attr(node, 'alt')).filter(Boolean) : [];
    const anchors = all('a[href]').filter(node => !roots.some(child => node.contains(child)));
    const links = anchors.map(linkData).filter(Boolean);
    const entityLinks = anchors.filter(node => body?.contains(node) ||
      node.closest('[id$="-reply"], [data-testid="replyContext"]')).map(linkData).filter(Boolean);
    const localAttr = name => {
      const node = body?.closest('[' + name + ']');
      return node && card.contains(node) ? attr(node, name) : '';
    };
    const text = label(body);
    const inlineImages = body ? all('img[alt]').filter(img => body.contains(img)).map(imageData) : [];
    const entities = (pattern, prefix) => [...new Set([
      ...Array.from(text.matchAll(pattern), m => m[1]),
      ...entityLinks.filter(link => link.label?.startsWith(prefix) && !/\s/.test(link.label)).map(link => link.label)
    ])];
    const media = all('img, video').filter(node => node !== avatar && !author?.contains(node)
      && !body?.contains(node) && !node.closest('[data-post-avatar], [data-testid^="UserAvatar"], [data-testid="Tweet-User-Avatar"]')
      && (node.tagName === 'VIDEO' || node.closest('[id$="-attachments"], [data-testid="tweetPhoto"], [data-testid="card.wrapper"], a[href*="/photo/"]')
        || attr(node, 'src').includes('/media/'))).map(mediaData);
    const counts = own('[id$="-counts"]') || all('[role="group"][aria-label]')
      .find(group => !group.closest('[id$="-attachments"], [data-testid="videoPlayer"]')
        && !/^(video|image|gif)$/i.test(attr(group, 'aria-label')));
    const engagement = attr(counts, 'aria-label');
    const metrics = metricsFor(all, engagement);
    const context = {};
    const contextLinks = {};
    for (const [name, selector] of Object.entries({
      social: '[id$="-social"], [data-testid="socialContext"]',
      reply: '[id$="-reply"], [data-testid="replyContext"]',
      promoted: '[id$="-promoted"], [data-testid="placementTracking"] [data-testid="promotedIndicator"]',
      audience: '[id$="-exclusivity"]', warning: '[id$="-tombstone"]',
      source: '[data-testid="sourceLabel"]', location: '[data-testid="place"]',
      preview: '[data-testid="card.wrapper"]', poll: '[data-testid="cardPoll"]'
    })) {
      const node = own(selector);
      if (!node || roots.some(child => node.contains(child))) continue;
      const value = label(node) || attr(node, 'aria-label');
      if (value) context[name] = value;
      const related = anchors.filter(anchor => node.contains(anchor) || anchor.contains(node))
        .map(linkData).filter(Boolean);
      if (related.length) contextLinks[name] = related;
    }
    const quotes = depth >= 3 ? [] : roots.map(root =>
      readPost(root.matches(cardSelector) ? root : root.querySelector(cardSelector) || root, depth + 1)
    ).filter(Boolean);
    return compact({
      ...identity, author: label(author?.querySelector('a [dir="auto"]') || profile || author).split('\n')[0],
      profile: linkData(profile), displayHandle,
      avatar: avatar && imageData(avatar), badges: [...new Set(badges)],
      text, inlineImages, language: localAttr('lang'), direction: localAttr('dir'),
      postedAt: attr(time, 'datetime') || attr(time?.querySelector('time'), 'datetime'),
      timeLabel: label(time), timeTitle: attr(time, 'title') || attr(timeLink, 'title'),
      timeAriaLabel: attr(timeLink, 'aria-label'), engagement,
      metrics: Object.keys(metrics).length ? metrics : undefined,
      context: Object.keys(context).length ? context : undefined,
      contextLinks: Object.keys(contextLinks).length ? contextLinks : undefined,
      links, mentions: entities(/(?:^|[^\w@])(@[\w]{1,15})\b/g, '@'),
      hashtags: entities(/(?:^|[^\p{L}\p{N}_])(#[\p{L}\p{M}\p{N}_]+)/gu, '#'), media, quotes
    });
  }

  // Retain first observations, fill nested gaps and union repeated collections.
  function enrich(target, incoming) {
    for (const [key, value] of Object.entries(incoming)) {
      if (Array.isArray(value) && (target[key] == null || target[key] === '')) target[key] = [];
      const old = target[key];
      if (old == null || old === '') target[key] = value;
      else if (Array.isArray(old) && Array.isArray(value)) {
        for (const [index, item] of value.entries()) {
          if (typeof item !== 'object') {
            if (!old.includes(item)) old.push(item);
            continue;
          }
          const existing = old.find((prior, i) => {
            if (key === 'quotes') {
              if (prior.id && item.id) return prior.id === item.id;
              return item.text && prior.text === item.text && prior.author === item.author;
            }
            if (key === 'inlineImages') return prior.alt === item.alt && prior.src === item.src;
            if (item.href && !item.kind) return prior.href === item.href && prior.label === item.label;
            return prior.kind === item.kind && (item.src && prior.src === item.src ||
              item.poster && prior.poster === item.poster || (i === index &&
                (!prior.src || !item.src) && (!prior.poster || !item.poster)));
          });
          if (existing) enrich(existing, item);
          else old.push(item);
        }
      } else if (typeof old === 'object' && typeof value === 'object') enrich(old, value);
    }
    return target;
  }

  function save(post, query) {
    const key = prefix + post.id;
    const previous = GM_getValue(key, null);
    const before = JSON.stringify(previous);
    const record = previous || { capturedAt: new Date().toISOString(), queries: [] };
    enrich(record, { ...post, queries: [query] });
    if (JSON.stringify(record) !== before) GM_setValue(key, record);
    return !previous;
  }

  const keys = () => GM_listValues().filter(key => key.startsWith(prefix));
  const host = document.createElement('div');
  const panel = host.attachShadow({ mode: 'closed' });
  panel.innerHTML = `
    <style>
      :host { position:fixed; bottom:16px; right:12px; z-index:9999; }
      section { font:14px/1.45 system-ui; color:white; background:#15202b;
        padding:12px; border:1px solid #647687; border-radius:14px;
        width:min(265px,calc(100vw - 52px)); box-shadow:0 4px 18px #0003; }
      p { margin:4px 0 10px; font-size:12px; color:#d1deea; overflow-wrap:anywhere; }
      button { cursor:pointer; padding:7px 12px; border:0; border-radius:18px;
        background:white; color:#15202b; font-weight:600; }
      #toggle { background:#85d5ff; }
    </style>
    <section aria-label="X search collector">
      <strong aria-live="polite"></strong>
      <p>Only rendered posts as you scroll. Results may be incomplete. Saved locally across searches.</p>
      <button id="toggle">Start</button>
      <button id="export">Export JSON</button>
      <div role="alert"></div>
    </section>`;
  const toggle = panel.querySelector('#toggle');
  const status = panel.querySelector('strong');
  const error = panel.querySelector('[role="alert"]');
  let query = '';
  let active = false;
  let count = 0;
  let pending;
  function scheduleScan() {
    if (!pending) pending = setTimeout(scan, 120);
  }
  const observer = new MutationObserver(scheduleScan);

  function render() {
    toggle.textContent = active ? 'Pause' : 'Start';
    status.textContent = `${active ? 'Collecting' : 'Paused'} · ${count} saved`;
  }

  function pause() {
    active = false;
    observer.disconnect();
    window.removeEventListener('scroll', scheduleScan, true);
    window.removeEventListener('loadedmetadata', scheduleScan, true);
    window.removeEventListener('load', scheduleScan, true);
    clearTimeout(pending);
    pending = undefined;
    render();
  }

  function syncRoute() {
    const next = searchQuery();
    if (next === query) return;
    pause();
    query = next;
    host.remove();
    if (!query) return;
    document.body.append(host);
    error.textContent = '';
    try {
      count = keys().length;
      render();
    } catch {
      error.textContent = 'Could not read local storage.';
    }
  }

  function scan() {
    pending = undefined;
    syncRoute();
    if (!active) return;
    try {
      const results = document.querySelector('[data-testid="primaryColumn"]')
        || document.querySelector('main, [role="main"]') || document;
      for (const card of results.querySelectorAll(cardSelector)) {
        if (card.closest('aside, [role="complementary"], [data-testid="sidebarColumn"]')) continue;
        if (!card.getClientRects().length || card.parentElement.closest(cardSelector + ', ' + quoteSelector)) continue;
        const post = readPost(card);
        if (post && save(post, query)) count++;
      }
      render();
    } catch {
      pause();
      error.textContent = 'Capture stopped. Check local storage and export saved posts.';
    }
  }

  toggle.onclick = () => {
    if (query !== searchQuery()) return syncRoute();
    if (active) return pause();
    error.textContent = '';
    active = true;
    window.addEventListener('scroll', scheduleScan, { capture: true, passive: true });
    window.addEventListener('loadedmetadata', scheduleScan, true);
    window.addEventListener('load', scheduleScan, true);
    observer.observe(document.body, {
      subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ['href', 'data-href', 'datetime', 'aria-label', 'data-testid', 'role', 'id',
        'src', 'srcset', 'alt', 'poster', 'title', 'lang', 'dir', 'data-engagement-action', 'data-expanded-url']
    });
    scan();
  };

  panel.querySelector('#export').onclick = () => {
    if (query !== searchQuery()) return syncRoute();
    try {
      const posts = keys().map(key => GM_getValue(key));
      const blob = new Blob([JSON.stringify(posts, null, 2)], { type: 'application/json' });
      const anchor = document.createElement('a');
      anchor.href = URL.createObjectURL(blob);
      anchor.download = `x-search-${Date.now()}.json`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
      count = posts.length;
      render();
    } catch {
      error.textContent = 'Could not export saved posts.';
    }
  };

  syncRoute();
  // pushState does not emit popstate. Only watch the URL while paused.
  setInterval(syncRoute, 400);
  window.addEventListener('popstate', syncRoute);
  window.addEventListener('pagehide', pause);
})();
