// AI Chat Archive - claude-page.js
// Runs in the page's own JS world (manifest "world": "MAIN") so requests carry
// claude.ai's session. Talks to claude.js through window.postMessage (same origin only).
(() => {
  'use strict';
  if (window.__aiaClaudeBridge) return;
  window.__aiaClaudeBridge = true;

  // Claude's own client sends anthropic-* identification headers with every API call and the
  // API can reject calls without them. Learn their current values from the page's own
  // same-origin requests (only these header names, never cookies or tokens) and reuse them.
  const CAPTURE = /^(anthropic-|x-activity-session-id$)/i;
  const captured = {};
  // Session calls (/v1/code/sessions) are a separate API; keep their headers apart.
  const CAPTURE_V1 = /^(anthropic-|x-(?!api-key$))/i;
  const capturedV1 = {};
  const nativeFetch = window.fetch;
  window.fetch = function (input, init) {
    try {
      const req = input instanceof Request ? input : null;
      const url = new URL(req ? req.url : String(input), location.href);
      if (url.origin === location.origin && url.pathname.startsWith('/api/')) {
        new Headers(init?.headers ?? req?.headers).forEach((v, k) => {
          if (CAPTURE.test(k)) captured[k.toLowerCase()] = v;
        });
      } else if (url.origin === location.origin && url.pathname.startsWith('/v1/')) {
        new Headers(init?.headers ?? req?.headers).forEach((v, k) => {
          if (CAPTURE_V1.test(k)) capturedV1[k.toLowerCase()] = v;
        });
      }
    } catch { /* never let capturing break the page's own request */ }
    return nativeFetch.apply(this, arguments);
  };

  function apiHeaders(extra = {}) {
    const cookie = n => document.cookie.match(new RegExp(`(?:^|;\\s*)${n}=([^;]+)`))?.[1];
    const base = { 'anthropic-client-platform': 'web_claude_ai', 'anthropic-client-version': '1.0.0' };
    const device = cookie('anthropic-device-id');
    if (device) base['anthropic-device-id'] = decodeURIComponent(device);
    // Unverified fallback: Claude's analytics cookie normally mirrors the anonymous-id header.
    const anon = cookie('ajs_anonymous_id');
    if (anon) base['anthropic-anonymous-id'] = decodeURIComponent(anon).replace(/^"|"$/g, '');
    const session = cookie('activitySessionId');
    if (session) base['x-activity-session-id'] = decodeURIComponent(session);
    return { ...base, ...captured, ...extra };
  }

  const PAGE_SIZE = 100;
  let orgIds = null;     // every organization this login can see, chat-capable ones first
  let activeOrg = null;  // the one that last answered a request successfully

  // The lastActiveOrg cookie is not always readable (or present right after signing in),
  // and /api/organizations can list non-chat orgs first, so never trust a single guess.
  let orgKey = null;     // lastActiveOrg cookie the cached org list was built for
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  async function candidateOrgs() {
    // Switched accounts without a page reload: the cached org list belongs to the old login.
    const key = document.cookie.match(/(?:^|;\s*)lastActiveOrg=([^;]+)/)?.[1] ?? '';
    if (orgKey !== null && key !== orgKey) { orgIds = null; activeOrg = null; }
    orgKey = key;
    if (!orgIds) {
      const ids = [];
      const cookie = document.cookie.match(/(?:^|;\s*)lastActiveOrg=([^;]+)/)?.[1];
      if (cookie) ids.push(decodeURIComponent(cookie));
      try {
        const res = await nativeFetch('/api/organizations', { credentials: 'include', headers: apiHeaders() });
        if (!res.ok) throw new Error(`organizations ${res.status}`);
        const data = await res.json();
        const orgs = (Array.isArray(data) ? data : [data]).filter(o => o?.uuid);
        const chatCapable = o => (o.capabilities ?? []).includes('chat');
        orgs.sort((a, b) => chatCapable(b) - chatCapable(a));
        ids.push(...orgs.map(o => o.uuid));
      } catch (err) {
        if (!ids.length) throw err;
      }
      orgIds = [...new Set(ids)];
      if (!orgIds.length) throw new Error('no organization');
    }
    return activeOrg ? [activeOrg, ...orgIds.filter(o => o !== activeOrg)] : orgIds;
  }

  async function listOrg(org) {
    const names = {};
    for (let offset = 0; offset < 10000;) {
      const res = await nativeFetch(
        `/api/organizations/${org}/chat_conversations?limit=${PAGE_SIZE}&offset=${offset}`,
        { credentials: 'include', headers: apiHeaders() }
      );
      if (!res.ok) throw new Error(`list ${res.status}`);
      const data = await res.json();
      const chats = Array.isArray(data) ? data : (data.conversations ?? data.chats ?? []);
      let added = 0;
      for (const c of chats) {
        if (c.uuid && !(c.uuid in names)) { names[c.uuid] = c.name ?? ''; added++; }
      }
      if (!added) break;
      offset += chats.length;
    }
    return names;
  }

  // Returns { chatId: name } for every conversation, from the first org that has any.
  async function listChats() {
    let lastErr = null;
    let empty = null;
    for (const org of await candidateOrgs()) {
      try {
        const names = await listOrg(org);
        if (Object.keys(names).length) { activeOrg = org; return names; }
        empty = names;
      } catch (err) { lastErr = err; }
    }
    if (empty) return empty;
    throw lastErr ?? new Error('no organization');
  }

  // On a fresh login the page may not have sent its own API calls yet, so the captured
  // anthropic-* headers are missing and the server accepts the rename (202) but ignores it.
  // Wait briefly for them, once per page load.
  let waitedForHeaders = false;
  async function waitForHeaders(ms = 3000) {
    if (waitedForHeaders) return;
    const ready = () => captured['anthropic-anonymous-id'] || captured['anthropic-client-sha'] || Object.keys(captured).length >= 4;
    for (let t = 0; t < ms && !ready(); t += 200) await sleep(200);
    waitedForHeaders = true;
  }

  // The server answers a rename with 202 even when it dropped it, so never trust the status:
  // read the name back.
  async function currentName(org, chatId) {
    try {
      const res = await nativeFetch(`/api/organizations/${org}/chat_conversations/${encodeURIComponent(chatId)}`,
        { credentials: 'include', headers: apiHeaders() });
      if (res.ok) {
        const d = await res.json();
        if (typeof d?.name === 'string') return d.name;
      }
    } catch { /* fall through to the listing */ }
    try {
      const names = await listOrg(org);
      if (chatId in names) return names[chatId];
    } catch { /* unverifiable */ }
    return null;
  }

  async function renameChat(chatId, name) {
    await waitForHeaders();
    let failure = 'no organization';
    for (let pass = 0; pass < 2; pass++) {
      let rejectedEverywhere = true;
      for (const org of await candidateOrgs()) {
        const url = `/api/organizations/${org}/chat_conversations/${encodeURIComponent(chatId)}`;
        for (let attempt = 0; attempt < 3; attempt++) {
          const method = attempt === 1 ? 'PATCH' : 'PUT';
          const res = await nativeFetch(url, {
            method,
            credentials: 'include',
            headers: apiHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ name }),
          });
          if (!res.ok) {
            const detail = (await res.text().catch(() => '')).slice(0, 200);
            failure = `rename failed (${method} ${res.status}) org ${org.slice(0, 8)}: ${detail}`;
            if (res.status === 404 || res.status === 403) break; // wrong org, try the next one
            rejectedEverywhere = false;
            await sleep(500);
            continue;
          }
          rejectedEverywhere = false;
          await sleep(attempt === 0 ? 1200 : 2000);
          const now = await currentName(org, chatId);
          if (now === null || now.trim() === name.trim()) { activeOrg = org; return res.status; }
          failure = `server accepted rename (${method} ${res.status}) but name is still "${now}"; ` +
            `headers seen: ${Object.keys(captured).join(',') || 'none captured'}`;
        }
      }
      // Every org said 403/404: the cached org list is probably from another account.
      if (!rejectedEverywhere) break;
      orgIds = null; activeOrg = null;
    }
    throw new Error(failure);
  }

  // Scheduled tasks are sessions: Claude's own Rename sends PUT /v1/code/sessions/{id} {title},
  // then tells the running session through its event stream. Do the same.
  async function renameSession(id, title) {
    await waitForHeaders();
    const url = `/v1/code/sessions/${encodeURIComponent(id)}`;
    const headers = () => ({ ...apiHeaders(), ...capturedV1, 'Content-Type': 'application/json' });
    const res = await nativeFetch(url, {
      method: 'PUT', credentials: 'include', headers: headers(), body: JSON.stringify({ title }),
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 200);
      throw new Error(`session rename failed (PUT ${res.status}): ${detail}; ` +
        `v1 headers seen: ${Object.keys(capturedV1).join(',') || 'none captured'}`);
    }
    nativeFetch(`${url}/events`, {
      method: 'POST', credentials: 'include', headers: headers(),
      body: JSON.stringify({ events: [{
        payload: {
          type: 'control_request',
          request_id: `rename-session-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          request: { subtype: 'rename_session', title },
        },
        uuid: crypto.randomUUID(),
      }] }),
    }).catch(() => {});
    await sleep(1200);
    try {
      const check = await nativeFetch(url, { credentials: 'include', headers: headers() });
      const d = check.ok ? await check.json() : null;
      const now = d?.title ?? d?.session?.title;
      if (typeof now === 'string' && now.trim() !== title.trim()) {
        throw new Error(`server accepted session rename (PUT ${res.status}) but title is still "${now}"`);
      }
    } catch (err) {
      if (err.message.startsWith('server accepted')) throw err;
    }
    return res.status;
  }

  const handlers = {
    LIST: () => listChats(),
    RENAME: m => (m.session ? renameSession(m.chatId, m.name) : renameChat(m.chatId, m.name)),
  };

  window.addEventListener('message', async e => {
    const m = e.data;
    if (e.source !== window || e.origin !== location.origin || m?.source !== 'AIA_EXT') return;
    const reply = body => window.postMessage(
      { source: 'AIA_PAGE', requestId: m.requestId, ...body }, location.origin);
    try {
      reply({ ok: true, data: await handlers[m.type]?.(m) });
    } catch (err) {
      reply({ ok: false, error: err.message });
    }
  });
})();
