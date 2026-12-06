# Changelog

## 2.5.2

- Claude: the eye works again. Its Active/All switch now runs in the page itself, since Claude's menu ignored clicks from the extension.
- Claude: with the eye on, [Recents](https://claude.ai/chats) shows archived chats greyed out among the active ones, like the sidebar. Turning the eye on or off updates the list without a reload.
- Claude: archived chats are greyed as soon as the list loads, and the full archive loads right away instead of when the page goes idle.
- Claude: archiving with Claude's own menu while the eye is on keeps the chat in the list, greyed, with our Unarchive in its menu.
- Claude: Claude's own Archived tab is never hidden or greyed.
- Claude: the eye in the page header shows up and goes away when the sidebar is collapsed or opened.
- 2.5.1 was pulled before it reached the stores, so this release follows 2.5.0.

## 2.5.0

- Claude: uses Claude's own archive for chats, sessions, projects and scheduled tasks, so archived chats are hidden in the Claude desktop and phone apps too.
- Claude: the eye switches Claude's own sidebar filter between Active and All. Archived chats show greyed out.
- Claude: titles are never changed anymore. Chats archived before this version (title ending in " ^archived") still count as archived, and unarchiving one drops the suffix.
- Claude: faster page load.
- Gemini and DeepSeek work as before.

## 2.4.2

- Claude: the eye is back. Claude's new layout put it under the floating sidebar toggle, so it now sits in the sidebar header.

## 2.4.1

- Claude: Archive and Unarchive are back in chat menus on project pages.
- Claude: scheduled tasks count as archived when all their runs are, and their menu archives every run.
- Claude: projects get our Archive (title suffix and unpin) in place of Claude's own.
- Gemini light theme: brighter eye icon.
