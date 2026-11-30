# Contributing

Thanks for wanting to help. Bug reports, ideas and pull requests are all welcome.

## Reporting a bug

Open an [issue](https://github.com/Smiiiles/ai-chat-archive/issues) and include:

- the site (Claude, Gemini or DeepSeek) and your browser with its version
- what you did, what you expected and what happened instead
- the browser console log: open DevTools (F12) on the chat site and copy the lines starting with `[AI Chat Archive]`

Leave out chat titles or content you don't want public.

## Making a change

1. Fork the repo and clone your fork.
2. Load the folder as an unpacked extension (see Installing it in the README). There is no build step.
3. Make your change. After editing, reload the extension and the site tab.
4. Test on every site your change touches, in at least one Chromium browser and in Firefox.
5. Run the linter:

   ```bash
   npx --yes web-ext lint --ignore-files ".git/**" "store/**"
   ```

6. Open a pull request that says what changed and how you tested it.

Keep changes small and focused. The extension should only ever talk to the chat site the user is on.

## License

By contributing, you agree that your contributions are licensed under the MIT License, the same as the rest of the project.
