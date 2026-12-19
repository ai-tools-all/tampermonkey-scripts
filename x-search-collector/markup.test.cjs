// Generate an offline browser test with the collector inline and storage stubbed.
const fs = require('node:fs');
const read = name => fs.readFileSync(__dirname + '/' + name, 'utf8');
process.stdout.write(`<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<title>FAIL</title>
<body>
${read('search-card.fixture.html')}
<pre id="result"></pre>
<script>
const result = document.getElementById('result');
window.onerror = message => result.textContent = message;
let exported;
URL.createObjectURL = blob => { exported = blob; return 'blob:offline'; };
HTMLAnchorElement.prototype.click = () => {};
const records = new Map();
const GM_getValue = key => structuredClone(records.get(key));
const GM_setValue = (key, value) => records.set(key, structuredClone(value));
const GM_listValues = () => [...records.keys()];
let panel;
const attach = Element.prototype.attachShadow;
Element.prototype.attachShadow = function(options) { return panel = attach.call(this, options); };
const route = { href: 'https://x.com/search?q=formal+verification' };
(function(location) {
${read('x-search-collector.user.js')}
})(route);
function check(ok, label) { if (!ok) throw Error(label); }
const card = document.querySelector('[role="article"]');
const duplicate = card.cloneNode(true);
duplicate.setAttribute('data-href', '/AidenYBai/status/2133966772025901418?s=20');
card.after(duplicate);
const quote = card.cloneNode(true);
quote.setAttribute('data-href', '/other/status/123');
card.querySelector('[id$="-attachments"]').append(quote);
const toggle = panel.querySelector('#toggle');
check(records.size === 0, 'unexpected auto-start');
toggle.click();
check(records.size === 1, 'expected one saved post, got ' + records.size);
const [post] = records.values();
check(post.url === 'https://x.com/aidenybai/status/2133966772025901418', 'canonical URL');
check(post.author === 'Aiden Bai' && post.handle === '@aidenybai', 'author');
check(post.text === 'Introducing TLA-ts\\n\\nFormal verification for TypeScript\\n\\nI used it to find 1,000+ bugs in open source code', 'text');
check(post.timeLabel === '13h' && !post.postedAt, 'relative timestamp');
check(post.engagement === '140 replies, 281 reposts, 3513 likes, 3100 bookmarks', 'counts');
check(post.queries.join() === 'formal verification', 'query');
check(post.metrics.likes.display === '3.5K' && post.metrics.likes.count === 3513 && post.metrics.bookmarks.count === 3100, 'current counts');
check(post.media.length === 1 && post.media[0].poster === '/poster.jpg' && !JSON.stringify(post).includes('blob:'), 'video poster without blob');
check(post.quotes.length === 1 && post.quotes[0].id === '123', 'nested current card');
check(post.language === 'en' && post.direction === 'auto', 'text metadata');
duplicate.remove();
const key = 'post:v1:789';
records.set(key, { id: '789', capturedAt: 'previous', queries: ['previous'], text: 'Saved original',
  author: '', engagement: '7 likes', url: 'https://x.com/ada/status/789', handle: '@Ada', custom: 'kept' });
card.insertAdjacentHTML('afterend', ${JSON.stringify(read('rich-card.fixture.html'))});
const legacy = card.nextElementSibling;
setTimeout(() => {
  const saved = records.get(key);
  check(records.size === 2 && saved.text === 'Saved original' && saved.postedAt === '2026-04-02T00:00:00Z', 'dynamic legacy card');
  check(saved.custom === 'kept' && saved.capturedAt === 'previous' && saved.engagement === '7 likes' && saved.queries.join() === 'previous,formal verification', 'preserved record');
  check(saved.author === 'Ada' && saved.avatar.src === '/avatars/ada.jpg' && saved.profile.url === 'https://x.com/ada' && saved.badges[0] === 'Verified account', 'profile');
  check(saved.timeTitle === 'April 2, 2026' && saved.permalink === '/Ada/status/789?s=20', 'exact time and permalink');
  check(saved.hashtags.join() === '#Test,#数学' && saved.mentions.join() === '@dev,@bob', 'entities');
  check(saved.links.some(l => l.href === 'https://t.co/abc?x=1&y=2' && l.title === 'https://example.org/full' && l.label === 'example.org/…'), 'link details');
  check(saved.contextLinks.social[0].href === '/bob' && saved.context.social === 'Bob reposted' && saved.context.reply === 'Replying to @bob', 'social context');
  check(saved.media.length === 1 && saved.media[0].alt === 'A blue sky' && saved.media[0].width === '800', 'photo');
  check(saved.metrics.reposts.count === 0 && saved.metrics.likes.count === 3513 && saved.metrics.likes.ariaLabel === '3513 Likes. Like', 'counts');
  check(saved.metrics.views.display === '12.5K' && !('count' in saved.metrics.views) && !('count' in saved.metrics.bookmarks), 'no invented counts');
  check(!saved.links.some(l => l.href.includes('/inner')) && saved.quotes[0].author === 'Inner' && saved.quotes[0].metrics.likes.count === 900 && saved.quotes[0].media[0].alt === 'Other image', 'isolated quote');
  legacy.querySelector('[data-testid="tweetPhoto"] img').setAttribute('title', 'New detail');
  legacy.querySelector('[data-testid="User-Name"] svg').remove();
  legacy.querySelector('[role="group"][aria-label^="1 reply"]').setAttribute('aria-label', '8 reposts');
  legacy.querySelector('[role="link"] img').setAttribute('title', 'Quoted detail');
  legacy.querySelector('[data-testid="tweetText"]').remove();
  setTimeout(() => {
    const updated = records.get(key);
    check(updated.media.length === 1 && updated.media[0].title === 'New detail' && updated.badges.length === 1 && updated.quotes.length === 1 && updated.links.length === saved.links.length && updated.queries.length === 2, 'enrich without loss or duplication');
    check(updated.metrics.reposts.count === 0 && updated.quotes[0].media[0].title === 'Quoted detail', 'keep zero and enrich nested media');
    route.href = 'https://x.com/search?q=other';
    card.setAttribute('data-href', '/other/status/456');
    setTimeout(() => {
      check(toggle.textContent === 'Start' && records.size === 2, 'query change');
      panel.querySelector('#export').click();
      exported.text().then(json => {
        const posts = JSON.parse(json);
        const row = posts.find(item => item.id === '789');
        check(posts.length === 2 && row.quotes[0].id === '456' && row.metrics.likes.count === 3513 &&
          row.media[0].title === 'New detail' && !json.includes('blob:'), 'rich JSON export');
        document.title = result.textContent = 'PASS';
      }).catch(error => result.textContent = error.message);
    }, 250);
  }, 250);
}, 250);
</script>`);
