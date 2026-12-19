# X Search Collector

Open a keyword search directly on X or Twitter (`/search?q=...`). If you
navigated from Home and the panel is missing, reload the search page.
Wait for the new results to appear, press **Start**, then scroll. **Pause**
stops capture. Start again after a query change, leaving search, or reloading.

**Export JSON** downloads all saved posts across searches, including earlier
sessions. Export leaves the collection intact. Use one tab at a time. Data
stays in this script's local Tampermonkey storage until cleared. Treat exports
as private because they include search terms and post text.

Only rendered cards are collected. Fast scrolling, truncation, missing
permalinks and changes to X's markup can cause omissions. A search export
is incomplete by design. The script never expands posts, follows links,
fetches a timeline or downloads media.

## JSON fields in v1.1.1

The export is an array. Each row represents one top-level post. Fields are
optional when the rendered card lacks the information. Old rows may contain
empty strings.

| Fields | What they contain |
| --- | --- |
| `id`, `url`, `permalink`, `queries`, `capturedAt` | String status ID, canonical X URL, original permalink attribute, distinct search terms and first local capture time in UTC. |
| `author`, `handle`, `displayHandle`, `profile`, `avatar`, `badges` | Display name, handle from the permalink, handle as displayed, profile link, avatar attributes and badge labels. |
| `text`, `language`, `direction`, `inlineImages` | Rendered text, card language and direction attributes, plus inline image metadata such as emoji alt text. |
| `links`, `mentions`, `hashtags` | Card links with literal href, resolved URL, label, title, accessibility label and expanded URL where supplied. Mentions and hashtags come from text and text/reply links. Token detection is approximate. |
| `postedAt`, `timeLabel`, `timeTitle`, `timeAriaLabel` | Supplied datetime and timestamp labels. A relative label such as `13h` never becomes a guessed date. |
| `engagement`, `metrics` | Original summary and per-action summaryLabel, ariaLabel, display and count for replies, reposts, quotes, likes, views, bookmarks and shares when available. |
| `media[]` | Image or video kind, source attributes, selected URL, alt text, title, accessibility label, link, dimensions, poster, source variants and finite duration in seconds where exposed. |
| `context`, `contextLinks` | Social or repost attribution, reply context, audience, promotion, warnings, source, location, preview and poll labels with associated links when identifiable. |
| `quotes[]` | Embedded cards with their own fields, up to three levels deep. A quote may lack an ID. It only gets a standalone row if encountered as a search result. |

For example, a likes button can show `3.5K` while its summary says `3513 likes`.
Both labels survive, with a numeric count of 3513. Abbreviations alone do
not supply exact counts. Parsing favors English summaries and ordinary
integer labels. Other languages may only yield raw labels. Media URLs can
expire. Blob playback URLs are omitted, so a video may have only a poster
and metadata.

The existing `post:v1:` storage keys are unchanged. Recapturing a post fills
missing fields, including nested metadata, and adds distinct queries, links,
media and quotes. Nonempty values and zero counts stay intact. Fields may
therefore come from different observations. This is not a live counter or
edit history. Older rows gain details only when seen again during capture.

## Maintainer notes

Run `node x-search-collector/collector.test.cjs` from the repository root for
offline storage and export checks. For the DOM regression test, run
`node x-search-collector/markup.test.cjs > /tmp/x-search-test.html` and open
that local HTML file in a browser. Expect PASS. It embeds the reduced fixtures
and script, simulates a search URL and storage, and blocks external resources.
No packages are required.

## Updates

Both `@updateURL` and `@downloadURL` point to the same file on `main`:

`https://raw.githubusercontent.com/ai-tools-all/tampermonkey-scripts/main/x-search-collector/x-search-collector.user.js`

After publication, Tampermonkey can check this URL for a higher `@version`
and download the new script according to the user's update settings.
Bump `@version` for each release. Review changes before publishing to
`main` because installed copies may receive them automatically.

Editing this repository does not change installed copies. A local copy
with both URLs set to `none` needs a one-time manual update to the
published script before it can follow this URL. Update checks contact
GitHub through Tampermonkey. The collector keeps posts and queries local
and starts paused after a reload.
