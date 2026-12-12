# Security policy

## Supported versions

Only the latest release gets fixes.

## Scope

This covers the extension code, `manifest.json` and build scripts in this repository, especially anything touching page DOM, storage, permissions or network requests. See [PRIVACY.md](PRIVACY.md) for what data the extension accesses.

Report vulnerabilities in Claude, Gemini, DeepSeek or browser engines to those vendors instead.

## Verifying releases

Installs from the Chrome Web Store, Firefox Add-ons and Edge Add-ons are signed by those stores. Release packages on GitHub include build provenance attestations and a `SHA256SUMS` file.

- **Attestation:** `gh attestation verify ai-chat-archive.zip -R Smiiiles/ai-chat-archive`
- **Checksum:** compare the file's SHA-256 hash against `SHA256SUMS` on the release page

## Reporting a vulnerability

Please don't open a public issue. Use one of these instead:

- **GitHub:** open the Security tab and click Report a vulnerability. This creates a private advisory that only you and I can see.
- **Email:** smiles.foil072@passinbox.com

Include what's affected, how to reproduce it and what an attacker could do with it. Confirmed issues get fixed in a new release, and you get credited in the advisory unless you'd rather stay anonymous.
