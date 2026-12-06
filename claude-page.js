// AI Chat Archive - claude-page.js
// Runs in the page's own JS world (manifest "world": "MAIN") so requests carry
// claude.ai's session. Talks to claude.js through window.postMessage (same origin only).
(() => {
  'use strict';
  if (window.__aiaClaudeBridge) return;
  window.__aiaClaudeBridge = true;

  // Plain same-origin requests: the browser attaches the user's own session cookies.
  // Nothing is read from cookies, storage or the page's other requests.
  // /v1/ (sessions) only needs the public API version header.
  const V1_HEADERS = { 'anthropic-version': '2023-06-01' };
  const JSON_HEADERS = { 'Content-Type': 'application/json' };
  // Keep the browser's own fetch from before the page loads, so the site's wrappers (and ours
  // below) stay out of the extension's own requests.
  const nativeFetch = window.fetch;
  const api = (url, init) => nativeFetch.call(window, url, init);

  const PAGE_SIZE = 100;
  let orgIds = null;     // every organization this login can see, chat-capable ones first
  let activeOrg = null;  // the one that last answered a request successfully

  // /api/organizations can list non-chat orgs first, so never trust a single guess.
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  async function candidateOrgs() {
    if (!orgIds) {
      const res = await api('/api/organizations');
      if (!res.ok) throw new Error(`organizations ${res.status}`);
      const data = await res.json();
      const orgs = (Array.isArray(data) ? data : [data]).filter(o => o?.uuid);
      const chatCapable = o => (o.capabilities ?? []).includes('chat');
      orgs.sort((a, b) => chatCapable(b) - chatCapable(a));
      orgIds = [...new Set(orgs.map(o => o.uuid))];
      if (!orgIds.length) throw new Error('no organization');
    }
    return activeOrg ? [activeOrg, ...orgIds.filter(o => o !== activeOrg)] : orgIds;
  }

  async function listOrg(org) {
    const names = {};
    for (let offset = 0; offset < 10000;) {
      const res = await api(`/api/organizations/${org}/chat_conversations?limit=${PAGE_SIZE}&offset=${offset}`);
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
    // Every org failed: the cached list may be from another login (account switch without reload).
    orgIds = null; activeOrg = null;
    throw lastErr ?? new Error('no organization');
  }

  // The server answers a rename with 202 even when it dropped it, so never trust the status:
  // read the name back.
  async function currentName(org, chatId) {
    try {
      const res = await api(`/api/organizations/${org}/chat_conversations/${encodeURIComponent(chatId)}`);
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
    let failure = 'no organization';
    for (let pass = 0; pass < 2; pass++) {
      let rejectedEverywhere = true;
      for (const org of await candidateOrgs()) {
        const url = `/api/organizations/${org}/chat_conversations/${encodeURIComponent(chatId)}`;
        for (let attempt = 0; attempt < 3; attempt++) {
          const method = attempt === 1 ? 'PATCH' : 'PUT';
          const res = await api(url, { method, headers: JSON_HEADERS, body: JSON.stringify({ name }) });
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
          failure = `server accepted rename (${method} ${res.status}) but name is still "${now}"`;
        }
      }
      // Every org said 403/404: the cached org list is probably from another account.
      if (!rejectedEverywhere) break;
      orgIds = null; activeOrg = null;
    }
    throw new Error(failure);
  }

  // Sessions (Claude Code and Cowork tasks): Claude's own Rename sends PUT /v1/code/sessions/{id}
  // {title}, then a rename_session control event so the running session knows. Do the same.
  const sessionTitle = d => d?.response_shape?.title ?? d?.title ?? d?.session?.title;

  async function renameSession(id, title) {
    const url = `/v1/code/sessions/${encodeURIComponent(id)}`;
    const headers = { ...V1_HEADERS, ...JSON_HEADERS };
    const res = await api(url, { method: 'PUT', headers, body: JSON.stringify({ title }) });
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 200);
      throw new Error(`session rename failed (PUT ${res.status}): ${detail}`);
    }
    api(`${url}/events`, {
      method: 'POST', headers,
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
    let now;
    try {
      const check = await api(url, { headers: V1_HEADERS });
      now = sessionTitle(check.ok ? await check.json() : null);
    } catch { /* unverifiable */ }
    if (typeof now === 'string' && now.trim() !== title.trim()) {
      throw new Error(`server accepted session rename (PUT ${res.status}) but title is still "${now}"`);
    }
    return res.status;
  }

  // Scheduled-task runs: { titles: { sessionId: title }, triggers: { trig_...: [sessionId] } }.
  async function listTaskSessions() {
    const titles = {};
    const triggers = {};
    const archived = [];
    let token = '';
    for (let page = 0; page < 5; page++) {
      const query = `only_trigger_sessions=true&limit=200&exclude_tags=-${token ? `&resume_token=${encodeURIComponent(token)}` : ''}`;
      const res = await api(`/v1/code/sessions?${query}`, { headers: V1_HEADERS });
      if (!res.ok) {
        if (page) break;
        throw new Error(`sessions ${res.status}`);
      }
      const data = await res.json();
      const list = Array.isArray(data?.data) ? data.data : [];
      for (const s of list) {
        if (typeof s?.id !== 'string') continue;
        titles[s.id] = s.title ?? '';
        if (s.status === 'archived') archived.push(s.id);
        if (typeof s.trigger_id === 'string') (triggers[s.trigger_id] ??= []).push(s.id);
      }
      token = data?.resume_token ?? '';
      if (!token || list.length < 200) break;
    }
    // Other archived sessions (Code and Cowork), for greying them out in the sidebar.
    try {
      const res = await api('/v1/code/sessions?statuses=archived&limit=200', { headers: V1_HEADERS });
      if (res.ok) {
        for (const s of (await res.json())?.data ?? []) if (typeof s?.id === 'string') archived.push(s.id);
      }
    } catch { /* trigger runs are enough */ }
    return { titles, triggers, archived };
  }

  // Chats Claude has archived: { chats: [uuid] }.
  async function listArchived() {
    let lastErr = null;
    for (const org of await candidateOrgs()) {
      try {
        const chats = [];
        for (let offset = 0; offset < 10000;) {
          const res = await api(`/api/organizations/${org}/chat_conversations_v2?limit=${PAGE_SIZE}&offset=${offset}&archived=true&light_settings=true`);
          if (!res.ok) throw new Error(`archived list ${res.status}`);
          const data = await res.json();
          const list = Array.isArray(data) ? data : (data?.data ?? []);
          for (const c of list) if (c?.uuid && c.is_archived !== false) chats.push(c.uuid);
          if (list.length < PAGE_SIZE) break;
          offset += list.length;
        }
        activeOrg = org;
        return { chats };
      } catch (err) { lastErr = err; }
    }
    throw lastErr ?? new Error('no organization');
  }

  // Claude's own archive, the same requests its Archive/Unarchive items send, read back after.
  async function archiveChat(chatId, archived) {
    let failure = 'no organization';
    for (const org of await candidateOrgs()) {
      const url = `/api/organizations/${org}/chat_conversations/${encodeURIComponent(chatId)}`;
      const res = await api(url, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ is_archived: !!archived }) });
      if (!res.ok) {
        failure = `archive failed (PUT ${res.status}) org ${org.slice(0, 8)}`;
        if (res.status === 404 || res.status === 403) continue;
        throw new Error(failure);
      }
      activeOrg = org;
      await sleep(800);
      try {
        const check = await api(url);
        const now = check.ok ? (await check.json())?.is_archived : undefined;
        if (typeof now === 'boolean' && now !== !!archived) throw new Error(`server accepted archive but is_archived is still ${now}`);
      } catch (err) { if (/still/.test(err.message)) throw err; }
      return res.status;
    }
    throw new Error(failure);
  }

  async function archiveSession(id, archived) {
    const url = `/v1/code/sessions/${encodeURIComponent(id)}/${archived ? 'archive' : 'unarchive'}`;
    const res = await api(url, { method: 'POST', headers: { ...V1_HEADERS, ...JSON_HEADERS }, body: '{}' });
    if (!res.ok) throw new Error(`session ${archived ? 'archive' : 'unarchive'} failed (${res.status})`);
    return res.status;
  }

  // Projects: PUT takes only the fields it is given (Claude's own Archive sends just is_archived
  // and is_starred). Archiving also unpins. Read the name back, as with chats.
  async function renameProject(id, name, unpin) {
    let failure = 'no organization';
    for (const org of await candidateOrgs()) {
      const url = `/api/organizations/${org}/projects/${encodeURIComponent(id)}`;
      const body = unpin ? { name, is_starred: false } : { name };
      const res = await api(url, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify(body) });
      if (!res.ok) {
        const detail = (await res.text().catch(() => '')).slice(0, 200);
        failure = `project rename failed (PUT ${res.status}) org ${org.slice(0, 8)}: ${detail}`;
        if (res.status === 404 || res.status === 403) continue;
        throw new Error(failure);
      }
      activeOrg = org;
      let now = null;
      for (const wait of [800, 1500, 2500]) {
        await sleep(wait);
        try {
          const check = await api(url);
          if (check.ok) now = (await check.json())?.name ?? null;
        } catch { /* unverifiable */ }
        if (now === null || now.trim() === name.trim()) return res.status;
      }
      throw new Error(`server accepted project rename (PUT ${res.status}) but name is still "${now}"`);
    }
    throw new Error(failure);
  }

  // Claude's sidebar filter (Status: Active / Archived / All). Its menu only reacts to events
  // sent from the page's own world, so the eye's switch runs here.
  const statusNow = () => {
    try { return localStorage.getItem('dframe-store')?.match(/"recentsStatusFilter":"(\w+)"/)?.[1] ?? null; } catch { return null; }
  };
  const waitFor = (fn, ms) => new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      const v = fn();
      if (v) return resolve(v);
      if (Date.now() - t0 > ms) return reject(new Error('timeout'));
      setTimeout(tick, 40);
    };
    tick();
  });
  const closeMenus = () => document.querySelectorAll('[role="menu"]').forEach(m =>
    m.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true })));

  async function setStatus(show) {
    const want = show ? 'all' : 'active';
    if (statusNow() === want) { await refreshRecents(); return { ok: true, status: want }; }
    // data-list-filter isn't on every page (/new has none); the English label is the fallback.
    const button = document.querySelector('nav button[data-list-filter], aside button[data-list-filter]')
      ?? [...document.querySelectorAll('nav button[aria-haspopup="menu"], aside button[aria-haspopup="menu"]')]
        .find(b => /^filter/i.test(b.getAttribute('aria-label') ?? ''));
    if (!button) return { ok: false, step: 'no filter button', status: statusNow() };
    let step = 'open filter menu';
    document.body.classList.add('aa-busy-menu');
    try {
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      button.click();
      const sub = await waitFor(() => document.querySelector('[role="menu"] [role="menuitem"][aria-haspopup="menu"]'), 2000);
      step = 'open Status';
      sub.click();
      const radios = await waitFor(() => {
        const r = [...document.querySelectorAll('[role="menu"]')].at(-1)?.querySelectorAll('[role="menuitemradio"]');
        return r?.length === 3 ? r : null;
      }, 2000);
      step = 'pick ' + want;
      radios[show ? 2 : 0].click();
      await waitFor(() => statusNow() === want, 1000);
      await refreshRecents();
      return { ok: true, status: want };
    } catch {
      return { ok: false, step, status: statusNow() };
    } finally {
      await sleep(150);
      closeMenus();
      // Keep the menus out of sight until their closing animation is over.
      await waitFor(() => !document.querySelector('[role="menu"]'), 1500).catch(() => {});
      document.body.classList.remove('aa-busy-menu');
    }
  }

  // While the filter is on All (the eye on), Claude's list of recent chats (shared by the
  // sidebar and the Recents page) is asked for without archived=false, and the archived chats
  // in the answer are passed on as active: Claude's Active tab drops archived chats on its own
  // side. claude.js greys them. Only that one request is changed (Claude's own Archive requests
  // are only noticed, to load the list again); nothing is kept or sent anywhere, apart from which
  // chats came back archived, which goes to claude.js for greying.
  const seenArchived = new Set();

  function recentsListUrl(url) {
    if (!url?.includes('/chat_conversations_v2?') || statusNow() === 'active') return null;
    const u = new URL(url, location.origin);
    if (u.searchParams.get('archived') !== 'false' || u.searchParams.has('starred')) return null;
    u.searchParams.delete('archived');
    return u.toString();
  }

  // Claude's own Archive: PUT .../chat_conversations/{id} with is_archived true. Claude drops the
  // chat from its cached list at once; with the eye on it belongs there, greyed, so load the list
  // again right away and once more when the server has answered.
  function isArchiveRequest(url, input, init) {
    const method = (init?.method ?? (typeof input === 'object' ? input?.method : null) ?? 'GET').toUpperCase();
    return method === 'PUT' && /\/chat_conversations\/[0-9a-f-]{36}(?:\?|$)/.test(url ?? '')
      && typeof init?.body === 'string' && /"is_archived"\s*:\s*true/.test(init.body);
  }

  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url;
    if (statusNow() !== 'active' && isArchiveRequest(url, input, init)) {
      const sent = nativeFetch.apply(this, arguments);
      setTimeout(refreshRecents, 0);
      sent.then(() => refreshRecents(), () => {});
      return sent;
    }
    const swapped = recentsListUrl(url);
    if (!swapped) return nativeFetch.apply(this, arguments);
    const req = typeof input === 'object' && !(input instanceof URL) ? new Request(swapped, input) : swapped;
    return nativeFetch.call(window, req, init).then(async res => {
      if (!res.ok) return res;
      try {
        const data = await res.clone().json();
        const list = Array.isArray(data) ? data : data?.data;
        if (!Array.isArray(list)) return res;
        const ids = [];
        for (const c of list) {
          if (!c?.is_archived) continue;
          c.is_archived = false;
          if (typeof c.uuid === 'string') { ids.push(c.uuid); seenArchived.add(c.uuid); }
        }
        if (ids.length) window.postMessage({ source: 'AIA_PAGE', type: 'ARCHIVED_SEEN', ids }, location.origin);
        return new Response(JSON.stringify(data), {
          status: res.status, statusText: res.statusText,
          headers: { 'content-type': res.headers.get('content-type') ?? 'application/json' },
        });
      } catch { return res; }
    });
  };

  // Claude's own data cache (React Query), found through React's fiber tree: refetching the
  // recent-chats list takes the archived chats in or out without reloading the page.
  let queryClient = null;
  function findQueryClient() {
    if (queryClient) return queryClient;
    const el = document.getElementById('root') ?? document.body;
    const key = Object.keys(el).find(k => k.startsWith('__reactContainer$'));
    let fiber = key && el[key];
    if (fiber?.stateNode?.current) fiber = fiber.stateNode.current;
    const stack = [fiber];
    for (let n = 0; stack.length && n < 20000; n++) {
      const f = stack.pop();
      if (!f) continue;
      const c = f.memoizedProps?.client;
      if (typeof c?.refetchQueries === 'function' && typeof c?.getQueryCache === 'function') return (queryClient = c);
      if (f.sibling) stack.push(f.sibling);
      if (f.child) stack.push(f.child);
    }
    return null;
  }
  const isRecentList = q => q.queryKey?.[0] === 'chat_conversation_list' && q.queryKey?.[2] === 'infinite'
    && q.queryKey?.[3]?.archived === false && !q.queryKey?.[3]?.starred;

  async function refreshRecents() {
    try { await findQueryClient()?.refetchQueries({ predicate: isRecentList }); } catch { /* next load has it */ }
  }

  const handlers = {
    STATUS: m => setStatus(m.show),
    SEEN: () => [...seenArchived],
    LIST: () => listChats(),
    SESSIONS: () => listTaskSessions(),
    ARCHIVED: () => listArchived(),
    ARCHIVE_CHAT: m => archiveChat(m.chatId, m.archived),
    ARCHIVE_SESSION: m => archiveSession(m.id, m.archived),
    RENAME: m => (m.project ? renameProject(m.chatId, m.name, m.unpin)
      : m.session ? renameSession(m.chatId, m.name) : renameChat(m.chatId, m.name)),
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
