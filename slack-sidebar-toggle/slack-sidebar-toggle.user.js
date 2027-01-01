// ==UserScript==
// @name         Slack Sidebar Toggle
// @namespace    local.slack
// @version      1.3.1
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
  const buttonId = "slack-sidebar-toggle";

  GM_addStyle(`
    ${hidden} .p-ia4_top_nav[data-qa="top-nav"][role="toolbar"] {
      /* Keep the toolbar's position in the layout while collapsing its height. */
      block-size: 0 !important;
      min-block-size: 0 !important;
      flex-basis: 0 !important;
      margin-block: 0 !important;
      padding-block: 0 !important;
      border-block-width: 0 !important;
      overflow: hidden !important;
      visibility: hidden !important;
    }

    ${hidden} :is(.p-tab_rail, .p-control_strip, .p-channel_sidebar, .p-view_contents--sidebar),
    ${hidden} :is(.p-tab_rail__tab_container__context_target, .p-channel_sidebar__list__top_banner_fade) {
      display: none !important;
    }

    ${hidden} :is(.p-client_workspace_wrapper, .p-client_workspace--including_tab_rail):has(> .p-tab_rail) {
      grid-template-columns: 0 minmax(0, 1fr) !important;
      column-gap: 0 !important;
    }

    ${hidden} .p-client_workspace__tabpanel:has(.p-view_contents--sidebar, .p-channel_sidebar) {
      grid-template-columns: 0 minmax(0, 1fr) !important;
      /* Slack's named grid area creates the third track when a thread is open. */
      grid-auto-columns: clamp(240px, 35%, 480px) !important;
      column-gap: 0 !important;
    }

    /* Slack still subtracts the hidden top navigation from the workspace height. */
    ${hidden} .p-ia4_client:has(.p-ia4_top_nav[data-qa="top-nav"]) .p-client_workspace_wrapper {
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

    ${hidden} .p-message_pane_input_inner {
      margin-left: 26px !important;
    }

    ${hidden} #${buttonId} {
      left: 7px;
      bottom: 24px;
      width: 32px;
      height: 32px;
      padding: 0;
      font-size: 18px;
    }

    #${buttonId} {
      position: fixed;
      z-index: 10000;
      bottom: 12px;
      left: 12px;
      padding: 6px 10px;
      border: 1px solid #766279;
      border-radius: 6px;
      background: #3f2844;
      color: #fff;
      font: 600 12px system-ui, sans-serif;
      cursor: pointer;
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
    button.hidden = !inWorkspace;
    const label = navigationHidden ? "Show navigation" : "Hide navigation";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.textContent = navigationHidden ? "☰" : label;

    if (document.body && !button.isConnected) {
      document.body.append(button);
    }
  }

  button.addEventListener("click", () => {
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
