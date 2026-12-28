<p align="center">
  <img src="icons/icon128.png" width="96" alt="AI Chat Archive icon">
</p>

<h1 align="center">AI Chat Archive</h1>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/ai-chat-archive/gponhjigfaonjejhcnbnpnikmenlngcf"><img src="https://img.shields.io/chrome-web-store/v/gponhjigfaonjejhcnbnpnikmenlngcf?logo=googlechrome&logoColor=white&label=Chrome%20Web%20Store" alt="Chrome Web Store version"></a>
  <a href="https://chromewebstore.google.com/detail/ai-chat-archive/gponhjigfaonjejhcnbnpnikmenlngcf"><img src="https://img.shields.io/chrome-web-store/users/gponhjigfaonjejhcnbnpnikmenlngcf?logo=googlechrome&logoColor=white&label=Chrome%20users" alt="Chrome users"></a>
  <a href="https://addons.mozilla.org/firefox/addon/ai-chat-archive/"><img src="https://img.shields.io/amo/v/ai-chat-archive?logo=firefoxbrowser&logoColor=white&label=Firefox%20Add-ons" alt="Firefox Add-ons version"></a>
  <a href="https://addons.mozilla.org/firefox/addon/ai-chat-archive/"><img src="https://img.shields.io/amo/users/ai-chat-archive?logo=firefoxbrowser&logoColor=white&label=Firefox%20users" alt="Firefox users"></a>
  <br>
  <a href="https://github.com/Smiiiles/ai-chat-archive/releases/latest"><img src="https://img.shields.io/github/v/release/Smiiiles/ai-chat-archive" alt="Latest release"></a>
  <a href="https://github.com/Smiiiles/ai-chat-archive/stargazers"><img src="https://img.shields.io/github/stars/Smiiiles/ai-chat-archive" alt="GitHub stars"></a>
  <a href="https://github.com/Smiiiles/ai-chat-archive/commits/main"><img src="https://img.shields.io/github/last-commit/Smiiiles/ai-chat-archive" alt="Last commit"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Smiiiles/ai-chat-archive" alt="License: MIT"></a>
  <a href="https://ko-fi.com/smiiles"><img src="https://img.shields.io/badge/Ko--fi-support-FF5E5B?logo=kofi&logoColor=white" alt="Support on Ko-fi"></a>
</p>

A free browser extension for Chrome, Edge, Firefox and other Chromium browsers that adds archiving to Claude, Gemini and DeepSeek. Archived chats disappear from the sidebar without being deleted, and one click in the sidebar shows them again. On Claude it uses Claude's own archive; on Gemini and DeepSeek, which have none, archived chats get " ^archived" at the end of their title. Everything happens in your browser, between you and the chat site.

<p align="center">
  <img src="store/1-claude-menu.png" width="49%" alt="Archiving a chat from its menu on Claude">
  <img src="store/2-claude-show-archived.png" width="49%" alt="Claude sidebar with archived chats shown greyed out">
  <img src="store/4-deepseek-bulk.png" width="49%" alt="Archiving several DeepSeek chats at once">
  <img src="store/5-deepseek-show-archived.png" width="49%" alt="DeepSeek sidebar with archived chats shown greyed out">
  <img src="store/3-gemini.png" width="49%" alt="Archiving a chat from its menu on Gemini">
</p>

## Why this exists

Chat sidebars only grow. On Claude, Gemini and DeepSeek the usual choices are to delete old chats or to keep scrolling past them. Archiving puts a chat out of the way while keeping it one click away.

The archive state is kept on the site's own servers, so it follows your account to every computer and browser where you are signed in, with no sync service and no account of its own. On Claude that is Claude's own archive, so archived chats are also hidden in the Claude desktop and phone apps. On Gemini and DeepSeek it is the chat title: on a phone, or in a browser without the extension, archived chats there show " ^archived" at the end of the title.

## What it does

