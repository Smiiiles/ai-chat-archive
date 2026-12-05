// AI Chat Archive - deepseek.js (chat.deepseek.com adapter)
// DeepSeek has a real rename API, but it acks-and-drops like Claude's, so deepseek-page.js
// reads the title back. This file is the DOM side: rows, month headers, menu, eye, cache.
(() => {
  'use strict';
  const A = globalThis.AIArchive;

  const ROW_SEL = 'a[href^="/a/chat/s/"]';
  // Multi-select mode: rows lose their href and become toggle buttons with a checkbox.
  const SEL_ROW_SEL = 'a[role="button"][aria-pressed]:not([href])';
  const ANY_ROW_SEL = `${ROW_SEL}, ${SEL_ROW_SEL}`;
  const BULK_ID = 'aa-bulk-ds';
  const BULK_DIVIDER_ID = 'aa-bulk-ds-divider';
  const CHAT_HREF = /^\/a\/chat\/s\/([0-9a-z-]+)/i;
  const MENU_SEL = 'div.ds-dropdown-menu[role="menu"]';
  const MENU_ITEM_SEL = 'div.ds-dropdown-menu-option';
  const MENU_WRAP_SEL = '.ds-floating-position-wrapper';
  const PAGE_TITLE_SELS = ['._2be88ba .afa34042', '._2be88ba .d00ed9c9'];
  const EYE_SIZE = '16px';
  const OVERRIDE_STALE_MS = 20000;
  const RESYNC_MS = 30000;
  const MUTE_SAFETY_MS = 2000;

  const TOGGLE_ICON = 'M9.67272 0.522841';
  const SEARCH_ICON = 'M11.748 6.7028';
  const DOTS_ICON = 'M4.55146 8.00001';

  const titleOverrides = new Map();
  let CTL = null;

  // Renames go out one at a time, so a bulk archive can't trip DeepSeek's rate limits.
  let netQueue = Promise.resolve();
  function enqueue(fn) {
    const run = netQueue.then(fn, fn);
    netQueue = run.catch(() => {});
    return run;
  }

  // ---- Bridge ----
  let reqId = 0;
  const pending = new Map();

  window.addEventListener('message', e => {
    const m = e.data;
    if (e.source !== window || e.origin !== location.origin || m?.source !== 'AIA_PAGE_DS') return;
    const p = pending.get(m.requestId);
    if (!p) return;
    pending.delete(m.requestId);
    m.ok ? p.resolve(m.data) : p.reject(new Error(m.error || 'request failed'));
  });

  function call(type, payload = {}) {
    return new Promise((resolve, reject) => {
      const id = ++reqId;
      pending.set(id, { resolve, reject });
      window.postMessage({ source: 'AIA_EXT_DS', requestId: id, type, ...payload }, location.origin);
      setTimeout(() => { if (pending.delete(id)) reject(new Error('timeout')); }, 60000);
    });
  }

  // ---- Rows ----
  const titleEl = link => {
    for (const c of link.children) {
      if (c.tagName !== 'DIV') continue;
      if (c.classList.contains('ds-focus-ring')) continue;
      if (c.querySelector('[role="button"]')) continue;
      return c;
    }
    return null;
  };

  function toChat(link) {
    const id = link.getAttribute('href')?.match(CHAT_HREF)?.[1];
    if (!id) return null;
    // Remember the id on the element: DeepSeek reuses it in multi-select mode, minus the href.
    if (link.dataset.aaId !== id) link.dataset.aaId = id;
    const t = titleEl(link);
    return { id, title: t ? t.textContent ?? '' : '', row: link };
  }

  const bare = t => A.cleanTitle(t ?? '').trim();

  function knownTitleMatches(id, title) {
    const known = CTL?.names.get(id)?.name;
    return known === undefined || bare(known) === bare(title);
  }

  // Multi-select rows have no href. Use the id we tagged earlier when the title still agrees,
  // else the first unused chat with the same title in the server listing (listing order).
  function toSelectChat(row, used) {
    if (!row.querySelector('.ds-checkbox')) return null;
    const t = titleEl(row);
    const title = t ? t.textContent ?? '' : '';
    const tagged = row.dataset.aaId;
    if (tagged && !used.has(tagged) && knownTitleMatches(tagged, title)) return { id: tagged, title, row };
    for (const [id, e] of CTL?.names ?? []) {
      if (!used.has(id) && bare(e.name) === bare(title)) return { id, title, row };
    }
    return { id: `aa-unknown-${used.size}`, title, row, noId: true };
  }

  function chats() {
    const out = [];
    const used = new Set();
    for (const row of document.querySelectorAll(ANY_ROW_SEL)) {
      const chat = row.hasAttribute('href') ? toChat(row) : toSelectChat(row, used);
      if (!chat) continue;
      used.add(chat.id);
      out.push(chat);
    }
    return out;
  }

  function linksFor(id) {
    return chats().filter(c => c.id === id).map(c => c.row);
  }

  // ---- Month groups ----
  function syncMonthGroups(ctl) {
    const groups = new Map();
    for (const chat of chats()) {
      const g = chat.row?.parentElement;
      if (!g) continue;
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(chat);
    }
    for (const [g, rows] of groups) {
      const allHidden = rows.every(r => ctl.isArchived(r) && !ctl.show);
      if (allHidden) g.style.setProperty('display', 'none', 'important');
      else g.style.removeProperty('display');
    }
  }

  // ---- Menu: which chat does this menu belong to? ----
  const menuChatCache = new WeakMap();

  function isDotsButton(el) {
    if (el?.getAttribute?.('role') !== 'button') return false;
    const p = el.querySelector('svg path');
    return !!p && (p.getAttribute('d') ?? '').startsWith(DOTS_ICON);
  }

  let lastTriggerChat = null;
  function onPointerDownCapture(e) {
    const el = e.target;
    if (!el?.closest) return;
    const dots = el.closest('div[role="button"]');
    if (!dots || !isDotsButton(dots)) return;
    const link = dots.closest(ROW_SEL);
    if (link) lastTriggerChat = toChat(link);
  }
  document.addEventListener('pointerdown', onPointerDownCapture, true);
  document.addEventListener('mousedown', onPointerDownCapture, true);

  function currentChat() {
    const id = location.pathname.match(/\/a\/chat\/s\/([0-9a-z-]+)/i)?.[1];
    if (!id) return null;
    const known = chats().find(c => c.id === id);
    return known ?? { id, title: document.title, row: null };
  }

  function nearestRowTo(menu) {
    const wrap = menu.closest(MENU_WRAP_SEL);
    if (!wrap) return null;
    const r = wrap.getBoundingClientRect();
    if (!r.height && !r.width) return null;
    const midY = r.top + r.height / 2;
    let best = null, bestDist = Infinity;
    for (const link of document.querySelectorAll(ROW_SEL)) {
      const lr = link.getBoundingClientRect();
      if (!lr.height) continue;
      const d = Math.abs((lr.top + lr.bottom) / 2 - midY);
      if (d < bestDist) { bestDist = d; best = link; }
    }
    return best ? toChat(best) : null;
  }

  function resolveMenuChat(menu) {
    if (menuChatCache.has(menu)) return menuChatCache.get(menu);
    let chat = null;
    if (lastTriggerChat) {
      const link = linksFor(lastTriggerChat.id)[0];
      chat = link ? toChat(link) : lastTriggerChat;
    }
    if (!chat) chat = nearestRowTo(menu);
    if (!chat) chat = currentChat();
    menuChatCache.set(menu, chat);
    lastTriggerChat = null;
    return chat;
  }

  // Keep the specific wrapper hidden until DeepSeek's own teardown removes it from the DOM.
  // Poll on rAF; release when gone, or after a safety timeout. Does NOT remove anything, so
  // the wrapper stays as the future mount point.
  function muteWrapperUntilGone(wrap) {
    if (!wrap) return;
    wrap.style.setProperty('visibility', 'hidden', 'important');
    const deadline = Date.now() + MUTE_SAFETY_MS;
    (function poll() {
      if (!wrap.isConnected) return;
      const menu = wrap.querySelector(MENU_SEL);
      if (!menu) { wrap.style.removeProperty('visibility'); return; }
      if (Date.now() > deadline) { wrap.style.removeProperty('visibility'); return; }
      requestAnimationFrame(poll);
    })();
  }

  function muteOpenMenus() {
    for (const menu of document.querySelectorAll(MENU_SEL)) {
      muteWrapperUntilGone(menu.closest(MENU_WRAP_SEL));
    }
  }

  // ---- Titles (row + page header) ----
  function setRowTitle(id, name) {
    for (const link of linksFor(id)) {
      const t = titleEl(link);
      if (t) t.textContent = name;
    }
  }

  function setPageTitle(id, name) {
    if (id !== currentChat()?.id) return;
    for (const sel of PAGE_TITLE_SELS) {
      for (const el of document.querySelectorAll(sel)) {
        if (el.textContent.trim() === name.trim()) continue;
        el.textContent = name;
      }
    }
    const prev = document.title;
    const idx = prev.indexOf(' - ');
    const suffix = idx >= 0 ? prev.slice(idx) : '';
    if (prev.startsWith(name) || !prev) return;
    if (suffix) document.title = name + suffix;
  }

  function applyTitles() {
    for (const [id, o] of titleOverrides) {
      for (const link of linksFor(id)) {
        const t = titleEl(link);
        if (t && t.textContent.trim() !== o.name.trim()) t.textContent = o.name;
      }
      setPageTitle(id, o.name);
    }
  }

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
      const hovered = document.querySelector(`${ROW_SEL}:is(:hover, :focus-visible)`);
      const id = hovered?.getAttribute('href')?.match(CHAT_HREF)?.[1];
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
        if (node.parentElement?.closest(ROW_SEL)) continue;
        node.nodeValue = value.replace(trimmed, o.name);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  // ---- Archive / unarchive ----
  // nextName: set this exact title instead (a rename saved in DeepSeek's own Rename field).
  async function setArchived(ctl, chat, want, nextName) {
    if (chat.title === '' && !ctl.entry(chat.id)) {
      console.warn('[AI Chat Archive] skipping archive on untitled DeepSeek chat');
      return;
    }
    const name = ctl.nameOf(chat);
    const next = nextName ?? (want ? A.withSuffix(name) : A.cleanTitle(name));
    const previous = ctl.names.get(chat.id);
    ctl.remember(chat.id, next);
    setRowTitle(chat.id, next);
    setPageTitle(chat.id, next);
    const old = new Set([...(titleOverrides.get(chat.id)?.old ?? []), chat.title.trim(), name.trim()]);
    old.delete(next.trim());
    old.delete('');
    titleOverrides.set(chat.id, { name: next, at: Date.now(), old });
    // No ctl.render() here: touching the row during DeepSeek's own operation kills its 3-dot.
    try {
      await enqueue(() => call('RENAME', { chatId: chat.id, title: next }));
      ctl.remember(chat.id, next, 60000);
      for (const ms of [1500, 8000]) setTimeout(() => syncNames(ctl), ms);
    } catch (err) {
      console.error('[AI Chat Archive] rename failed, reverting:', err.message);
      ctl.restore(chat.id, previous);
      titleOverrides.delete(chat.id);
      setRowTitle(chat.id, name);
      setPageTitle(chat.id, name);
      ctl.render();
    }
  }

  async function syncNames(ctl) {
    try {
      const listing = await call('LIST');
      for (const [id, o] of titleOverrides) {
        if (id in listing && listing[id] !== o.name && Date.now() - o.at > OVERRIDE_STALE_MS) titleOverrides.delete(id);
      }
      ctl.replaceNames(Object.entries(listing));
      ctl.render();
    } catch (err) {
      console.warn('[AI Chat Archive] could not sync DeepSeek list, using sidebar titles:', err.message);
    }
  }

  // ---- Eye ----
  const isOurs = el => el.id === 'aa-eye-deepseek';

  function isToggle(el) {
    if (el.getAttribute?.('role') !== 'button') return false;
    const p = el.querySelector('svg path');
    return !!p && (p.getAttribute('d') ?? '').startsWith(TOGGLE_ICON);
  }

  function isSearch(el) {
    if (el.getAttribute?.('role') !== 'button') return false;
    const p = el.querySelector('svg path');
    return !!p && (p.getAttribute('d') ?? '').startsWith(SEARCH_ICON);
  }

  // Multi-select mode removes DeepSeek's search button (after a fade-out). Keep the eye in the
  // header group it was placed in, next to the toggle, instead of losing it.
  let eyeGroup = null;

  function findOpenToggle() {
    if (eyeGroup?.isConnected && document.querySelector(SEL_ROW_SEL)) {
      const t = [...eyeGroup.children].find(c => !isOurs(c) && isToggle(c));
      if (t) return t;
    }
    for (const el of document.querySelectorAll('div[role="button"]')) {
      if (isOurs(el) || !isToggle(el)) continue;
      const group = el.parentElement;
      if (!group) continue;
      const buttons = [...group.children].filter(c => c.getAttribute?.('role') === 'button' && !isOurs(c));
      if (buttons.length !== 2) continue;
      if (!buttons.some(b => b !== el && isSearch(b))) continue;
      if (group.querySelector('input[type="file"]')) continue;
      return el;
    }
    return null;
  }

  function buildEye(toggle, ctl) {
    const eye = toggle.cloneNode(true);
    A.scrub(eye, ['id', 'aria-pressed', 'tabindex', 'style']);
    eye.id = 'aa-eye-deepseek';
    eye.dataset.aaSize = EYE_SIZE;
    eye.classList.add('aa-eye-ds');
    const iconWrap = eye.querySelector('.ds-button__icon');
    if (iconWrap) iconWrap.replaceChildren(A.eyeSvg(ctl.show, EYE_SIZE));
    else eye.replaceChildren(A.eyeSvg(ctl.show, EYE_SIZE));
    A.bindEye(eye, ctl);
    return eye;
  }

  function syncEye(ctl) {
    const toggle = findOpenToggle();
    const eye = document.getElementById('aa-eye-deepseek');

    if (!toggle) { eye?.remove(); return; }

    const search = [...toggle.parentElement.children]
      .find(c => c.getAttribute?.('role') === 'button' && !isOurs(c) && c !== toggle && isSearch(c));
    const anchor = search ?? toggle;
    if (eye && eye.parentElement === anchor.parentElement && eye.nextElementSibling === anchor) return;
    eye?.remove();
    anchor.before(buildEye(toggle, ctl));
    eyeGroup = toggle.parentElement;
    watchEyeSlide(eyeGroup);
  }

  // When DeepSeek adds or removes the search button next to the eye, the eye would jump.
  // Measure it on every change to the group and slide it from where it was (FLIP), before paint.
  function watchEyeSlide(group) {
    if (group.dataset.aaSlide) return;
    group.dataset.aaSlide = '1';
    const left = () => {
      const eye = document.getElementById('aa-eye-deepseek');
      return eye?.parentElement === group ? eye.getBoundingClientRect().left : null;
    };
    let last = left();
    new MutationObserver(() => {
      const now = left();
      const eye = document.getElementById('aa-eye-deepseek');
      if (eye && last !== null && now !== null && Math.abs(now - last) > 1) {
        eye.animate([{ transform: `translateX(${last - now}px)` }, { transform: 'translateX(0)' }],
          { duration: 200, easing: 'ease-out' });
      }
      last = now;
    }).observe(group, { childList: true });
  }

  // ---- Multi-select: Archive/Unarchive in the bottom action bar, between Pin and Delete ----
  const ownText = el => [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE)
    .map(n => n.nodeValue).join('').trim();

  // { pinWrap, delWrap }: the wrappers around DeepSeek's Pin and Delete buttons.
  function findBulkBar() {
    for (const del of document.querySelectorAll('button')) {
      if (!/^delete$/i.test(ownText(del))) continue;
      const delWrap = del.parentElement;
      const bar = delWrap?.parentElement;
      if (!bar || delWrap.id === BULK_ID) continue;
      const pin = [...bar.querySelectorAll(':scope > * > button')].find(b => /^(un)?pin$/i.test(ownText(b)));
      if (pin) return { pinWrap: pin.parentElement, delWrap };
    }
    return null;
  }

  function selectedChats() {
    return chats().filter(c => c.row.matches(SEL_ROW_SEL) && c.row.getAttribute('aria-pressed') === 'true');
  }

  // The state most of the selection is in wins; a tie offers Archive.
  function bulkWantsArchive(ctl, selected) {
    const archived = selected.filter(c => ctl.isArchived(c)).length;
    return archived <= selected.length - archived;
  }

  function setBulkLabel(wrap, text) {
    const btn = wrap.querySelector('button');
    const node = btn && [...btn.childNodes].find(n => n.nodeType === Node.TEXT_NODE && n.nodeValue.trim());
    if (node && node.nodeValue !== text) node.nodeValue = text;
  }

  function updateBulkLabel(ctl) {
    const wrap = document.getElementById(BULK_ID);
    if (wrap) setBulkLabel(wrap, A.t(bulkWantsArchive(ctl, selectedChats()) ? 'archive' : 'unarchive'));
  }

  function bulkArchive(ctl) {
    const selected = selectedChats();
    const want = bulkWantsArchive(ctl, selected);
    for (const chat of selected) {
      if (chat.noId) { console.warn('[AI Chat Archive] no chat id for selected row, skipped:', chat.title); continue; }
      if (ctl.isArchived(chat) === want) continue;
      if (chat.title === '' && !ctl.entry(chat.id)) continue;
      // A chat about to be hidden must not stay selected, or Delete would take it along unseen.
      if (want && !ctl.show) chat.row.click();
      setArchived(ctl, chat, want);
    }
    ctl.render();
    updateBulkLabel(ctl);
  }

  function syncBulk(ctl) {
    const bar = findBulkBar();
    let wrap = document.getElementById(BULK_ID);
    const divider = document.getElementById(BULK_DIVIDER_ID);
    if (!bar) { wrap?.remove(); divider?.remove(); return; }
    const placed = wrap && wrap.previousElementSibling?.previousElementSibling === bar.pinWrap
      && wrap.nextElementSibling?.nextElementSibling === bar.delWrap;
    if (!placed) {
      wrap?.remove();
      divider?.remove();
      wrap = bar.pinWrap.cloneNode(true);
      A.scrub(wrap, ['id', 'aria-pressed', 'aria-disabled', 'disabled']);
      wrap.id = BULK_ID;
      wrap.querySelector('button .ds-icon')?.replaceChildren(A.icon('archive', '16px'));
      wrap.querySelector('button')?.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        bulkArchive(ctl);
      });
      const nativeDivider = bar.pinWrap.nextElementSibling;
      if (nativeDivider && nativeDivider !== bar.delWrap && !nativeDivider.querySelector('button')) {
        const d = nativeDivider.cloneNode(true);
        d.id = BULK_DIVIDER_ID;
        bar.delWrap.before(d);
        d.before(wrap);
      } else {
        bar.delWrap.before(wrap);
      }
    }
    updateBulkLabel(ctl);
  }

  // Archived rows must never stay selected while hidden (Delete would include them).
  function deselectHidden(ctl) {
    if (ctl.show) return;
    for (const chat of selectedChats()) if (ctl.isArchived(chat)) chat.row.click();
  }

  // Selecting rows only flips aria-pressed, which the shared observer doesn't watch.
  function watchSelection(ctl) {
    new MutationObserver(() => updateBulkLabel(ctl))
      .observe(document.body, { attributes: true, attributeFilter: ['aria-pressed'], subtree: true });
  }

  // ---- Menu item ----
  function renderMenuItem(menu, ctl, chat) {
    const items = [...menu.querySelectorAll(MENU_ITEM_SEL)];
    const renameItem = items.find(i => /^(rename|rename chat)$/i.test(i.querySelector('.ds-dropdown-menu-option__label')?.textContent?.trim() ?? ''));
    const deleteItem = items.find(i => /^delete$/i.test(i.querySelector('.ds-dropdown-menu-option__label')?.textContent?.trim() ?? ''));
    if (!renameItem || !deleteItem) return;
    menu.querySelector('#aa-menu-item')?.remove();

    if (!chat) return;
    if (chat.title === '' && !ctl.entry(chat.id)) return;
    const archived = ctl.isArchived(chat);

    const item = renameItem.cloneNode(true);
    A.scrub(item, ['id', 'aria-expanded', 'aria-haspopup', 'tabindex']);
    item.id = 'aa-menu-item';
    item.setAttribute('role', 'menuitem');
    item.setAttribute('tabindex', '-1');
    item.classList.remove('ds-dropdown-menu-option--error');
    const glyph = item.querySelector('.ds-dropdown-menu-option__icon');
    if (glyph) glyph.replaceChildren(A.icon('archive', '16px'));
    const label = item.querySelector('.ds-dropdown-menu-option__label');
    if (label) label.textContent = A.t(archived ? 'unarchive' : 'archive');

    item.addEventListener('click', e => {
      e.stopPropagation();
      const want = !archived;
      const closing = !ctl.show;
      if (closing) muteOpenMenus();
      setArchived(ctl, chat, want);
      if (!closing && menu.isConnected) {
        const next = want ? A.withSuffix(ctl.nameOf(chat)) : A.cleanTitle(ctl.nameOf(chat));
        ctl.remember(chat.id, next);
        renderMenuItem(menu, ctl, chat);
      }
    });

    deleteItem.before(item);

    A.addExportItem(item, {
      iconSize: '16px',
      onPick: () => A.exportChat({
        isOpen: () => location.pathname.match(CHAT_HREF)?.[1] === chat.id,
        open: () => linksFor(chat.id)[0]?.click(),
      }),
    });
  }

  let lastMenuChat = null; // chat of the last menu we added our item to

  function injectMenuItem(menu, ctl) {
    const chat = resolveMenuChat(menu);
    if (chat) lastMenuChat = chat;
    renderMenuItem(menu, ctl, chat);
  }

  // ---- Wire up ----
  new A.Controller({
    storageKey: 'aa_show_deepseek',
    chats,
    syncUi(ctl) {
      syncEye(ctl);
      applyTitles();
      syncMonthGroups(ctl);
      deselectHidden(ctl);
      syncBulk(ctl);
    },
    onAdded(node, ctl) {
      const menu = node.matches?.(MENU_SEL) ? node : node.querySelector?.(MENU_SEL);
      if (menu) injectMenuItem(menu, ctl);
    },
    async start(ctl) {
      CTL = ctl;
      watchTooltips();
      watchSelection(ctl);
      A.watchNativeRename({
        inputSel: 'input.ds-input__input[maxlength="1024"]',
        chatIdFor: input => (input.closest('._2be88ba') ? currentChat()?.id : lastMenuChat?.id),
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
  }).start();
})();
