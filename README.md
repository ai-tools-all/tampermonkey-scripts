# tampermonkey-scripts

Userscripts, installable straight from this repo. Each script lives in its own
folder with a `.user.js` file; the raw URL of that file is the install link.

## Install

Open the raw URL in a browser with Tampermonkey installed — it detects
`*.user.js` and shows the install page:

- **[Slack Sidebar Toggle](https://raw.githubusercontent.com/ai-tools-all/tampermonkey-scripts/main/slack-sidebar-toggle/slack-sidebar-toggle.user.js)** — [source](slack-sidebar-toggle/slack-sidebar-toggle.user.js)
- **[Testbook Deslop](https://raw.githubusercontent.com/ai-tools-all/tampermonkey-scripts/main/testbook-deslop/testbook-deslop.user.js)** — [source](testbook-deslop/testbook-deslop.user.js)

Or in Tampermonkey: Dashboard → Utilities → *Import from URL* → paste the raw URL.

## Updates

Every script declares:

```
// @updateURL    https://raw.githubusercontent.com/ai-tools-all/tampermonkey-scripts/main/<folder>/<file>.user.js
// @downloadURL  https://raw.githubusercontent.com/ai-tools-all/tampermonkey-scripts/main/<folder>/<file>.user.js
```

Tampermonkey checks `@updateURL` on its own schedule and offers the update when
`@version` increases. Bump the version in the script on every change or the
update never fires.

`main` is the branch the raw URLs point at, so a script only reaches installed
browsers once it is merged/pushed to `main`.

## Scripts

### slack-sidebar-toggle

Hides the tab rail, channel sidebar, and top navigation in all Slack workspaces
by default. This also shrinks the channel header, tabs, and message composer.
Use ☰ at the bottom left to restore navigation and normal spacing. Select
**Hide navigation** to return to the compact layout.

To limit the script to one workspace, open Tampermonkey on Slack and select
**Choose Slack workspace**. Enter the ID just after `/client/` in the address bar
(for example, `TXXXXXXXXXX`). Clear the field and press OK to restore all workspaces.
Tampermonkey saves the setting across script updates and applies it to open Slack tabs.

If you installed the original local script, install this version once from the
Install section and reload Slack. Accept the new storage and menu permissions.

### testbook-deslop

Strips a Testbook question page down to the question, options, answer and
solution. Hides the fixed nav bar, the announcement strip, the sticky signup
bar, in-page signup/promo/test-series/ebook blocks, the "Latest updates" feed,
share/PDF nags, SEO footers, webengage/ads/push-prompt frames and any popup or
overlay — including ones injected after load, via a MutationObserver plus a
700 ms sweep loop that also clears the `body.modal-show` scroll lock. It also
restores text selection and native copy (⌘C / ⌘A / right-click) by
stopping the page's `copy`/`selectstart`/`contextmenu` handlers in the capture
phase without ever calling `preventDefault`.

Notes:

- Runs at `document-start`, where Chrome has no `<html>` yet. Everything is
  null-guarded and retried; a throw at that point would otherwise kill the
  whole script silently.
- The duplicate-run guard is a live-instance record
  (`window.__testbookDeslop = { alive, version }`), not a boolean, so a broken
  older copy that dies mid-startup cannot block a newer one.
- If the page ever looks untouched, check in the console:

  ```js
  document.getElementById('tb-deslop-style')   // null means the script never ran
  window.__testbookDeslop.version              // e.g. "1.4.1"
  ```
