// AI Chat Archive - export-button.js
// Only loaded in the build merged with AI Exporter (aia-sync adds it to that manifest, on every
// site AI Exporter supports). Puts an Export button right before the site's own Share button on
// chat pages; it opens the export popup for the open chat.
(() => {
  'use strict';
  const A = globalThis.AIArchive;
  if (!A?.canExport || window.__aiaExportButton) return;
  window.__aiaExportButton = true;

  const ID = 'aa-export-btn';
  // Sites whose Share button has a stable id; the rest are found by name near the top of the page.
  const SHARE_SEL = [
    '[data-testid="wiggle-controls-actions-share"]', // Claude
    '[data-testid="share-chat-button"]',             // ChatGPT
  ].join(', ');
  const SHARE_NAME = /^share( (chat|conversation|(&|and) export))?$/i;
  const TOP_PX = 160;

  function onScreen(el) {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.top < TOP_PX && r.bottom > 0;
  }

  function findShare() {
    const direct = [...document.querySelectorAll(SHARE_SEL)].find(onScreen);
    if (direct) return direct;
    for (const el of document.querySelectorAll('button, [role="button"], a[aria-label]')) {
      if (el.id === ID || el.closest(`#${ID}`)) continue;
      const name = (el.getAttribute('aria-label') || el.textContent || '').trim();
      if (SHARE_NAME.test(name) && onScreen(el)) return el;
    }
    return null;
  }

  function build(share) {
    const btn = share.cloneNode(true);
    A.scrub(btn, ['id', 'data-testid', 'data-test-id', 'data-action', 'aria-expanded', 'aria-haspopup',
      'aria-controls', 'aria-describedby', 'data-state', 'jslog', 'href', 'data-popup-open']);
    btn.id = ID;
    const label = A.t('export');
    btn.setAttribute('aria-label', label);
    btn.title = label;
    let renamed = false;
    const walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (/share/i.test(n.nodeValue)) { n.nodeValue = label; renamed = true; }
    }
    const shareGlyph = share.querySelector('svg, [data-cds="Icon"], mat-icon, img');
    const glyph = btn.querySelector('svg, [data-cds="Icon"], mat-icon, img');
    const size = `${Math.round(shareGlyph?.getBoundingClientRect().width || 18)}px`;
    if (glyph) glyph.replaceWith(A.icon('download', size));
    else if (!renamed) btn.prepend(A.icon('download', size));
    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopImmediatePropagation();
      A.openExportPopup();
    }, true);
    return btn;
  }

  function sync() {
    const share = findShare();
    let btn = document.getElementById(ID);
    if (!share) { btn?.remove(); return; }
    if (btn && btn.nextElementSibling === share) return;
    btn?.remove();
    btn = build(share);
    share.before(btn);
  }

  let timer = 0;
  new MutationObserver(() => {
    if (timer) return;
    timer = setTimeout(() => { timer = 0; sync(); }, 200);
  }).observe(document.documentElement, { childList: true, subtree: true });
  sync();
})();
