# Contributing

Thanks for wanting to help. Bug reports, ideas and pull requests are all welcome.

## Reporting a bug

Open an [issue](https://github.com/Smiiiles/ai-chat-archive/issues) and include:

- the site (Claude, Gemini or DeepSeek) and your browser with its version
- what you did, what you expected and what happened instead
- the browser console log: open DevTools (F12) on the chat site and copy the lines starting with `[AI Chat Archive]`

Leave out chat titles or content you don't want public.

## Making a change

1. Fork the repo and branch off `main`.
2. Load the folder as an unpacked extension (see Installing it in the README). There is no build step. After editing, reload the extension and the chat tab.
3. Test on every site your change touches, in at least one Chromium browser and in Firefox.
4. Run the same lint as CI:

   ~~~
   npx --yes web-ext lint --ignore-files ".git/**" "store/**"
   ~~~

5. If users will notice the change, add a line under `[Unreleased]` in [CHANGELOG.md](CHANGELOG.md).
6. Open a pull request that says what changed and how you tested it.

Open an issue first for bigger changes or new features, so we can agree on the approach before you spend time on it.

## Be careful with

The extension runs on people's logged-in chat accounts, so these get a close look:

- anything that reads logins, cookies or tokens, or sends a request anywhere other than the chat site you're on
- new permissions or sites in `manifest.json`. The stores review them again and users have to accept them

Say in the pull request if your change touches any of these, and why. All code has to ship inside the extension: no scripts loaded from other servers, no `eval()` or `new Function()`. The stores reject both.

## License

By contributing, you agree that your contributions are licensed under the MIT License, the same as the rest of the project.

If you contribute code or text you didn't write, say where it's from and make sure its license allows it.
