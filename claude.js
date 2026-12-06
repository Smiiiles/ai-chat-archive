// AI Chat Archive - claude.js (claude.ai adapter)
(() => {
  'use strict';
  const A = globalThis.AIArchive;

  // Sidebar rows: a text link. /chats and project pages: an empty full-card overlay link
  // (inset-0, title only in aria-label), marked data-primary or data-row-link.
  // Scheduled tasks and other sessions are sidebar rows too, at /cowork/cse_... (or /code/session_...).
  const ROW_HREFS = ['/chat/', '/cowork/cse_', '/cowork/session_', '/code/cse_', '/code/session_'];
  const SIDE_LINK_SEL = ROW_HREFS.map(h => `a[data-row-main-button][href^="${h}"]`).join(', ');
  // Cards on /chats and project pages: chats, and sessions (scheduled-task runs and the like).
  const CARD_LINK_SEL = ['/chat/', '/cowork/', '/code/']
    .map(h => `a[data-primary="true"][href^="${h}"], a[data-row-link][href^="${h}"]`).join(', ');
  const LINK_SEL = `${SIDE_LINK_SEL}, ${CARD_LINK_SEL}`;
  const CHAT_HREF = /^\/(?:chat|cowork|code)\/([0-9a-f-]{8,}|(?:cse|session)_[A-Za-z0-9]+)/i;
  const isSession = id => /^(?:cse|session)_/.test(id);

  // Projects: pinned rows in the sidebar, cards on the Projects page. Archiving a project is ours
  // too (title suffix + unpin), Claude's own project Archive item is hidden.
  // Scheduled tasks: cards on the Scheduled tasks page, and the run history on a task's page.
  // A task counts as archived when every run of it is; archiving it archives all its runs.
  const PROJ_HREF = /^\/project\/([0-9a-f-]{8,})/i;
  const TRIG_HREF = /^\/scheduled-task\/(trig_[A-Za-z0-9]+)/;
  const PROJ_SIDE_SEL = 'a[data-row-main-button][href^="/project/"]';
  const PROJ_CARD_SEL = 'a[data-primary="true"][href^="/project/"]';
  const TRIG_CARD_SEL = 'a[data-primary="true"][href^="/scheduled-task/trig_"]';
  const RUN_LINK_SEL = 'main a[href^="/cowork/cse_"]:not([data-row-main-button]):not([data-primary]):not([data-row-link])';
  const ITEM_SEL = [LINK_SEL, PROJ_SIDE_SEL, PROJ_CARD_SEL, TRIG_CARD_SEL, RUN_LINK_SEL].join(', ');
  const isProject = id => id.startsWith('p:');
  const isTrigger = id => id.startsWith('t:');

  // Session titles and which runs belong to which scheduled task, from the page bridge.
  const sessionTitles = new Map(); // session id -> title
  const triggerRuns = new Map();   // trig_... -> [session id]

  // Archiving on Claude is Claude's own: it works the same in the desktop app and on the phone.
  // Only Claude's archive counts. Titles are never changed: chats archived before the switch
  // keep " ^archived" in their name, but it no longer means anything here.
  const nativeArchived = new Set(); // chat uuids and session ids Claude has archived
  let liveCtl = null;
  const isArchivedId = id => nativeArchived.has(id);

  function idOf(link) {
    const href = link.getAttribute('href') ?? '';
    const chat = href.match(CHAT_HREF)?.[1];
    if (chat) return chat;
    const project = href.match(PROJ_HREF)?.[1];
    if (project) return `p:${project}`;
    const trigger = href.match(TRIG_HREF)?.[1];
    return trigger ? `t:${trigger}` : null;
  }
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
    // Archived chats that just came in with Claude's own list: grey them right away.
    if (m.type === 'ARCHIVED_SEEN' && Array.isArray(m.ids)) {
      for (const id of m.ids) if (typeof id === 'string') nativeArchived.add(id);
      liveCtl?.render();
      return;
    }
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
  // Run-history links show a date, not a title: their title comes from the session list.
  const isRunLink = link => link.matches(RUN_LINK_SEL);
  // Links whose text we may rewrite with a new title.
  const showsTitle = link => !isRunLink(link) && !link.matches(TRIG_CARD_SEL);

  function triggerTitle(link, trig) {
    const name = (link.textContent ?? '').trim();
    const runs = triggerRuns.get(trig) ?? [];
    const archived = runs.length > 0 && runs.every(isArchivedId);
    return archived ? A.withSuffix(name) : name;
  }

  function titleOf(link) {
    const id = idOf(link);
    if (id && isTrigger(id)) return triggerTitle(link, id.slice(2));
    if (isRunLink(link)) return sessionTitles.get(id) ?? '';
    if (isCard(link)) return link.getAttribute('aria-label') ?? link.textContent ?? '';
    return (link.querySelector('[data-row-label], [data-name-cut]') ?? link).textContent ?? '';
  }

  function linksFor(id) {
    return [...document.querySelectorAll(ITEM_SEL)].filter(a => idOf(a) === id);
  }

  // The overlay link fills its nearest positioned ancestor, and that box is the card.
  // Climb one or two extra levels only through wrappers that are one of several list items,
  // so a lone chat never takes the whole list with it.
  function cardRowOf(link) {
    let row = null;
    for (let n = link.parentElement; n && n !== document.body; n = n.parentElement) {
      if (getComputedStyle(n).position !== 'static') { row = n; break; }
    }
    if (!row || row.querySelectorAll(ITEM_SEL).length !== 1) return link.parentElement;
    for (let i = 0; i < 2; i++) {
      const p = row.parentElement;
      if (!p || /^(UL|OL|NAV|ASIDE|MAIN|BODY)$/.test(p.tagName)) break;
      if (p.children.length !== 1 || (p.parentElement?.children.length ?? 0) < 2) break;
      if (p.querySelectorAll(ITEM_SEL).length !== 1) break;
      row = p;
    }
    return row;
  }

  // Largest ancestor that still holds only this one chat link (the whole row, 3-dot button included).
  // rowOf climbs the DOM and reads computed styles; it runs for every link on every render,
  // so remember each link's row while it still holds that link.
  const rowCache = new WeakMap();
  function rowOf(link) {
    const known = rowCache.get(link);
    if (known?.isConnected && known.contains(link)) return known;
    const row = findRow(link);
    if (row) rowCache.set(link, row);
    return row;
  }

  function findRow(link) {
    // A pinned project's sidebar group, its chats included when it's expanded.
    if (link.matches(PROJ_SIDE_SEL)) return link.closest('li[data-box^="box:project:"]') ?? link.parentElement;
    if (link.matches(TRIG_CARD_SEL)) return link.closest('li') ?? cardRowOf(link);
    if (isCard(link)) return cardRowOf(link);
    let row = link;
    for (let i = 0; i < 3; i++) {
      const p = row.parentElement;
      if (!p || /^(UL|OL|NAV|ASIDE|BODY)$/.test(p.tagName)) break;
      if (p.querySelectorAll(ITEM_SEL).length !== 1) break;
      row = p;
    }
    return row;
  }

  // The controller decides archived/not from the title, so a chat Claude has archived gets the
  // suffix here, in memory only. Nothing is renamed.
  function toChat(link) {
    const id = idOf(link);
    if (!id) return null;
    const title = titleOf(link);
    const base = A.cleanTitle(title);
    const shown = nativeArchived.has(id) ? A.withSuffix(base) : base;
    return { id, title: shown, row: rowOf(link) };
  }

  function chats() {
    return [...document.querySelectorAll(ITEM_SEL)].map(toChat).filter(Boolean);
  }

  // Which chat, project or task does this element (a 3-dot button, say) belong to?
  // Project-page rows keep their 3-dot button 6 levels below the row link, so look up to 10.
  function chatAround(el) {
    for (let n = el, i = 0; n && i < 10; n = n.parentElement, i++) {
      if (/^(MAIN|NAV|ASIDE|BODY)$/.test(n.tagName)) break;
      const links = n.querySelectorAll?.(ITEM_SEL);
      if (links?.length === 1) return toChat(links[0]);
    }
    return null;
  }

  function currentChat() {
    const project = location.pathname.match(PROJ_HREF)?.[1];
    const id = location.pathname.match(CHAT_HREF)?.[1] ?? (project && `p:${project}`);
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
    if (isTrigger(id)) return;
    for (const link of linksFor(id).filter(showsTitle)) {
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
      if (linksFor(id).filter(showsTitle).some(link => titleOf(link).trim() !== o.name.trim())) setRowTitle(id, o.name);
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
      const id = hovered && idOf(hovered);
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
      if (isProject(chat.id)) {
        await call('RENAME', { chatId: chat.id.slice(2), name: next, project: true, unpin: !!want });
      } else {
        await call('RENAME', { chatId: chat.id, name: next, session: isSession(chat.id) });
        if (isSession(chat.id)) sessionTitles.set(chat.id, next);
      }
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

  // A chat in a menu without Claude's own Archive item (project-page rows): archive it the
  // way Claude's item does.
  async function setChatArchived(ctl, chat, want) {
    want ? nativeArchived.add(chat.id) : nativeArchived.delete(chat.id);
    ctl.render();
    try {
      await call('ARCHIVE_CHAT', { chatId: chat.id, archived: want });
    } catch (err) {
      console.error('[AI Chat Archive] archive failed, reverting:', err.message);
      want ? nativeArchived.delete(chat.id) : nativeArchived.add(chat.id);
      ctl.render();
    }
  }

  // A scheduled task: archive or unarchive every run of it.
  async function setTriggerArchived(ctl, task, want) {
    const runs = triggerRuns.get(task.id.slice(2)) ?? [];
    if (!runs.length) return;
    ctl.remember(task.id, want ? A.withSuffix(ctl.nameOf(task)) : A.cleanTitle(ctl.nameOf(task)));
    ctl.render();
    await Promise.allSettled(runs.map(async id => {
      if (nativeArchived.has(id) === want) return;
      await call('ARCHIVE_SESSION', { id, archived: want });
      want ? nativeArchived.add(id) : nativeArchived.delete(id);
    }));
    ctl.names.delete(task.id);
    ctl.render();
  }

  async function syncSessions(ctl) {
    try {
      const { titles, triggers, archived } = await call('SESSIONS');
      for (const [id, title] of Object.entries(titles)) {
        // Our own recent rename beats a listing that may still be catching up.
        const own = ctl.entry(id);
        if (!own || own.until === Infinity) sessionTitles.set(id, title);
      }
      triggerRuns.clear();
      for (const [trig, ids] of Object.entries(triggers)) triggerRuns.set(trig, ids);
      for (const id of Object.keys(titles)) nativeArchived.delete(id);
      for (const id of archived ?? []) nativeArchived.add(id);
      ctl.render();
    } catch (err) {
      console.warn('[AI Chat Archive] could not list sessions:', err.message);
    }
  }

  async function syncArchived(ctl) {
    try {
      const { chats: ids } = await call('ARCHIVED');
      for (const id of [...nativeArchived]) if (!isSession(id)) nativeArchived.delete(id);
      for (const id of ids) nativeArchived.add(id);
      ctl.render();
    } catch (err) {
      console.warn('[AI Chat Archive] could not list archived chats:', err.message);
    }
  }

  async function syncNames(ctl, withArchived = true) {
    syncSessions(ctl);
    if (withArchived) syncArchived(ctl);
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

  // ---- Show archived: Claude's own sidebar filter (Status: Active / Archived / All) ----
  // The eye switches that filter between Active and All, so it's the same setting the desktop
  // app and Claude's own menu use. Its value lives in Claude's own store in localStorage.
  const STATUS_HOLD_MS = 4000;
  let statusHeldUntil = 0;

  function nativeStatus() {
    try {
      return localStorage.getItem('dframe-store')?.match(/"recentsStatusFilter":"(\w+)"/)?.[1] ?? null;
    } catch { return null; }
  }

  // The Recents header's "Filter and group recents" button (data-list-filter); the English label
  // is only a fallback.
  function filterButton() {
    const buttons = [...document.querySelectorAll('nav button[aria-haspopup="menu"], aside button[aria-haspopup="menu"]')];
    const tagged = buttons.filter(b => b.hasAttribute('data-list-filter'));
    return tagged.find(onScreen) ?? tagged[0]
      ?? buttons.find(b => /^filter/i.test(b.getAttribute('aria-label') ?? ''));
  }

  // Claude's menus ignore clicks sent from the extension's own world, so the page-world bridge
  // (claude-page.js) opens the filter menu out of sight and picks Status > Active or All.
  async function setNativeStatus(show) {
    if (!filterButton()) return false;
    statusHeldUntil = Date.now() + STATUS_HOLD_MS;
    try {
      // Let the eye's own click finish first: a menu opened during it counts that click as
      // "outside" and closes again at once.
      await new Promise(r => setTimeout(r, 60));
      const r = await call('STATUS', { show });
      if (!r?.ok) console.warn(`[AI Chat Archive] could not switch the sidebar filter: ${r?.step}, status is ${r?.status}`);
      return !!r?.ok;
    } catch (err) {
      console.warn('[AI Chat Archive] could not switch the sidebar filter:', err.message);
      return false;
    }
  }

  // Follow the filter when it was changed in Claude's own menu (or another tab).
  function followNativeStatus(ctl) {
    if (Date.now() < statusHeldUntil) return;
    const status = nativeStatus();
    if (status) ctl.show = status !== 'active';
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

  // Hub layout (Dec 2026): the toggle floats (position: absolute) over the sidebar's top-left
  // corner, so an eye placed next to it would sit right underneath it. The eye goes into the
  // sidebar's header row instead, right before the mode switcher (or at the end of the row).
  function hubHeader(toggle) {
    if (getComputedStyle(toggle).position !== 'absolute') return null;
    const t = toggle.getBoundingClientRect();
    return [...(toggle.closest('aside')?.querySelectorAll('header') ?? [])]
      .find(h => onScreen(h) && h.getBoundingClientRect().top < t.bottom) ?? null;
  }

  function syncEye(ctl) {
    const toggle = findSidebarToggle(); // only exists while the sidebar is open
    let eye = document.getElementById('aa-eye-claude');
    if (!toggle) { eye?.remove(); return; }

    const hub = hubHeader(toggle);
    const hubAnchor = hub?.querySelector(':scope > [data-compact-mode-switcher]') ?? null;
    const bar = hub ? null : toggle.closest('.df-titlebar');
    const t = toggle.getBoundingClientRect();
    const b = bar?.getBoundingClientRect();
    const atEnd = !!bar && t.width > 0 && t.left - b.left < b.width / 3;

    if (eye) {
      const placed = hub
        ? eye.parentElement === hub && (hubAnchor ? eye.nextElementSibling === hubAnchor : hub.lastElementChild === eye)
        : atEnd
          ? eye.parentElement === bar && bar.lastElementChild === eye
          : eye.nextElementSibling === toggle;
      if (placed) return;
      eye.remove();
    }
    eye = buildEye(toggle, ctl);
    if (hub) {
      eye.dataset.aaPlace = 'hub';
      hubAnchor ? hubAnchor.before(eye) : hub.append(eye);
    } else if (atEnd) {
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
    const onChats = onRecents();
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
    const label = item.querySelector('.truncate') ?? item.querySelector('span');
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
      if (isTrigger(chat.id)) setTriggerArchived(ctl, chat, !archived);
      else setChatArchived(ctl, chat, !archived);
    });

    anchor.before(item);

    // Export, right under Archive: chats only (AI Exporter can't export sessions or projects).
    if (isProject(chat.id) || isTrigger(chat.id) || isSession(chat.id)) return;
    A.addExportItem(item, {
      onPick: () => A.exportChat({
        isOpen: () => location.pathname.match(CHAT_HREF)?.[1] === chat.id,
        open: () => linksFor(chat.id)[0]?.click(),
      }),
    });
  }

  // Chats, sessions and projects use Claude's own Archive and Unarchive items.
  const NATIVE_ITEM_SEL = ['archive-chat-trigger', 'unarchive-chat-trigger', 'archive-session-trigger',
    'unarchive-session-trigger'].map(t => `[data-testid="${t}"]`).join(', ');
  const UNARCHIVE_SEL = '[data-testid="unarchive-chat-trigger"], [data-testid="unarchive-session-trigger"]';
  const COPY_LINK_SEL = '[data-testid="copy-chat-link-trigger"]';
  const find = (node, sel) => (node.matches?.(sel) ? node : node.querySelector?.(sel));

  // Under Claude's own Archive/Unarchive: Export (merged build only).
  function decorateNativeItem(native, ctl) {
    const chat = menuChat();
    if (!chat || isProject(chat.id) || isTrigger(chat.id)) return;
    lastMenuChat = chat;
    // Recents page with the eye on: Claude takes this archived chat for an active one, so its
    // menu offers Archive. Ours (Unarchive) takes its place.
    if (!native.matches(UNARCHIVE_SEL) && !isSession(chat.id) && nativeArchived.has(chat.id)) {
      native.style.setProperty('display', 'none', 'important');
      native.setAttribute('aria-hidden', 'true');
      injectMenuItem(native, ctl, { sample: native, chat });
      return;
    }
    if (native.matches(UNARCHIVE_SEL) && !native.dataset.aaHooked) {
      native.dataset.aaHooked = '1';
      native.addEventListener('click', () => { nativeArchived.delete(chat.id); ctl.render(); });
    } else if (!native.matches(UNARCHIVE_SEL) && !native.dataset.aaHooked) {
      native.dataset.aaHooked = '1';
      native.addEventListener('click', () => {
        nativeArchived.add(chat.id);
        ctl.render(); // claude-page.js loads the list again, so with the eye on it stays, greyed
      });
    }
    if (isSession(chat.id)) return;
    A.addExportItem(native, {
      onPick: () => A.exportChat({
        isOpen: () => location.pathname.match(CHAT_HREF)?.[1] === chat.id,
        open: () => linksFor(chat.id)[0]?.click(),
      }),
    });
  }

  // Recents page: its Active tab (no surface) and its Archived tab.
  const recentsSurface = () => (/^\/chats\/?$/.test(location.pathname)
    ? new URLSearchParams(location.search).get('surface') ?? 'active' : null);
  const onRecents = () => recentsSurface() === 'active';

  // ---- Wire up ----
  const adapter = {
    storageKey: 'aa_show_claude',
    legacyKey: 'cla_show_archived',
    chats,
    syncUi(ctl) { followNativeStatus(ctl); syncEye(ctl); syncPageEye(ctl); applyTitles(); },
    // Claude's own Archived tab lists only archived chats: never hide or grey them there.
    siteFilters: chat => (recentsSurface() === 'archived' && chat.row.closest('main') ? 'page' : null),
    setShow: show => setNativeStatus(show),
    onAdded(node, ctl) {
      const native = find(node, NATIVE_ITEM_SEL);
      if (native) { decorateNativeItem(native, ctl); return; }
      // Scheduled-task cards: their menu has no Rename or Delete test id; ours goes before the last item.
      const copy = find(node, COPY_LINK_SEL);
      const task = copy && menuChat();
      if (task && isTrigger(task.id)) {
        const last = [...copy.parentElement.querySelectorAll('[role="menuitem"]')].at(-1);
        if (last && triggerRuns.get(task.id.slice(2))?.length) injectMenuItem(last, ctl, { sample: copy, chat: task });
        return;
      }
      // Menus without Claude's Archive (project-page rows): our item, before Delete.
      const del = find(node, '[data-testid="delete-chat-trigger"]');
      if (del && !del.parentElement?.querySelector(NATIVE_ITEM_SEL)) {
        const chat = menuChat();
        if (chat && !isProject(chat.id) && !isTrigger(chat.id)) injectMenuItem(del, ctl, { chat });
      }
    },
    async start(ctl) {
      liveCtl = ctl;
      // Showing or hiding the sidebar only flips data-collapsed: no nodes are added, so the main
      // observer misses it and the page-header eye would not appear or go.
      new MutationObserver(() => { ctl.schedule(); setTimeout(() => ctl.render(), 400); })
        .observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-collapsed'] });
      followNativeStatus(ctl);
      // Grey what the page has already seen, then fetch the whole archive at once instead of
      // waiting for the page to go idle.
      call('SEEN').then(ids => { for (const id of ids ?? []) nativeArchived.add(id); ctl.render(); }).catch(() => {});
      syncArchived(ctl);
      watchTooltips();
      trackSidebarHover();
      A.watchNativeRename({
        inputSel: 'input[aria-label="Rename"], [data-editing] input',
        chatIdFor: () => lastMenuChat?.id ?? location.pathname.match(CHAT_HREF)?.[1],
        realTitle: id => titleOverrides.get(id)?.name ?? null,
        save: (id, title) => setArchived(ctl, chats().find(c => c.id === id) ?? { id, title, row: null }, null, title),
      });
      // The chat and session lists wait until the page has drawn itself, so they don't compete
      // with Claude's own requests while it loads.
      const idle = globalThis.requestIdleCallback ?? (fn => setTimeout(fn, 1500));
      idle(() => syncNames(ctl, false), { timeout: 4000 });
      let last = Date.now();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || Date.now() - last < RESYNC_MS) return;
        last = Date.now();
        syncNames(ctl);
      });
    },
  };

  adapter.itemSel = ITEM_SEL;
  new A.Controller(adapter).start();
})();
