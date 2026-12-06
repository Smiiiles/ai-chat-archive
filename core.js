// AI Chat Archive - core.js
// Shared logic for the site adapters (claude.js, gemini.js).
// A chat is "archived" when its title ends with " ^archived". The title lives on the
// site's own servers, so archive state follows the account across devices.
(() => {
  'use strict';
  if (globalThis.AIArchive) return;

  const SUFFIX = '^archived';
  const SUFFIX_RE = /\s*\^archived\s*$/i;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ACTION_TTL_MS = 15000;
  const ext = globalThis.browser ?? globalThis.chrome;

  const isArchivedTitle = t => SUFFIX_RE.test(t ?? '');
  const cleanTitle = t => (t ?? '').replace(SUFFIX_RE, '');
  const withSuffix = t => `${cleanTitle(t).trimEnd()} ${SUFFIX}`;


  // ---- Labels in the UI language (page <html lang> first, then browser languages) ----
  const KEYS = ['archive', 'unarchive', 'showArchived', 'hideArchived', 'export'];
  const STRINGS = {
    en: ['Archive', 'Unarchive', 'Show archived chats', 'Hide archived chats', 'Export'],
    sv: ['Arkivera', 'Avarkivera', 'Visa arkiverade chattar', 'Dölj arkiverade chattar', 'Exportera'],
    da: ['Arkivér', 'Fjern fra arkiv', 'Vis arkiverede chats', 'Skjul arkiverede chats', 'Eksportér'],
    no: ['Arkiver', 'Fjern fra arkiv', 'Vis arkiverte chatter', 'Skjul arkiverte chatter', 'Eksporter'],
    fi: ['Arkistoi', 'Poista arkistosta', 'Näytä arkistoidut keskustelut', 'Piilota arkistoidut keskustelut', 'Vie'],
    de: ['Archivieren', 'Aus Archiv entfernen', 'Archivierte Chats anzeigen', 'Archivierte Chats ausblenden', 'Exportieren'],
    fr: ['Archiver', 'Désarchiver', 'Afficher les discussions archivées', 'Masquer les discussions archivées', 'Exporter'],
    es: ['Archivar', 'Desarchivar', 'Mostrar chats archivados', 'Ocultar chats archivados', 'Exportar'],
    it: ['Archivia', "Rimuovi dall'archivio", 'Mostra chat archiviate', 'Nascondi chat archiviate', 'Esporta'],
    pt: ['Arquivar', 'Desarquivar', 'Mostrar conversas arquivadas', 'Ocultar conversas arquivadas', 'Exportar'],
    nl: ['Archiveren', 'Uit archief halen', 'Gearchiveerde chats tonen', 'Gearchiveerde chats verbergen', 'Exporteren'],
    pl: ['Archiwizuj', 'Przywróć z archiwum', 'Pokaż zarchiwizowane czaty', 'Ukryj zarchiwizowane czaty', 'Eksportuj'],
    cs: ['Archivovat', 'Obnovit z archivu', 'Zobrazit archivované chaty', 'Skrýt archivované chaty', 'Exportovat'],
    ru: ['Архивировать', 'Разархивировать', 'Показать архивные чаты', 'Скрыть архивные чаты', 'Экспорт'],
    uk: ['Архівувати', 'Розархівувати', 'Показати архівні чати', 'Сховати архівні чати', 'Експорт'],
    tr: ['Arşivle', 'Arşivden çıkar', 'Arşivlenmiş sohbetleri göster', 'Arşivlenmiş sohbetleri gizle', 'Dışa aktar'],
    ja: ['アーカイブ', 'アーカイブ解除', 'アーカイブしたチャットを表示', 'アーカイブしたチャットを非表示', 'エクスポート'],
    ko: ['보관', '보관 해제', '보관된 채팅 표시', '보관된 채팅 숨기기', '내보내기'],
    zh: ['归档', '取消归档', '显示已归档的聊天', '隐藏已归档的聊天', '导出'],
    'zh-hant': ['封存', '取消封存', '顯示已封存的對話', '隱藏已封存的對話', '匯出'],
    ar: ['أرشفة', 'إلغاء الأرشفة', 'إظهار المحادثات المؤرشفة', 'إخفاء المحادثات المؤرشفة', 'تصدير'],
    hi: ['संग्रहित करें', 'संग्रह से हटाएँ', 'संग्रहीत चैट दिखाएँ', 'संग्रहीत चैट छिपाएँ', 'निर्यात करें'],
    id: ['Arsipkan', 'Batalkan pengarsipan', 'Tampilkan chat yang diarsipkan', 'Sembunyikan chat yang diarsipkan', 'Ekspor'],
  };
  const LANG_ALIAS = { nb: 'no', nn: 'no' };

  function t(key) {
    const tags = [document.documentElement.lang, ...(navigator.languages ?? [navigator.language])];
    for (const tag of tags.filter(Boolean)) {
      const lower = tag.toLowerCase().replace('_', '-');
      const primary = lower.split('-')[0];
      const table = /^zh-(tw|hk|mo|hant)/.test(lower)
        ? STRINGS['zh-hant']
        : STRINGS[LANG_ALIAS[primary] ?? primary];
      if (table) return table[KEYS.indexOf(key)];
    }
    return STRINGS.en[KEYS.indexOf(key)];
  }

  // ---- Icons (built with DOM APIs, no innerHTML) ----
  const SHAPES = {
    eyeOpen: [
      ['path', { d: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z' }],
      ['circle', { cx: 12, cy: 12, r: 3 }],
    ],
    eyeOff: [
      ['path', { d: 'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24' }],
      ['line', { x1: 3, y1: 3, x2: 21, y2: 21 }],
    ],
    download: [
      ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }],
      ['polyline', { points: '7 10 12 15 17 10' }],
      ['line', { x1: 12, y1: 15, x2: 12, y2: 3 }],
    ],
    archive: [
      ['polyline', { points: '21 8 21 21 3 21 3 8' }],
      ['rect', { x: 1, y: 3, width: 22, height: 5 }],
      ['line', { x1: 10, y1: 12, x2: 14, y2: 12 }],
    ],
  };

  function icon(name, size) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    const attrs = {
      viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
      'stroke-width': '1.75', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      'aria-hidden': 'true',
    };
    for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
    svg.style.cssText = `width:${size};height:${size};display:block;flex-shrink:0;pointer-events:none`;
    for (const [tag, a] of SHAPES[name]) {
      const el = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(a)) el.setAttribute(k, String(v));
      svg.append(el);
    }
    return svg;
  }

  // ---- Eye toggle helpers (shared by every eye button an adapter creates) ----
  function eyeSvg(show, size) {
    const svg = icon(show ? 'eyeOpen' : 'eyeOff', size);
    svg.classList.add('aa-eye-svg');
    return svg;
  }

  function bindEye(eye, ctl) {
    eye.classList.add('aa-eye');
    eye.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); ctl.toggleShow(); });
    eye.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault(); e.stopPropagation(); ctl.toggleShow();
    });
  }

  function refreshEyes(ctl) {
    for (const eye of document.querySelectorAll('.aa-eye')) {
      if (eye.dataset.aaShow === String(ctl.show)) continue;
      eye.dataset.aaShow = String(ctl.show);
      const label = t(ctl.show ? 'hideArchived' : 'showArchived');
      eye.title = label;
      (eye.matches('[aria-label]') ? eye : eye.querySelector('[aria-label]'))?.setAttribute('aria-label', label);
      eye.querySelector('.aa-eye-svg')?.replaceWith(eyeSvg(ctl.show, eye.dataset.aaSize));
    }
  }

  const UNARCHIVE_WORDS = Object.values(STRINGS).map(s => s[1].toLowerCase());
  const isUnarchiveLabel = text => {
    const lower = (text ?? '').trim().toLowerCase();
    return /unarchive/.test(lower) || UNARCHIVE_WORDS.includes(lower);
  };

  // "A" while a chat menu with our item is open runs our Archive/Unarchive item instead of
  // whatever the site binds there. Capture on window, so it runs before the site's own handlers.
  function bindMenuShortcut(key = 'a') {
    window.addEventListener('keydown', e => {
      if ((e.key ?? '').toLowerCase() !== key || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (e.isComposing || e.repeat) return;
      if (e.target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
      const item = document.getElementById('aa-menu-item');
      if (!item?.isConnected || !item.getClientRects().length) return;
      for (let n = item; n && n !== document.body; n = n.parentElement) {
        if (getComputedStyle(n).visibility === 'hidden') return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      item.click();
    }, true);
  }

  // Remove attributes that would make a cloned node impersonate the original.
  function scrub(root, attrs) {
    for (const el of [root, ...root.querySelectorAll('*')]) {
      for (const a of attrs) el.removeAttribute(a);
    }
  }

  function waitFor(fn, timeout = 3000, step = 40) {
    return new Promise((resolve, reject) => {
      const t0 = Date.now();
      (function poll() {
        const v = fn();
        if (v) return resolve(v);
        if (Date.now() - t0 > timeout) return reject(new Error('timeout'));
        setTimeout(poll, step);
      })();
    });
  }

  // ---- The site's own Rename field ----
  // After our own rename the site still has the old title cached: its Rename field opens with
  // that stale title, and the site may skip saving a title it thinks is unchanged. So when the
  // field opens, show the real title, and when the user saves it (Enter, or leaving the field),
  // save it ourselves too. Escape cancels, like on the site.
  function setNativeValue(input, value) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // opts: { inputSel, chatIdFor(input) -> id, realTitle(id) -> string|null, save(id, title) }
  function watchNativeRename({ inputSel, chatIdFor, realTitle, save }) {
    let editing = null;
    const commit = () => {
      const ed = editing;
      editing = null;
      if (!ed || ed.cancelled) return;
      const title = ed.input.value.trim();
      if (title && title !== (realTitle(ed.id) ?? ed.start).trim()) save(ed.id, title);
    };
    new MutationObserver(() => {
      const input = document.querySelector(inputSel);
      if (!input || editing?.input === input) return;
      const id = chatIdFor(input);
      if (!id) return;
      const real = realTitle(id);
      if (real && input.value.trim() !== real.trim()) setNativeValue(input, real);
      editing = { id, input, start: input.value, cancelled: false };
    }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('keydown', e => {
      if (!editing || e.target !== editing.input || e.isComposing) return;
      if (e.key === 'Escape') editing.cancelled = true;
      else if (e.key === 'Enter') commit();
    }, true);
    document.addEventListener('focusout', e => {
      if (editing && e.target === editing.input) commit();
    }, true);
  }

  // ---- Export (only in the build merged with AI Exporter, which brings the popup) ----
  // Exporting opens that popup; it exports the chat open in the tab. A chat that isn't open is
  // opened first.
  const canExport = (() => {
    try { return !!ext.runtime.getManifest().action?.default_popup; } catch { return false; }
  })();

  function openExportPopup() {
    return Promise.resolve(ext.runtime.sendMessage({ type: 'AIA_OPEN_POPUP' }))
      .then(r => { if (r && !r.ok) throw new Error(r.error || 'could not open the popup'); })
      .catch(e => console.warn('[AI Chat Archive] export popup:', e.message));
  }

  // opts: { isOpen() -> bool, open() }
  function exportChat({ isOpen, open }) {
    if (isOpen()) return openExportPopup();
    open();
    return waitFor(isOpen, 8000, 100)
      .then(() => new Promise(r => setTimeout(r, 700)))
      .then(openExportPopup)
      .catch(() => console.warn('[AI Chat Archive] export: the chat did not open'));
  }

  // A copy of our Archive menu item that says Export, placed right under it.
  // opts: { onPick(), iconSize? }
  function addExportItem(archiveItem, { onPick, iconSize } = {}) {
    archiveItem.parentElement?.querySelector('#aa-export-item')?.remove();
    if (!canExport) return null;
    const item = archiveItem.cloneNode(true);
    scrub(item, ['id', 'aria-keyshortcuts', 'aria-haspopup', 'aria-expanded', 'data-highlighted',
      'data-test-id', 'data-testid', 'data-popup-open', 'data-aa-hooked']);
    item.id = 'aa-export-item';
    item.style.removeProperty('display');
    item.querySelectorAll('kbd').forEach(k => (k.closest('[data-cds="Shortcut"]') ?? k).remove());
    // The site's own item (Claude) carries its icon in a [data-cds="Icon"] span; ours is an <svg>.
    const glyph = item.querySelector('[data-cds="Icon"], svg');
    if (glyph?.matches('svg')) glyph.replaceWith(icon('download', iconSize ?? (glyph.style.width || '1em')));
    else if (glyph) glyph.replaceChildren(icon('download', iconSize ?? '0.9em'));
    const words = new Set([t('archive'), t('unarchive')]);
    const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
    let renamed = false;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (words.has(n.nodeValue.trim())) { n.nodeValue = t('export'); renamed = true; break; }
    }
    // The site's own Archive item in another language: its label element.
    const label = !renamed && (item.querySelector('.truncate') ?? item.querySelector('span:not([data-cds])'));
    if (label) label.textContent = t('export');
    item.addEventListener('mouseenter', () => {
      item.parentElement?.querySelectorAll('[data-highlighted]').forEach(el => el.removeAttribute('data-highlighted'));
      item.setAttribute('data-highlighted', '');
    });
    item.addEventListener('mouseleave', () => item.removeAttribute('data-highlighted'));
    item.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      item.dispatchEvent(new KeyboardEvent('keydown',
        { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
      onPick?.();
    });
    archiveItem.after(item);
    return item;
  }

  // ---- Controller ----
  // adapter: {
  //   storageKey, legacyKey?,
  //   chats()        -> [{ id, title, row }]   rows currently in the sidebar
  //   onAdded?(node, ctl)                      sync hook for newly added DOM nodes
  //   syncUi?(ctl)                             (re)inject buttons, called on DOM changes
  //   start?(ctl)                              one-time async setup
  // }
  class Controller {
    constructor(adapter) {
      this.adapter = adapter;
      this.show = false;
      this.names = new Map(); // chat id -> { name, until }
      this.timer = 0;
    }

    async start() {
      const keys = [this.adapter.storageKey, this.adapter.legacyKey].filter(Boolean);
      try {
        const stored = await ext.storage.sync.get(keys);
        this.show = keys.some(k => !!stored[k]);
      } catch (e) {
        console.warn('[AI Chat Archive] could not read settings:', e.message);
      }

      ext.storage.onChanged.addListener((changes, area) => {
        const change = changes[this.adapter.storageKey];
        if (area !== 'sync' || !change) return;
        this.show = !!change.newValue;
        this.render();
      });

      new MutationObserver(muts => {
        // Only nodes that bring chat rows need the immediate pass (adapter.itemSel, when given);
        // everything else waits for the debounced render. Page loads add thousands of nodes.
        const sel = this.adapter.itemSel;
        let added = false;
        for (const m of muts) {
          for (const n of m.addedNodes) {
            if (n.nodeType !== 1) continue;
            this.adapter.onAdded?.(n, this);
            if (!added && (!sel || n.matches(sel) || n.querySelector(sel))) added = true;
          }
        }
        // Rows the site re-creates come back visible. Re-hide them right here, before the next
        // paint, instead of waiting for the debounced render (that gap is a visible flash).
        if (added) { try { this.applyVisibility(); } catch { /* the debounced render reports it */ } }
        this.schedule();
      }).observe(document.body, { childList: true, subtree: true });

      bindMenuShortcut();
      await this.adapter.start?.(this);
      this.render();
    }

    schedule() {
      if (this.timer) return;
      this.timer = setTimeout(() => { this.timer = 0; this.render(); }, 150);
    }

    render() {
      try {
        this.applyVisibility();
        this.adapter.syncUi?.(this);
        refreshEyes(this);
      } catch (e) {
        console.error('[AI Chat Archive] render failed:', e);
      }
    }

    // adapter.setShow(show), when there is one, also switches the site's own "show archived"
    // setting (Claude's sidebar filter), so the site and the eye agree.
    toggleShow() {
      this.show = !this.show;
      Promise.resolve(ext.storage.sync.set({ [this.adapter.storageKey]: this.show }))
        .catch(e => console.warn('[AI Chat Archive] could not save settings:', e.message));
      this.adapter.setShow?.(this.show);
      this.render();
    }

    // Latest known title: our own recent action, else what the site's row shows, else the
    // server listing. The row text is where a rename made with the site's own UI shows up, so
    // the listing (fetched once per load) must not override it.
    entry(id) {
      const e = this.names.get(id);
      return e && e.until > Date.now() ? e : null;
    }
    nameOf(chat) {
      const e = this.entry(chat.id);
      if (e && e.until !== Infinity) return e.name;
      return chat.title || e?.name || '';
    }
    isArchived(chat) { return isArchivedTitle(this.nameOf(chat)); }
    remember(id, name, ttl = ACTION_TTL_MS) { this.names.set(id, { name, until: Date.now() + ttl }); }
    restore(id, previous) { previous ? this.names.set(id, previous) : this.names.delete(id); }
    replaceNames(pairs) {
      const now = Date.now();
      const next = new Map(pairs.map(([id, name]) => [id, { name, until: Infinity }]));
      // Renames are applied asynchronously server-side, so a listing fetched right after one
      // can be stale. Keep our own recent change until the server agrees or the entry expires.
      for (const [id, e] of this.names) {
        if (e.until !== Infinity && e.until > now && next.has(id) && next.get(id).name !== e.name) next.set(id, e);
      }
      this.names = next;
    }

    applyVisibility() {
      for (const chat of this.adapter.chats()) {
        if (!chat.row) continue;
        const archived = this.isArchived(chat);
        // adapter.siteFilters(chat): 'list' where the site already shows or hides archived rows
        // itself (Claude's sidebar), 'page' where it does and greying is pointless too (Claude's
        // Recents page and its Archived tab). There we never hide.
        const site = this.adapter.siteFilters?.(chat);
        const dim = archived && this.show && site !== 'page';
        if (archived && !this.show && !site) chat.row.style.setProperty('display', 'none', 'important');
        else chat.row.style.removeProperty('display');
        chat.row.classList.toggle('aa-row-archived', dim);
        // Sites may rewrite className on re-render; an attribute they never set survives that.
        chat.row.toggleAttribute('data-aa-archived', dim);
      }
    }
  }

  globalThis.AIArchive = {
    SUFFIX, ACTION_TTL_MS, isArchivedTitle, cleanTitle, withSuffix,
    t, icon, eyeSvg, bindEye, scrub, waitFor, Controller, isUnarchiveLabel,
    setNativeValue, watchNativeRename, canExport, openExportPopup, exportChat, addExportItem,
  };
})();
