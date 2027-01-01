// ==UserScript==
// @name         Slack Sidebar Toggle
// @namespace    local.slack
// @version      1.4.0
// @updateURL    https://raw.githubusercontent.com/ai-tools-all/tampermonkey-scripts/main/slack-sidebar-toggle/slack-sidebar-toggle.user.js
// @downloadURL  https://raw.githubusercontent.com/ai-tools-all/tampermonkey-scripts/main/slack-sidebar-toggle/slack-sidebar-toggle.user.js
// @description  Hide navigation and compact the channel header, tabs, and message composer in all Slack workspaces or one selected workspace.
// @match        https://app.slack.com/client/*
// @run-at       document-start
// @noframes
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        window.onurlchange
// ==/UserScript==

(() => {
  "use strict";

  const defaultWorkspaceId = ""; // Empty means all workspaces. Example ID: TXXXXXXXXXX
  const hiddenAttribute = "data-slack-navigation-hidden";
  const hidden = `html[${hiddenAttribute}]`;
  // Search can open in place before Slack changes the URL.
  const searchAttribute = "data-slack-search-route";

  const searchUI = [
    ".p-search_modal", ".p-search_results", ".p-search_view", ".p-search_filter_bar",
    "[data-qa='search_modal']", "[data-qa='search_results']", "[data-qa='search-results']",
    "[role='search'] [role='listbox']",
  ].join(", ");

  const compact = `${hidden}:not([${searchAttribute}]):not(:has(${searchUI}))`;
  const toolbar = '.p-ia4_top_nav[data-qa="top-nav"][role="toolbar"]';
  const collapsed = `.p-ia4_client:has(${toolbar}):not(:has(${toolbar}:focus-within, ${toolbar} :is([role="dialog"], [aria-expanded="true"])))`;
  const channelLayout = ".p-client_workspace__tabpanel:has(.p-channel_sidebar)";
  const buttonId = "slack-sidebar-toggle";

  GM_addStyle(`
    ${compact} ${collapsed} ${toolbar} {
      /* Keep the toolbar's position in the layout while collapsing its height. */
      block-size: 0 !important;
      min-block-size: 0 !important;
      flex-basis: 0 !important;
      margin-block: 0 !important;
      padding-block: 0 !important;
      border-block-width: 0 !important;
      overflow: hidden !important;
    }

    ${hidden} :is(.p-tab_rail, .p-control_strip, .p-tab_rail__tab_container__context_target) {
      display: none !important;
    }

    /* Slack reuses its sidebar and grid tracks for search results. */
    ${compact} ${channelLayout} :is(.p-view_contents--sidebar:has(.p-channel_sidebar), .p-channel_sidebar) {
      display: none !important;
    }

    ${hidden} :is(.p-client_workspace_wrapper, .p-client_workspace--including_tab_rail):has(> .p-tab_rail) {
      grid-template-columns: 0 minmax(0, 1fr) !important;
      column-gap: 0 !important;
    }

    ${compact} ${channelLayout} {
      grid-template-columns: 0 minmax(0, 1fr) !important;
      /* Slack's named grid area creates the third track when a thread is open. */
      grid-auto-columns: clamp(240px, 35%, 480px) !important;
      column-gap: 0 !important;
    }

    /* Slack still subtracts the hidden top navigation from the workspace height. */
    ${compact} ${collapsed} .p-client_workspace_wrapper {
      height: 100% !important;
    }

    ${hidden} .p-view_contents--primary .p-view_header {
      height: 33px !important;
    }

    ${hidden} .p-view_contents--primary .p-view_header,
    ${hidden} .p-view_contents--primary [data-qa="channel_tab_bar"] {
      zoom: 0.85 !important;
    }

    ${hidden} .p-message_pane_input .ql-editor[data-qa="texty_input"] {
      padding-block: 4px !important;
      min-height: calc(1lh + 8px) !important;
    }

    ${hidden} .p-message_pane_input :is(.c-wysiwyg_container__prefix, .c-wysiwyg_container__toolbar_buttons, .c-wysiwyg_container__suffix) {
      padding-block: 0 !important;
    }

    ${hidden} .p-message_pane_input .p-notification_bar {
      height: 18px !important;
    }

    #${buttonId} {
      position: fixed;
      z-index: 10000;
      bottom: 6px;
      left: 76px;
      display: grid;
      place-items: center;
      box-sizing: border-box;
      width: 28px;
      height: 28px;
      margin: 0;
      padding: 0;
      border: 1px solid #ffffff40;
      border-radius: 50%;
      background: #38233eef;
      color: white;
      box-shadow: 0 2px 6px #0003;
      cursor: pointer;
      touch-action: none;
      opacity: 0.8;
      transition: opacity 120ms, background-color 120ms;
    }

    ${hidden} #${buttonId} {
      left: 5px;
    }

    #${buttonId}:is(:hover, :focus-visible, :active) {
      opacity: 1;
      background: #593561;
    }

    #${buttonId}:focus-visible {
      outline: 2px solid #36c5f0;
      outline-offset: 2px;
    }

    #${buttonId}::before {
      content: "";
      width: 14px;
      height: 12px;
      box-sizing: border-box;
      border: 1.5px solid currentColor;
      border-radius: 3px;
      box-shadow: inset 4px 0 currentColor;
    }

    ${hidden} #${buttonId}::before {
      box-shadow: none;
      background: linear-gradient(90deg, transparent 3px, currentColor 3px 4px, transparent 4px);
    }

    #${buttonId}[hidden] {
      display: none !important;
    }
  `);

  const button = document.createElement("button");
  button.id = buttonId;
  button.type = "button";

  let navigationHidden = true;

  function update() {
    const currentId = location.pathname.match(/^\/client\/(T[A-Z0-9]+)(?:\/|$)/)?.[1];

    const selectedId = GM_getValue("workspaceId", defaultWorkspaceId);

    const inWorkspace = Boolean(currentId) && (!selectedId || currentId === selectedId);

    document.documentElement?.toggleAttribute(
      hiddenAttribute,
      inWorkspace && navigationHidden,
    );
    document.documentElement?.toggleAttribute(
      searchAttribute,
      inWorkspace && /\/search(?:\/|$)/.test(location.pathname),
    );
    button.hidden = !inWorkspace;
    const label = navigationHidden ? "Show navigation" : "Hide navigation";
    button.title = label;
    button.setAttribute("aria-label", label);

    if (document.body && !button.isConnected) {
      document.body.append(button);
    }
  }

  // Keep a dragged button inside the viewport without changing Slack's layout.
  let drag;
  let moved = false;

  function placeButton(x, y) {
    button.style.left = Math.max(0, Math.min(x, innerWidth - button.offsetWidth)) + "px";
    button.style.top = Math.max(0, Math.min(y, innerHeight - button.offsetHeight)) + "px";
    button.style.bottom = "auto";
  }

  button.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    moved = false;
    drag = { x: event.clientX, y: event.clientY, left: button.offsetLeft, top: button.offsetTop };
    button.setPointerCapture(event.pointerId);
  });

  button.addEventListener("pointermove", (event) => {
    if (!drag || !button.hasPointerCapture(event.pointerId)) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;

    if (!moved && Math.hypot(dx, dy) < 4) return;

    moved = true;
    placeButton(drag.left + dx, drag.top + dy);
  });

  button.addEventListener("lostpointercapture", () => { drag = null; });
  window.addEventListener("resize", () => {
    if (button.style.top && !button.hidden) placeButton(button.offsetLeft, button.offsetTop);
  });

  button.addEventListener("click", (event) => {
    if (moved && event.detail) return;
    navigationHidden = !navigationHidden;
    update();
  });

  GM_registerMenuCommand("Choose Slack workspace", () => {
    const input = window.prompt(
      "Enter a workspace ID (e.g. TXXXXXXXXXX) or leave blank for all workspaces.",
      GM_getValue("workspaceId", defaultWorkspaceId),
    );

    if (input === null) return;

    const id = input.trim().toUpperCase();

    if (id && !/^T[A-Z0-9]+$/.test(id)) {
      window.alert("Use the workspace ID starting with T immediately after /client/.");

      return;
    }

    GM_setValue("workspaceId", id);
  });

  GM_addValueChangeListener("workspaceId", update);
  window.addEventListener("urlchange", update);
  document.addEventListener("DOMContentLoaded", update, { once: true });
  update();
})();
