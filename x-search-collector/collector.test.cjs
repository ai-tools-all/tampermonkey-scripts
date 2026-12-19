// Run only the new collector against an in-memory page and GM storage.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(__dirname + '/x-search-collector.user.js', 'utf8');
const storage = new Map();
const first = 'https://x.com/search?q=blue+sky%20%23cloud';
const id = '1912345678901234567';

function card(href, text = '', quoted = false) {
  const link = { getAttribute: key => key === 'href' ? href : null };
  const node = (innerText, attributes = {}) => ({
    innerText, getAttribute: key => attributes[key] ?? null,
    closest: selector => selector === 'a[href]' ? link : null,
    querySelector: () => null, querySelectorAll: () => [], contains: () => false
  });
  const article = {
    getAttribute: () => null,
    closest: () => null,
    getClientRects: () => [{}],
    parentElement: { closest: () => quoted ? {} : null },
    querySelectorAll(selector) {
      if (selector === 'a[id$="-time"], a[href] time') return [node('1h', { datetime: '2026-04-02T00:00:00Z' })];
      if (selector.startsWith('[id$="-author"]')) return [node('Alice')];
      if (selector.startsWith('[id$="-text"]')) return [node(text)];
      if (selector === '[role="group"][aria-label]') return [node('', { 'aria-label': '3 likes' })];
      return [];
    }
  };
  return article;
}

function page(href) {
  const controls = {};
  const panel = { querySelector: s => controls[s] ||= {} };
  const state = { location: { href }, cards: [], visible: false };
  const host = { attachShadow: () => panel, remove: () => state.visible = false };
  class FakeURL extends URL {
    static createObjectURL(blob) { state.blob = blob; return 'blob:test'; }
  }
  vm.runInNewContext(source, {
    location: state.location,
    URL: FakeURL, Blob,
    GM_getValue: (key, fallback) => structuredClone(storage.get(key) ?? fallback),
    GM_setValue: (key, value) => storage.set(key, structuredClone(value)),
    GM_listValues: () => [...storage.keys()],
    document: {
      createElement: tag => tag === 'div' ? host : { click() { state.downloaded = true; } },
      body: { append: () => state.visible = true },
      querySelector: () => null,
      querySelectorAll: () => state.cards
    },
    window: { addEventListener() {}, removeEventListener() {} },
    MutationObserver: class {
      constructor(callback) { this.callback = callback; }
      observe() { state.mutate = this.callback; }
      disconnect() { state.mutate = null; }
    },
    setInterval: fn => state.tick = fn,
    setTimeout(fn) { state.timer = fn; return 1; },
    clearTimeout() { state.timer = null; }
  });
  state.toggle = controls['#toggle'].onclick;
  state.export = controls['#export'].onclick;
  state.status = () => controls.strong.textContent;
  return state;
}

(async () => {
  const p = page(first);
  p.cards = [
    card('https://twitter.com/Alice/status/' + id + '?s=20'),
    card('/alice/status/' + id + '/photo/1'),
    card('https://example.org/alice/status/123'),
    card('/bob/status/12', 'quote', true),
    card('/alice/likes')
  ];
  assert.equal(storage.size, 0);
  assert.equal(p.visible, true);
  p.toggle();
  assert.equal(storage.size, 1);
  assert.match(p.status(), /Collecting · 1 saved/);
  p.cards = [card('/alice/status/' + id, 'A cloud')];
  p.mutate();
  p.timer();
  assert.equal([...storage.values()][0].text, 'A cloud');
  p.mutate();
  p.location.href = 'https://x.com/search?q=rain';
  p.timer();
  assert.equal(p.mutate, null);
  assert.deepEqual([...storage.values()][0].queries, ['blue sky #cloud']);
  p.cards.push(card('/bob/status/22', 'Rain'));
  p.toggle();
  p.toggle();
  assert.equal(p.mutate, null);
  assert.equal(storage.size, 2);
  p.location.href = 'https://x.com/home';
  p.tick();
  assert.equal(p.visible, false);
  p.location.href = first;
  p.tick();
  assert.equal(p.visible, true);
  const reload = page(first);
  assert.match(reload.status(), /Paused · 2 saved/);
  reload.export();
  assert.ok(reload.downloaded);
  const posts = JSON.parse(await reload.blob.text());
  assert.equal(posts.length, 2);
  assert.equal(posts[0].url, 'https://x.com/alice/status/' + id);
  assert.deepEqual(posts[0].queries, ['blue sky #cloud', 'rain']);
  assert.equal(posts[0].author, 'Alice');
  assert.equal(posts[0].engagement, '3 likes');
  assert.deepEqual(posts[1].queries, ['rain']);
  assert.equal(page('https://x.com/search/advanced?q=test').visible, false);
  assert.equal(page('https://x.com/search?q=').visible, false);
  console.log('Collector fixture checks passed');
})();
