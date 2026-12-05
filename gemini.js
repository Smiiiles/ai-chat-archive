// AI Chat Archive - gemini.js (gemini.google.com adapter)
// Gemini has no public rename API, so archiving drives Gemini's own Rename dialog
// (hidden while it runs) and appends " ^archived" to the title.
(() => {
  'use strict';
  const A = globalThis.AIArchive;

  const ROW_SEL = 'gem-nav-list-item[data-test-id="conversation"]';
  const TRIGGER_SEL = '[data-test-id="actions-menu-button"]';
  const ICON_SIZE = '16px';
  const BUSY_CLASS = 'aa-busy';
  // Gemini sends the rename in the background and loses it if the tab closes too soon,
  // so warn on leave for this long after each save.
  const SAVE_GRACE_MS = 10000;
  let savingUntil = 0;
  window.addEventListener('beforeunload', e => {
    if (Date.now() >= savingUntil) return;
    e.preventDefault();
    e.returnValue = '';
  });

  // ---- Sidebar DOM ----
  function toChat(row) {
    const link = row.querySelector('a[href*="/app/"]');
    const id = link?.getAttribute('href').match(/\/app\/([0-9a-z]+)/i)?.[1];
    if (!id) return null;
    const title = row.querySelector('.title-text')?.textContent ?? link.getAttribute('aria-label') ?? '';
    return { id, title, row };
  }

  function chats() {
    return [...document.querySelectorAll(ROW_SEL)].map(toChat).filter(Boolean);
  }

  let lastTriggerRow = null;
  document.addEventListener('pointerdown', e => {
    const trigger = e.target.closest?.(TRIGGER_SEL);
    if (trigger) lastTriggerRow = trigger.closest(ROW_SEL);
  }, true);

  function menuChat() {
    const open = document.querySelector(`${TRIGGER_SEL}[aria-expanded="true"]`);
    const row = open?.closest(ROW_SEL) ?? lastTriggerRow;
    return row ? toChat(row) : null;
  }

  // ---- Archive / unarchive through the native Rename dialog ----
  function setNativeValue(input, value) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  async function setArchived(ctl, chat, want, panel) {
    const renameItem = panel.querySelector('[data-test-id="rename-button"]');
    if (!renameItem) return;
    document.body.classList.add(BUSY_CLASS);
    try {
      renameItem.click();
      const input = await A.waitFor(() => document.querySelector('edit-title-dialog input'));
      const current = input.value || chat.title;
      const next = want ? A.withSuffix(current) : A.cleanTitle(current);
      setNativeValue(input, next);
      const save = await A.waitFor(() => {
        const b = document.querySelector('edit-title-dialog [data-test-id="save-button"] button');
        return b && !b.disabled ? b : null;
      });
      save.click();
      savingUntil = Date.now() + SAVE_GRACE_MS;
      await A.waitFor(() => !document.querySelector('edit-title-dialog'));
      ctl.remember(chat.id, next);
      ctl.render();
    } catch (err) {
      console.error('[AI Chat Archive] archive failed:', err.message);
      const cancel = document.querySelector('edit-title-dialog mat-dialog-actions button');
      cancel?.click();
    } finally {
      document.body.classList.remove(BUSY_CLASS);
    }
  }

  // ---- Eye buttons: clones of Gemini's own icon buttons ----
  const CLONE_STRIP = ['id', 'jslog', 'aria-describedby', 'cdk-describedby-host', 'aria-expanded'];

  function swapGlyph(root, ctl) {
    const svg = A.eyeSvg(ctl.show, ICON_SIZE);
    const glyph = root.querySelector('mat-icon');
    glyph ? glyph.replaceWith(svg) : root.append(svg);
  }

  // Sidebar open: left of the search button.
  function syncHeaderEye(ctl) {
    const header = document.querySelector('.sidenav-header-buttons');
    if (!header || header.querySelector('.aa-eye')) return;
    const source = header.querySelector('.close-sidenav-button');
    if (!source) return;
    const eye = source.cloneNode(true);
    A.scrub(eye, CLONE_STRIP);
    eye.classList.remove('close-sidenav-button', 'close-sidenav-button-desktop');
    eye.dataset.aaSize = ICON_SIZE;
    eye.classList.add('aa-eye-gem');
    swapGlyph(eye, ctl);
    A.bindEye(eye, ctl);
    header.prepend(eye);
  }

  // Sidebar collapsed: under the last icon of the vertical rail.
  function syncRailEye(ctl) {
    const list = document.querySelector('mat-nav-list.top-nav-collapsed');
    if (!list) return;
    const native = [...list.children].filter(c =>
      c.tagName === 'GEM-NAV-LIST-ITEM' && !c.classList.contains('aa-eye'));
    const last = native.at(-1);
    if (!last) return;

    let eye = list.querySelector(':scope > .aa-eye');
    if (eye && eye.previousElementSibling === last) return;
    if (!eye) {
      eye = last.cloneNode(true);
      A.scrub(eye, [...CLONE_STRIP, 'data-test-id', 'title', 'href', 'aria-label']);
      eye.dataset.aaSize = ICON_SIZE;
      eye.classList.add('aa-eye-gem');
      const anchor = eye.querySelector('a');
      anchor?.setAttribute('role', 'button');
      anchor?.setAttribute('tabindex', '0');
      anchor?.setAttribute('aria-label', A.t('showArchived'));
      swapGlyph(eye, ctl);
      A.bindEye(eye, ctl);
    }
    last.after(eye);
  }

  // ---- Context menu item: a clone of "Rename" ----
  function injectMenuItem(panel, ctl) {
    const rename = panel.querySelector('[data-test-id="rename-button"]');
    const del = panel.querySelector('[data-test-id="delete-button"]');
    if (!rename || !del) return;
    panel.querySelector('#aa-menu-item')?.remove();

    const chat = menuChat();
    if (!chat) return;
    const archived = ctl.isArchived(chat);

    const item = rename.cloneNode(true);
    A.scrub(item, ['jslog', 'id']);
    item.setAttribute('data-test-id', 'aa-menu-item');
    item.id = 'aa-menu-item';
    const glyph = item.querySelector('mat-icon');
    glyph?.replaceWith(A.icon('archive', ICON_SIZE));
    const label = item.querySelector('.gem-menu-item-label');
    if (label) label.textContent = A.t(archived ? 'unarchive' : 'archive');

    item.addEventListener('click', e => {
      e.stopPropagation();
      setArchived(ctl, chat, !archived, panel);
    });
    del.before(item);

    A.addExportItem(item, {
      iconSize: ICON_SIZE,
      onPick: () => A.exportChat({
        isOpen: () => location.pathname.includes(`/app/${chat.id}`),
        open: () => chat.row.querySelector('a[href*="/app/"]')?.click(),
      }),
    });
  }

  // ---- Wire up ----
  const MENU_ITEM_SEL = '[data-test-id="rename-button"], [data-test-id="delete-button"]';

  new A.Controller({
    storageKey: 'aa_show_gemini',
    chats,
    syncUi(ctl) { syncHeaderEye(ctl); syncRailEye(ctl); },
    onAdded(node, ctl) {
      const hit = node.matches(MENU_ITEM_SEL) ? node : node.querySelector(MENU_ITEM_SEL);
      const panel = hit?.closest('.conversation-actions-menu');
      if (panel) injectMenuItem(panel, ctl);
    },
  }).start();
})();
