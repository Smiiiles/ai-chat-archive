// AI Chat Archive - deepseek-page.js
// Runs in the page's own JS world (manifest "world": "MAIN") so it can use chat.deepseek.com's
// login. Talks to deepseek.js through window.postMessage (same origin only).
//
// DeepSeek's API has no cookie login: every call needs the login token the site keeps in its own
// localStorage ("userToken"). It is read only when a list or rename request is made, sent only
// to chat.deepseek.com, and never stored or sent anywhere else. Nothing else is read.
(() => {
  'use strict';
  if (window.__aiaDeepseekBridge) return;
  window.__aiaDeepseekBridge = true;

  // Keep the browser's own fetch from before the page loads, so the site's wrappers stay out of it.
  const nativeFetch = window.fetch;

  function token() {
    try { return JSON.parse(localStorage.getItem('userToken') ?? 'null')?.value || null; }
    catch { return null; }
  }

  function apiHeaders(extra = {}) {
    const t = token();
    return t ? { authorization: `Bearer ${t}`, ...extra } : { ...extra };
  }

  const hasAuth = () => !!token();
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // Right after signing in the token may not be stored yet. Wait briefly, once per page load.
  let waitedForAuth = false;
  async function waitForAuth(ms = 4000) {
    if (waitedForAuth) return;
    for (let t = 0; t < ms && !hasAuth(); t += 200) await sleep(200);
    waitedForAuth = true;
  }

  const API_BASE = '/api/v0';
  const listUrl = () => `${API_BASE}/chat_session/fetch_page?lte_cursor.pinned=false`;

  async function apiFetch(path, init = {}) {
    const res = await nativeFetch.call(window, path, { ...init, headers: apiHeaders(init.headers) });
    let body = null;
    try { body = await res.json(); } catch { /* non-JSON */ }
    return { res, body };
  }

  function unwrap(body) {
    // {code, msg, data: {biz_code, biz_msg, biz_data}}
    if (!body || typeof body.code !== 'number') throw new Error('unexpected response shape');
    if (body.code !== 0) throw new Error(`api code ${body.code}: ${body.msg || 'error'}`);
    const d = body.data ?? {};
    if (typeof d.biz_code === 'number' && d.biz_code !== 0) {
      throw new Error(`biz code ${d.biz_code}: ${d.biz_msg || 'error'}`);
    }
    return d.biz_data;
  }

  // --- Chat list, paged ---
  // The dump shows has_more=false and no visible cursor param beyond lte_cursor.pinned. We page
  // on has_more defensively; if a cursor field appears in the response we follow it.
  async function listChats() {
    await waitForAuth();
    const names = {};
    let pageUrl = listUrl();
    for (let page = 0; page < 100 && pageUrl; page++) {
      const { res, body } = await apiFetch(pageUrl);
      if (!res.ok) throw new Error(`list ${res.status}`);
      const data = unwrap(body) ?? {};
      const chats = Array.isArray(data.chat_sessions) ? data.chat_sessions : [];
      let added = 0;
      for (const c of chats) {
        if (c && c.id && !(c.id in names)) { names[c.id] = c.title ?? ''; added++; }
      }
      if (!data.has_more || !added) break;
      const cursor = data.lte_cursor ?? data.cursor ?? data.next_cursor ?? null;
      const pinned = data.pinned ?? false;
      if (cursor) pageUrl = `${API_BASE}/chat_session/fetch_page?lte_cursor=${encodeURIComponent(cursor)}&lte_cursor.pinned=${pinned}`;
      else {
        console.warn('[AI Chat Archive] DeepSeek list has_more=true but no cursor field; stopping paging');
        break;
      }
    }
    return names;
  }

  async function currentTitle(chatId) {
    try {
      const names = await listChats();
      if (chatId in names) return names[chatId];
    } catch { /* unverifiable */ }
    return null;
  }

  // POST /api/v0/chat_session/update_title {chat_session_id, title}
  // DeepSeek's response echoes the title we sent, not what the server stored, so never trust it.
  // Read the title back via the listing; on mismatch, retry up to 3 times total.
  async function renameChat(chatId, title) {
    await waitForAuth();
    let failure = 'rename failed (not signed in?)';
    for (let attempt = 0; attempt < 3; attempt++) {
      const { res, body } = await apiFetch(`${API_BASE}/chat_session/update_title`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_session_id: chatId, title }),
      });
      if (!res.ok) {
        failure = `rename failed (POST ${res.status}) attempt ${attempt + 1}`;
        await sleep(500);
        continue;
      }
      try { unwrap(body); }
      catch (err) {
        failure = `rename rejected: ${err.message} (attempt ${attempt + 1})`;
        await sleep(500);
        continue;
      }
      await sleep(attempt === 0 ? 1000 : 1600);
      const now = await currentTitle(chatId);
      if (now === null) return true; // couldn't verify, accept
      if (now.trim() === title.trim()) return true;
      failure = `server accepted rename but title is still "${now}" (attempt ${attempt + 1})`;
    }
    throw new Error(failure);
  }

  const handlers = {
    LIST: () => listChats(),
    RENAME: m => renameChat(m.chatId, m.title),
  };

  window.addEventListener('message', async e => {
    const m = e.data;
    if (e.source !== window || e.origin !== location.origin || m?.source !== 'AIA_EXT_DS') return;
    const reply = body => window.postMessage(
      { source: 'AIA_PAGE_DS', requestId: m.requestId, ...body }, location.origin);
    try {
      const result = await handlers[m.type]?.(m);
      reply({ ok: true, data: result });
    } catch (err) {
      reply({ ok: false, error: err.message });
    }
  });

})();
