# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Security

- Releases: each store's keys are only available to the job that publishes there, and all build tools are locked to exact versions.

## [2.5.2] - 2026-12-06

### Added

- Claude: with the eye on, [Recents](https://claude.ai/chats) shows archived chats greyed out among the active ones, like the sidebar. Turning the eye on or off updates the list without a reload.

### Changed

- Claude: archived chats are greyed as soon as the list loads, and the full archive loads right away instead of when the page goes idle.
- Claude: archiving with Claude's own menu while the eye is on keeps the chat in the list, greyed, with our Unarchive in its menu.

### Fixed

- Claude: the eye works again. Its Active/All switch now runs in the page itself, since Claude's menu ignored clicks from the extension.
- Claude: the eye in the page header shows up and goes away when the sidebar is collapsed or opened.
- Claude: Claude's own Archived tab is never hidden or greyed.

## [2.5.1] - 2026-12-06 [YANKED]

- Pulled from all stores before it was tested. Use 2.5.2.

## [2.5.0] - 2026-12-05

### Changed

- Claude: uses Claude's own archive for chats, sessions, projects and scheduled tasks, so archived chats are hidden in the Claude desktop and phone apps too.
- Claude: the eye switches Claude's own sidebar filter between Active and All. Archived chats show greyed out.
- Claude: faster page load.
- Gemini and DeepSeek work as before.

### Removed

- Claude: titles are never changed anymore. Chats archived before this version (title ending in " ^archived") still count as archived, and unarchiving one drops the suffix.

## [2.4.2] - 2026-12-05

### Fixed

- Claude: the eye is back. Claude's new layout put it under the floating sidebar toggle, so it now sits in the sidebar header.

## [2.4.1] - 2026-12-05

### Added

- Claude: projects can be archived. Our Archive (title suffix and unpin) replaces Claude's own.
- Claude: scheduled tasks count as archived when all their runs are, and their menu archives every run.

### Changed

- Gemini light theme: brighter eye icon.

### Fixed

- Claude: Archive and Unarchive are back in chat menus on project pages.

## [2.4.0] - 2026-11-30

### Added

- Firefox support (desktop 140+, Android 142+).
- Renames made with the site's own Rename apply right away on Claude and DeepSeek.
- New icon.

### Changed

- No more copying of headers or cookies. On Claude the extension makes plain same-origin requests to claude.ai's own API. On DeepSeek it only uses the login token the site stores itself, sent only to chat.deepseek.com.

### Fixed

- DeepSeek: the show-archived eye stays available in multi-select.

## [2.3.0] - 2026-11-29

### Added

- First release on GitHub: archive chats on claude.ai, Gemini and DeepSeek without deleting them, with an eye in the sidebar that shows them again.

[unreleased]: https://github.com/Smiiiles/ai-chat-archive/compare/v2.5.2...HEAD
[2.5.2]: https://github.com/Smiiiles/ai-chat-archive/compare/v2.5.0...v2.5.2
[2.5.0]: https://github.com/Smiiiles/ai-chat-archive/compare/v2.4.2...v2.5.0
[2.4.2]: https://github.com/Smiiiles/ai-chat-archive/compare/v2.4.1...v2.4.2
[2.4.1]: https://github.com/Smiiiles/ai-chat-archive/compare/v2.4.0...v2.4.1
[2.4.0]: https://github.com/Smiiiles/ai-chat-archive/compare/v2.3.0...v2.4.0
[2.3.0]: https://github.com/Smiiiles/ai-chat-archive/releases/tag/v2.3.0
