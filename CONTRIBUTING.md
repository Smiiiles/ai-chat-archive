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
2. Load the folder as an unpacked extension (see Installing it in the README). There is no build step.
3. Make your change in the existing code style. Look at the surrounding code first so it fits in. After editing, reload the extension and the site tab.
4. Test on every site your change touches, in at least one Chromium browser and in Firefox.
5. Run the linter:

   ```bash
   npx --yes web-ext lint --ignore-files ".git/**" "store/**"
   ```

6. Open a pull request that says what changed and how you tested it.

Keep changes small and focused. The extension should only ever talk to the chat site the user is on.

For larger changes or new features, open an issue first, so the idea and approach can be discussed before you spend time on it.

## Review

Every pull request is reviewed before merging. Changes get extra attention when they touch:

- logins, cookies or tokens
- network requests, which must only ever go to the chat site the user is on
- extension permissions or the sites the extension runs on
- the messages between the page scripts and the content scripts
- what the extension stores
- anything else that affects privacy or security

If your change touches any of these, say so in the pull request and explain why it's needed. Code must ship inside the extension: no scripts loaded from other servers, no `eval()` or `new Function()`. The stores reject both.

## License

By contributing, you agree that your contributions are licensed under the MIT License, the same as the rest of the project.

If you contribute code or text you didn't write, say where it's from and make sure its license allows it.
