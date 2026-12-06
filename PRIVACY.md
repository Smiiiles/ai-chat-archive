# Privacy

AI Chat Archive does not collect, send or sell any data. It has no analytics, no tracking and no remote code.

## What it does

- It only runs on claude.ai, gemini.google.com and chat.deepseek.com.
- On Claude it archives and unarchives chats, sessions and projects with Claude's own archive. On Gemini and DeepSeek it renames the chat, adding or removing " ^archived" at the end of the title. To know which chats are archived it reads your chat list. That is all it does with your account.
- Every request goes to the site you are on and nowhere else.

## Per site

- **Claude:** plain same-origin requests to claude.ai's own API. Your browser attaches your normal claude.ai login cookies, the same way it does for the site itself. The extension does not read cookies, does not watch or copy the site's other requests, and sends no headers except `Content-Type` and, for Claude Code and Cowork sessions, the public `anthropic-version` header. To keep the eye button in step with Claude's own sidebar filter (Active or All), it reads that one setting from the site's local storage and switches it through Claude's own filter menu. With that filter on All, it changes one of the site's own requests, the list of recent chats, so archived chats are included and shown greyed out, and asks the site to load that list again when the eye is switched. Nothing from that request is kept or sent anywhere.
- **Gemini:** the extension clicks Gemini's own Rename button and fills in the new title. It makes no requests of its own.
- **DeepSeek:** DeepSeek's API does not accept cookie logins, so every request needs the login token the site keeps in its own local storage. The extension reads that token only when it lists or renames chats, sends it only to chat.deepseek.com, and never stores it or sends it anywhere else. It reads nothing else from local storage and does not watch the site's other requests.

## Stored data

Your settings (for example whether archived chats are shown) are kept in the browser's extension sync storage, which your browser syncs like any other extension setting. No chat content or titles are stored by the extension.
