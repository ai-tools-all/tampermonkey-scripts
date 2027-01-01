// ==UserScript==
// @name         Claude Sift Blocker
// @namespace    https://github.com/ai-tools-all/tampermonkey-scripts
// @version      1.1.0
// @description  Block Sift scripts, tracking pixels and page requests on Claude and Anthropic pages.
// @match        https://*.claude.ai/*
// @match        https://*.anthropic.com/*
// @run-at       document-start
// @sandbox      raw
// @grant        none
// @updateURL    https://raw.githubusercontent.com/ai-tools-all/tampermonkey-scripts/main/claude-sift-blocker/claude-sift-blocker.user.js
// @downloadURL  https://raw.githubusercontent.com/ai-tools-all/tampermonkey-scripts/main/claude-sift-blocker/claude-sift-blocker.user.js
// ==/UserScript==

(() => {
  'use strict';

  function blocked(value) {
    try {
      const host = new URL(value, document.baseURI).hostname.replace(/\.$/, '');

      // Match URL hosts explicitly. DNS aliases are invisible to page scripts.
      return host === 's-cdn.anthropic.com'
        || host === 'b-0.hexagon-cdn.com'
        || host === 'hexagon-analytics.com'
        || host.endsWith('.hexagon-analytics.com');
    } catch {
      return false;
    }
  }

  // Intercept writes before the browser starts loading, including detached Image pixels.
  for (const [type, property] of [
    [HTMLScriptElement, 'src'],
    [HTMLImageElement, 'src'],
    [HTMLLinkElement, 'href'],
    [HTMLIFrameElement, 'src'],
  ]) {
    const proto = type.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, property);
    Object.defineProperty(proto, property, {
      ...descriptor,
      set(value) {
        if (!blocked(value)) descriptor.set.call(this, value);
      },
    });
  }

  const setAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    if (/^(src|href)$/i.test(name) && blocked(value)) return;

    return setAttribute.apply(this, arguments);
  };

  const fetch = window.fetch;
  window.fetch = function (input) {
    if (blocked(input instanceof Request ? input.url : input)) {
      return Promise.reject(new TypeError('Sift request blocked'));
    }

    return fetch.apply(this, arguments);
  };

  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    if (blocked(url)) throw new DOMException('Sift request blocked', 'SecurityError');

    return open.apply(this, arguments);
  };

  const sendBeacon = Navigator.prototype.sendBeacon;
  Navigator.prototype.sendBeacon = function (url) {
    return !blocked(url) && sendBeacon.apply(this, arguments);
  };
})();
