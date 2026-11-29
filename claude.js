// AI Chat Archive - claude.js (claude.ai adapter)
(() => {
  'use strict';
  const A = globalThis.AIArchive;

  // Sidebar rows: a text link. /chats and project pages: an empty full-card overlay link
  // (inset-0, title only in aria-label), marked data-primary or data-row-link.
  // Scheduled tasks and other sessions are sidebar rows too, at /cowork/cse_... (or /code/session_...).
  const ROW_HREFS = ['/chat/', '/cowork/cse_', '/cowork/session_', '/code/cse_', '/code/session_'];
  const SIDE_LINK_SEL = ROW_HREFS.map(h => `a[data-row-main-button][href^="${h}"]`).join(', ');
  const CARD_LINK_SEL = 'a[data-primary="true"][href^="/chat/"], a[data-row-link][href^="/chat/"]';
  const LINK_SEL = `${SIDE_LINK_SEL}, ${CARD_LINK_SEL}`;
  const CHAT_HREF = /^\/(?:chat|cowork|code)\/([0-9a-f-]{8,}|(?:cse|session)_[A-Za-z0-9]+)/i;
  const isSession = id => /^(?:cse|session)_/.test(id);
  const LABEL_CLOSE = /^(hide|close) sidebar$/i;
  const LABEL_OPEN = /^(show|open) sidebar$/i;
  const TOGGLE_SHORTCUT = /^(control|meta)\+b$/i;
  const EYE_SIZE = 'calc(0.9rem * var(--cds-rem-scale, 1))';
  const PAGE_EYE_SIZE = 'calc(1.125rem * var(--cds-rem-scale, 1))'; // header icons are 1.25rem, sidebar ones 1rem
  const MENU_ICON_SIZE = '0.9em'; // relative to the icon span, which carries Claude's own font-size
  const RESYNC_MS = 30000;
  const OVERRIDE_STALE_MS = 20000;

  // Titles we set ourselves. Claude's sidebar keeps showing its cached (old) title until a
  // reload and can re-render rows from that cache, so we re-apply ours after every render.
  // `old` holds the earlier titles Claude may still show for that chat (row tooltip, say).
  const titleOverrides = new Map(); // chat id -> { name, at, old: Set<string> }

  // ---- Bridge to claude-page.js ----
  let reqId = 0;
  const pending = new Map();

  window.addEventListener('message', e => {
    const m = e.data;
    if (e.source !== window || e.origin !== location.origin || m?.source !== 'AIA_PAGE') return;
    const p = pending.get(m.requestId);
    if (!p) return;
    pending.delete(m.requestId);
    m.ok ? p.resolve(m.data) : p.reject(new Error(m.error || 'request failed'));
  });

  function call(type, payload = {}) {
    return new Promise((resolve, reject) => {
      const id = ++reqId;
      pending.set(id, { resolve, reject });
      window.postMessage({ source: 'AIA_EXT', requestId: id, type, ...payload }, location.origin);
      setTimeout(() => { if (pending.delete(id)) reject(new Error('timeout')); }, 60000);
    });
  }

  // ---- Sidebar DOM ----
  const isCard = link => !link.hasAttribute('data-row-main-button');

  function titleOf(link) {
    if (isCard(link)) return link.getAttribute('aria-label') ?? '';
    return (link.querySelector('[data-row-label]') ?? link).textContent ?? '';
  }

  function linksFor(id) {
    return [...document.querySelectorAll(LINK_SEL)].filter(a => a.getAttribute('href').match(CHAT_HREF)?.[1] === id);
  }

  // The overlay link fills its nearest positioned ancestor, and that box is the card.
  // Climb one or two extra levels only through wrappers that are one of several list items,
  // so a lone chat never takes the whole list with it.
  function cardRowOf(link) {
    let row = null;
    for (let n = link.parentElement; n && n !== document.body; n = n.parentElement) {
      if (getComputedStyle(n).position !== 'static') { row = n; break; }
    }
    if (!row || row.querySelectorAll(LINK_SEL).length !== 1) return link.parentElement;
    for (let i = 0; i < 2; i++) {
      const p = row.parentElement;
      if (!p || /^(UL|OL|NAV|ASIDE|MAIN|BODY)$/.test(p.tagName)) break;
      if (p.children.length !== 1 || (p.parentElement?.children.length ?? 0) < 2) break;
      if (p.querySelectorAll(LINK_SEL).length !== 1) break;
      row = p;
    }
    return row;
  }

  // Largest ancestor that still holds only this one chat link (the whole row, 3-dot button included).
  function rowOf(link) {
    if (isCard(link)) return cardRowOf(link);
    let row = link;
    for (let i = 0; i < 3; i++) {
      const p = row.parentElement;
      if (!p || /^(UL|OL|NAV|ASIDE|BODY)$/.test(p.tagName)) break;
      if (p.querySelectorAll(LINK_SEL).length !== 1) break;
      row = p;
    }
    return row;
  }

  function toChat(link) {
    const id = link.getAttribute('href').match(CHAT_HREF)?.[1];
    return id ? { id, title: titleOf(link), row: rowOf(link) } : null;
  }

  function chats() {
    return [...document.querySelectorAll(LINK_SEL)].map(toChat).filter(Boolean);
  }

  // Which chat does this element (a 3-dot button, say) belong to?
  function chatAround(el) {
    for (let n = el, i = 0; n && i < 6; n = n.parentElement, i++) {
      const links = n.querySelectorAll?.(LINK_SEL);
      if (links?.length === 1) return toChat(links[0]);
    }
    return null;
  }

  function currentChat() {
    const id = location.pathname.match(CHAT_HREF)?.[1];
    if (!id) return null;
    const known = chats().find(c => c.id === id);
    return known ?? { id, title: document.title.replace(/\s*[-|]\s*Claude\s*$/i, ''), row: null };
  }

  let lastTriggerChat = null;
  document.addEventListener('pointerdown', e => {
    const btn = e.target.closest?.('button');
    if (btn) lastTriggerChat = chatAround(btn);
  }, true);

  function menuChat() {
    const open = document.querySelector('[aria-haspopup="menu"][aria-expanded="true"]');
    return (open && chatAround(open)) ?? lastTriggerChat ?? currentChat();
  }

  // Show the new title in the sidebar right away (Claude only refreshes it on reload).
  function setRowTitle(id, name) {
    for (const link of linksFor(id)) {
      if (isCard(link)) { setCardTitle(link, name); continue; }
      const walker = document.createTreeWalker(link.querySelector('[data-row-label]') ?? link, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (n.nodeValue.trim()) { n.nodeValue = name; break; }
      }
    }
  }

  // Card rows keep the title in aria-label and show it as plain text somewhere in the card.
  function setCardTitle(link, name) {
    const old = (link.getAttribute('aria-label') ?? '').trim();
    link.setAttribute('aria-label', name);
    const row = rowOf(link);
    if (!row || !old) return;
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeValue.trim() === old) { n.nodeValue = n.nodeValue.replace(old, name); return; }
    }
  }

  function applyTitles() {
    for (const [id, o] of titleOverrides) {
      if (linksFor(id).some(link => titleOf(link).trim() !== o.name.trim())) setRowTitle(id, o.name);
    }
  }

  // The sidebar's overflow tooltip is rendered by Claude from its cached title, so hovering a
  // long title would still show the old name (suffix included). Fix up that text as it appears.
  function watchTooltips() {
    const collect = (node, out) => {
      if (node.nodeType === Node.TEXT_NODE) out.push(node);
      else if (node.nodeType === Node.ELEMENT_NODE) {
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n);
      }
    };
    new MutationObserver(muts => {
      if (!titleOverrides.size) return;
      const hovered = document.querySelector(`${SIDE_LINK_SEL}:is(:hover, :focus-visible)`);
      const id = hovered?.getAttribute('href').match(CHAT_HREF)?.[1];
      const o = id && titleOverrides.get(id);
      if (!o) return;
      const texts = [];
      for (const m of muts) {
        if (m.type === 'characterData') texts.push(m.target);
        else for (const n of m.addedNodes) collect(n, texts);
      }
      for (const node of texts) {
        const value = node.nodeValue ?? '';
        const trimmed = value.trim();
        if (!trimmed || trimmed.length > 400 || !o.old.has(trimmed)) continue;
        if (node.parentElement?.closest(LINK_SEL)) continue; // rows are handled by applyTitles
        node.nodeValue = value.replace(trimmed, o.name);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  // ---- Archive / unarchive ----
  // nextName: set this exact title instead (a rename saved in Claude's own Rename field).
  async function setArchived(ctl, chat, want, nextName) {
    const name = ctl.nameOf(chat);
    const next = nextName ?? (want ? A.withSuffix(name) : A.cleanTitle(name));
    const previous = ctl.names.get(chat.id);
    ctl.remember(chat.id, next);
    setRowTitle(chat.id, next);
    const old = new Set([...(titleOverrides.get(chat.id)?.old ?? []), chat.title.trim(), name.trim()]);
    old.delete(next.trim());
    old.delete('');
    titleOverrides.set(chat.id, { name: next, at: Date.now(), old });
    ctl.render();
    try {
      await call('RENAME', { chatId: chat.id, name: next, session: isSession(chat.id) });
      ctl.remember(chat.id, next, 60000);
      for (const ms of [1500, 8000]) setTimeout(() => syncNames(ctl), ms);
    } catch (err) {
      console.error('[AI Chat Archive] rename failed, reverting:', err.message);
      ctl.restore(chat.id, previous);
      titleOverrides.delete(chat.id);
      setRowTitle(chat.id, name);
      ctl.render();
    }
  }

  async function syncNames(ctl) {
    try {
      const listing = await call('LIST');
      // Drop an override once the server has clearly moved on (renamed elsewhere, or our rename was lost).
      for (const [id, o] of titleOverrides) {
        if (id in listing && listing[id] !== o.name && Date.now() - o.at > OVERRIDE_STALE_MS) titleOverrides.delete(id);
      }
      ctl.replaceNames(Object.entries(listing));
      ctl.render();
    } catch (err) {
      console.warn('[AI Chat Archive] could not sync chat list, using sidebar titles:', err.message);
    }
  }

  // ---- Eye button: a clone of Claude's own sidebar toggle, so it looks native ----
  function chatsVisible() {
    return [...document.querySelectorAll(SIDE_LINK_SEL)].some(a => {
      const r = a.getBoundingClientRect();
      return r.width > 0 && r.right > 0;
    });
  }

  // Returns the "hide sidebar" button, or null when the sidebar is collapsed.
  // English labels are decisive; in other languages the Ctrl/Cmd+B button counts as
  // "open" when the chat list is actually on screen.
  // A collapsed sidebar can stay mounted off screen with its "Hide sidebar" button inside,
  // so only on-screen buttons count.
  function onScreen(el) {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth;
  }

  function findSidebarToggle() {
    const buttons = [...document.querySelectorAll('button[aria-label]')].filter(onScreen);
    const toggle = buttons.find(b => LABEL_CLOSE.test(b.getAttribute('aria-label')))
      ?? buttons.find(b => TOGGLE_SHORTCUT.test(b.getAttribute('aria-keyshortcuts') ?? ''));
    if (!toggle) return null;
    const label = toggle.getAttribute('aria-label');
    if (LABEL_CLOSE.test(label)) return toggle;
    if (LABEL_OPEN.test(label)) return null;
    return chatsVisible() ? toggle : null;
  }

  function buildEye(toggle, ctl, { id = 'aa-eye-claude', size = EYE_SIZE, extraScrub = [] } = {}) {
    const eye = toggle.cloneNode(true);
    A.scrub(eye, ['id', 'aria-keyshortcuts', 'aria-pressed', 'data-base-ui-tooltip-trigger', ...extraScrub]);
    eye.id = id;
    eye.dataset.aaSize = size;
    const glyph = eye.querySelector('[data-cds="Icon"]');
    const svg = A.eyeSvg(ctl.show, size);
    glyph ? glyph.replaceWith(svg) : eye.append(svg);
    A.bindEye(eye, ctl);
    return eye;
  }

  // Two layouts exist. Classic: the toggle sits among the sidebar's icon buttons, so the eye
  // goes right before it. Titlebar: the toggle is alone in a narrow column at the far left of
  // the .df-titlebar row, so the eye goes to the far right end of that row instead.
  // Titlebar layout only: is the pointer anywhere over the sidebar column? CSS can't tell,
  // because the column is wider than the eye's own row neighbours and has no single hoverable parent.
  let sideHover = false;
  function applySideHover() {
    const eye = document.getElementById('aa-eye-claude');
    if (eye) eye.dataset.aaSide = String(sideHover);
  }
  function trackSidebarHover() {
    const set = v => { if (v !== sideHover) { sideHover = v; applySideHover(); } };
    document.addEventListener('pointermove', e => {
      const eye = document.getElementById('aa-eye-claude');
      const bar = eye?.dataset.aaPlace === 'end' ? eye.parentElement : null;
      if (!bar) return set(false);
      const r = bar.getBoundingClientRect();
      set(e.clientX >= r.left && e.clientX <= r.right);
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => set(false));
  }

  function syncEye(ctl) {
    const toggle = findSidebarToggle(); // only exists while the sidebar is open
    let eye = document.getElementById('aa-eye-claude');
    if (!toggle) { eye?.remove(); return; }

    const bar = toggle.closest('.df-titlebar');
    const t = toggle.getBoundingClientRect();
    const b = bar?.getBoundingClientRect();
    const atEnd = !!bar && t.width > 0 && t.left - b.left < b.width / 3;

    if (eye) {
      const placed = atEnd
        ? eye.parentElement === bar && bar.lastElementChild === eye
        : eye.nextElementSibling === toggle;
      if (placed) return;
      eye.remove();
    }
    eye = buildEye(toggle, ctl);
    if (atEnd) {
      eye.dataset.aaPlace = 'end';
      eye.classList.add('draggable-none'); // titlebar is a window drag region in the desktop app
      bar.append(eye);
    } else {
      toggle.before(eye);
    }
    applySideHover();
  }

  // ---- Page-header eye (/chats and project pages), only while the sidebar is collapsed ----
  // The sidebar eye is unreachable then, so the header gets one. We key off the "open sidebar"
  // button actually being present (never "toggle missing"), so nothing flashes during page load.
  // The testid is language-independent; the label and the Ctrl/Cmd+B + empty chat list check
  // are fallbacks in case Claude changes it.
  const PAGE_EYE_ID = 'aa-eye-claude-page';
  const OPEN_TRIGGER_SEL = 'button[data-testid="sidebar-compact-trigger"]';
  const GHOST_BTN_SEL = 'button[data-cds-icon-only][data-cds-ghost]';
  const CRUMB_SEL = '[data-testid="entity-crumb-menu-trigger"]';
  const COMPOSER_SEL = '[data-testid^="chat-input"]';

  // A visible "open sidebar" trigger is decisive: the sidebar can peek over the page as an
  // overlay (Hide button on screen) while still counting as collapsed, and the eye must not flicker then.
  function sidebarIsClosed() {
    const trigger = document.querySelector(OPEN_TRIGGER_SEL);
    if (trigger && onScreen(trigger)) return true;
    if (findSidebarToggle()) return false;
    if (trigger) return true;
    const buttons = [...document.querySelectorAll('button[aria-label]')].filter(onScreen);
    if (buttons.some(b => LABEL_OPEN.test(b.getAttribute('aria-label')))) return true;
    const alt = buttons.find(b => TOGGLE_SHORTCUT.test(b.getAttribute('aria-keyshortcuts') ?? ''));
    return !!alt && !LABEL_CLOSE.test(alt.getAttribute('aria-label')) && !chatsVisible();
  }

  const headerButtons = scope => [...scope.querySelectorAll(GHOST_BTN_SEL)]
    .filter(b => !b.classList.contains('aa-eye') && !b.matches(`${OPEN_TRIGGER_SEL}, ${COMPOSER_SEL}`));

  // The header around a page title: Claude's PageHeader when there is one, else the nearest
  // ancestor (up to 4 levels) that holds icon buttons but no chat rows or composer.
  function headerOf(h1) {
    const page = h1.closest('header[data-cds="PageHeader"]');
    if (page) return { scope: page, inPageHeader: true };
    let n = h1.parentElement;
    for (let i = 0; n && i < 4; n = n.parentElement, i++) {
      if (/^(MAIN|BODY|NAV|ASIDE)$/.test(n.tagName) || n.querySelector(`${LINK_SEL}, ${COMPOSER_SEL}`)) break;
      if (headerButtons(n).length) return { scope: n, inPageHeader: false };
    }
    return null;
  }

  // Project pages (current layout): the icon buttons (Search, Unpin) sit at the right end of the
  // top breadcrumb bar, away from the h1. The eye goes right before the first of them.
  function projectBarTarget() {
    const crumb = document.querySelector(CRUMB_SEL);
    if (!crumb) return null;
    for (let n = crumb.parentElement, i = 0; n && i < 6; n = n.parentElement, i++) {
      if (/^(MAIN|BODY)$/.test(n.tagName) || n.querySelector(`h1, ${LINK_SEL}, ${COMPOSER_SEL}`)) break;
      const buttons = headerButtons(n).filter(b => !b.matches(CRUMB_SEL)
        && (crumb.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
      if (!buttons.length) continue;
      const sample = buttons.find(b => !b.hasAttribute('data-size')) ?? buttons[0];
      return { anchor: buttons[0], where: 'before', sample, place: 'bar' };
    }
    return null;
  }

  // { anchor, where, sample, place }: where the eye goes and an icon button to clone.
  function pageEyeTarget() {
    const path = location.pathname;
    const onChats = /^\/chats\/?$/.test(path);
    const onProject = /^\/project\/[^/]+/.test(path);
    if (!onChats && !onProject) return null;
    if (onProject) {
      const bar = projectBarTarget();
      if (bar) return bar;
    }
    for (const h1 of document.querySelectorAll('h1')) {
      if (h1.closest('nav, aside, [role="dialog"]')) continue;
      const header = headerOf(h1);
      if (!header) continue;
      const buttons = headerButtons(header.scope);
      // Prefer the default-sized button so the eye matches the header's regular icon buttons.
      const sample = buttons.find(b => !b.hasAttribute('data-size')) ?? buttons[0];
      if (sample) return { anchor: h1, where: 'after', sample, place: onChats || header.inPageHeader ? 'title' : 'project' };
    }
    return null;
  }

  function syncPageEye(ctl) {
    let eye = document.getElementById(PAGE_EYE_ID);
    const target = sidebarIsClosed() ? pageEyeTarget() : null;
    if (!target) { eye?.remove(); return; }
    const placed = target.where === 'before'
      ? eye?.nextElementSibling === target.anchor
      : eye?.previousElementSibling === target.anchor;
    if (eye && placed && eye.dataset.aaPlace === target.place) return;
    eye?.remove();
    eye = buildEye(target.sample, ctl, {
      id: PAGE_EYE_ID,
      size: PAGE_EYE_SIZE,
      extraScrub: ['aria-haspopup', 'aria-expanded', 'aria-pressed', 'data-popup-open', 'data-size', 'tabindex', 'data-testid'],
    });
    eye.dataset.aaPlace = target.place;
    if (target.where === 'before') target.anchor.before(eye);
    else target.anchor.after(eye);
  }

  let lastMenuChat = null; // chat of the last menu we added our item to

  // ---- Context menu item: a clone of "Rename" so spacing/fonts match exactly ----
  // Sidebar/card menus: our item goes before Delete, cloned from Rename. The chat-header menu
  // (arrow next to the title) has Claude's own Archive instead: ours takes its place, cloned
  // from it, for the chat that is open.
  function injectMenuItem(anchor, ctl, { sample: forcedSample, chat: forcedChat } = {}) {
    const group = anchor.parentElement;
    const sample = forcedSample
      ?? group?.querySelector('[data-testid="rename-chat-trigger"]')
      ?? group?.querySelector('[role="menuitem"]:not([data-testid="delete-chat-trigger"])');
    if (!sample) return;
    group.querySelector('#aa-menu-item')?.remove();

    const chat = forcedChat ?? menuChat();
    if (!chat) return;
    lastMenuChat = chat;
    const archived = ctl.isArchived(chat);

    const item = sample.cloneNode(true);
    item.style.removeProperty('display'); // the native Archive sample is hidden by us
    item.removeAttribute('aria-hidden');
    A.scrub(item, ['id', 'aria-keyshortcuts', 'aria-haspopup', 'aria-expanded',
      'data-testid', 'data-popup-open', 'data-highlighted']);
    item.id = 'aa-menu-item';
    item.setAttribute('role', 'menuitem');
    item.setAttribute('tabindex', '-1');
    // Our item owns the "A" shortcut (core.js), so show it the way Claude shows its own.
    const kbd = item.querySelector('kbd');
    if (kbd) {
      kbd.textContent = 'A';
      item.setAttribute('aria-keyshortcuts', 'a');
    }

    const glyph = item.querySelector('[data-cds="Icon"]');
    if (glyph) glyph.replaceChildren(A.icon('archive', MENU_ICON_SIZE));
    const label = item.querySelector('.truncate');
    if (label) label.textContent = A.t(archived ? 'unarchive' : 'archive');

    // Claude only sets data-highlighted on its own items; mirror that for ours.
    item.addEventListener('mouseenter', () => {
      group.querySelectorAll('[data-highlighted]').forEach(el => el.removeAttribute('data-highlighted'));
      item.setAttribute('data-highlighted', '');
    });
    item.addEventListener('mouseleave', () => item.removeAttribute('data-highlighted'));

    item.addEventListener('click', e => {
      e.stopPropagation();
      item.dispatchEvent(new KeyboardEvent('keydown',
        { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
      setArchived(ctl, chat, !archived);
    });

    anchor.before(item);
  }

  // Claude's own Archive item is hidden (owner's call); its Unarchive item stays.
  const SESSION_ARCHIVE_SEL = '[data-testid="archive-session-trigger"]';
  const NATIVE_ARCHIVE_SEL = `[data-testid="archive-chat-trigger"], ${SESSION_ARCHIVE_SEL}`;
  function hideNativeArchive(root) {
    const items = root.matches?.(NATIVE_ARCHIVE_SEL) ? [root] : root.querySelectorAll?.(NATIVE_ARCHIVE_SEL) ?? [];
    for (const el of items) {
      const label = el.querySelector('.truncate')?.textContent ?? el.textContent;
      if (A.isUnarchiveLabel(label)) {
        el.style.removeProperty('display');
        el.removeAttribute('aria-hidden');
        continue;
      }
      el.style.setProperty('display', 'none', 'important');
      el.setAttribute('aria-hidden', 'true');
    }
  }

  // ---- Wire up ----
  const adapter = {
    storageKey: 'aa_show_claude',
    legacyKey: 'cla_show_archived',
    chats,
    syncUi(ctl) { syncEye(ctl); syncPageEye(ctl); applyTitles(); },
    onAdded(node, ctl) {
      hideNativeArchive(node);
      const del = node.matches('[data-testid="delete-chat-trigger"]')
        ? node : node.querySelector('[data-testid="delete-chat-trigger"]');
      if (del) { injectMenuItem(del, ctl); return; }
      const native = node.matches?.(SESSION_ARCHIVE_SEL) ? node : node.querySelector?.(SESSION_ARCHIVE_SEL);
      // Session menus (scheduled tasks) open from the sidebar too, so ask which row opened it.
      const chat = native && menuChat();
      if (chat) injectMenuItem(native, ctl, { sample: native, chat });
    },
    async start(ctl) {
      watchTooltips();
      trackSidebarHover();
      A.watchNativeRename({
        inputSel: 'input[aria-label="Rename"], [data-editing] input',
        chatIdFor: () => lastMenuChat?.id ?? location.pathname.match(CHAT_HREF)?.[1],
        realTitle: id => titleOverrides.get(id)?.name ?? null,
        save: (id, title) => setArchived(ctl, chats().find(c => c.id === id) ?? { id, title, row: null }, null, title),
      });
      syncNames(ctl);
      let last = Date.now();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || Date.now() - last < RESYNC_MS) return;
        last = Date.now();
        syncNames(ctl);
      });
    },
  };

  new A.Controller(adapter).start();
})();
