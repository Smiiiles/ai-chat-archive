# Privacy

AI Chat Archive does not collect, send or sell any data.

- It only runs on claude.ai, gemini.google.com and chat.deepseek.com.
- The only network requests it makes go to the site you are on, with your existing session, to read your chat list and rename a chat (add or remove " ^archived"). Nothing goes to any other server.
- On Claude it copies the identification headers Claude's own page sends (`anthropic-*` and a few `x-*` headers) and reads a few of Claude's non-secret cookies (device id, anonymous id, activity session, last active organization), so its rename requests look like the site's own. These stay in memory in the open tab and are never saved or sent anywhere else.
- On DeepSeek it remembers the site's own auth and client request headers in memory for the same reason. Cookies, local storage and request bodies are never read, and nothing is saved.
- Your settings (for example whether archived chats are shown) are stored with the browser's extension sync storage, which your browser syncs like any other extension setting.
- There is no analytics, no tracking and no remote code.
