# AI Chat Archive

A browser extension that adds archiving to Claude, Gemini and DeepSeek. Archived chats get a " ^archived" suffix in their title and are hidden from the sidebar, without deleting them. A toggle in the sidebar shows them again.

Because the archive state is part of the chat title, it lives on the site's own servers and follows your account to every device and browser, even ones without the extension.

Written with Claude Opus 5.5 (Medium).

## Features

- Archive and unarchive from the chat's own menu, on claude.ai, gemini.google.com and chat.deepseek.com.
- Show or hide archived chats with one click in the sidebar.
- Labels follow the site's language (English, Swedish, Danish, Norwegian, Finnish, German, French, Spanish and more).
- No account, no server, no tracking. See `PRIVACY.md`.

## Install

The extension isn't in a web store. Load it unpacked in a Chromium-based browser (Chrome, Brave, Edge, Vivaldi):

```bash
git clone https://github.com/Smiiiles/ai-chat-archive
```

Open `chrome://extensions`, turn on Developer mode, click "Load unpacked" and pick the cloned folder. To update, `git pull` in the folder and click the reload button on the extension's card.

## Exporting chats

This extension only archives. For exporting chats to Markdown, PDF, JSON and more, [AI Exporter](https://github.com/GrantTotinov/AIExporter) by Grant Totinov works well next to it.

## How it works

- `core.js` has the shared logic: the suffix, the sidebar toggle and the labels.
- `claude.js`, `gemini.js` and `deepseek.js` adapt it to each site's sidebar and menus, and rename chats through the site's own interface or API.
- `claude-page.js` and `deepseek-page.js` run in the page itself, so renames go out with the site's own session. They only talk to the extension through `window.postMessage` on the same origin.

## License

MIT, see `LICENSE`.