- **Archive from the chat's own menu:** an Archive item next to Rename and Delete in the sidebar menu, on claude.ai, gemini.google.com and chat.deepseek.com.
- **Show or hide archived chats:** an eye button at the top of the sidebar. Shown archived chats are greyed out so you can tell them apart. On Claude the eye switches Claude's own sidebar filter between Active and All.
- **Unarchive:** puts the chat back in the normal list.
- **Bulk archive on DeepSeek:** archive or unarchive several chats at once from DeepSeek's multi-select bar.
- **Claude sessions, projects and scheduled tasks:** Claude Code and Cowork sessions and projects use Claude's own Archive. Chats on a project's page get an Archive item too, and a scheduled task is archived together with all its runs.
- **Works with the site's own Rename:** renaming a chat by hand keeps working. On Gemini and DeepSeek, adding or removing " ^archived" yourself archives or unarchives it.
- **23 languages:** menu labels follow the site's language: English, Swedish, Danish, Norwegian, Finnish, German, French, Spanish, Italian, Portuguese, Dutch, Polish, Czech, Russian, Ukrainian, Turkish, Japanese, Korean, Chinese (Simplified and Traditional), Arabic, Hindi and Indonesian.

## Installing it

### From a store

- **Firefox** 140 or newer: [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/ai-chat-archive/)
- **Microsoft Edge:** [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/ai-chat-archive/mmajampkdkdbkijijfgbgofocomgooca)
- **Chrome, Brave, Vivaldi and other Chromium browsers:** [Chrome Web Store](https://chromewebstore.google.com/detail/ai-chat-archive/gponhjigfaonjejhcnbnpnikmenlngcf)

### From the latest release

For Chromium browsers (Chrome, Brave, Edge, Vivaldi) version 111 or newer:

1. Download [ai-chat-archive.zip](https://github.com/Smiiiles/ai-chat-archive/releases/latest/download/ai-chat-archive.zip) from the [latest release](https://github.com/Smiiiles/ai-chat-archive/releases/latest) and unzip it.
2. Open `chrome://extensions`, turn on Developer mode, click Load unpacked and pick the unzipped folder.

To update, replace the folder with the one from the new release and click the reload button on the extension's card.

### From source

```bash
git clone https://github.com/Smiiiles/ai-chat-archive
```

Load the cloned folder the same way. In Firefox, open `about:debugging#/runtime/this-firefox`, click Load Temporary Add-on and pick `manifest.json`. Firefox removes temporary add-ons when it closes. To update, `git pull` and reload the extension.

There is no build step: the files in the repo are the extension.

## Using it

1. Open claude.ai, gemini.google.com or chat.deepseek.com and sign in.
2. Open a chat's menu in the sidebar and pick Archive (on Claude, that's Claude's own Archive item). The chat disappears from the list.
3. Click the eye button at the top of the sidebar to show archived chats. Click it again to hide them.
4. To bring a chat back, open its menu and pick Unarchive.

## Privacy

No account, no analytics, no tracking, no remote code. The extension only runs on the three chat sites and only talks to the site you are on, with your normal login, to read your chat list and archive or rename a chat. It stores one setting per site: whether archived chats are shown. The details, site by site, are in [PRIVACY.md](PRIVACY.md).

## How it works

- `core.js` has the shared logic: the suffix (Gemini and DeepSeek), the eye button, the labels and the handling of the site's own Rename field.
- `claude.js`, `gemini.js` and `deepseek.js` adapt it to each site's sidebar and menus.
- `claude-page.js` and `deepseek-page.js` run in the page itself, so renames and archive requests are plain same-origin requests to the site's own API. They talk to the extension only through `window.postMessage` on the same origin.
- On Gemini the extension uses Gemini's own Rename dialog and makes no requests of its own.

## Exporting chats

This extension only archives. For exporting chats to PDF, Word, Markdown and more, [AI Exporter](https://github.com/GrantTotinov/AIExporter) by Grant Totinov works well next to it.

## Notes

- Built for my own setup and fixed when I have time. Issues and pull requests are welcome. If something breaks, say which site and browser, and include the browser console log (the lines starting with `[AI Chat Archive]`). That helps a lot when trying to reproduce it.
- The sites change their layout now and then. When one does, the archive button or the eye can go missing until the extension is updated.

## Contributing

Bug reports, ideas and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to get started. Everyone taking part in the project is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Support

AI Chat Archive is free and independently maintained. If it's useful to you, starring the repo or buying me a coffee on [Ko-fi](https://ko-fi.com/smiiles) helps keep it going.

Questions, bugs or feature requests: open an [issue](https://github.com/Smiiiles/ai-chat-archive/issues), or email [smiles.foil072@passinbox.com](mailto:smiles.foil072@passinbox.com).

## License

MIT, see [LICENSE](LICENSE).

Written with Claude Opus 5.5 (Medium).
