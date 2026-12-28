# Contributing to Token Split

Use fictional examples in tests, screenshots and issues. Keep local reports, transcripts and account details private. Never attach a real usage file to a bug report.

## Check a change

Install Bun 1.5 and run `bun install --frozen-lockfile --ignore-scripts`. Run `bun run check` for TypeScript, unit tests and the Tear interaction tests. Run `bun run build` for the offline viewer and the public site. Open `share/token-split.html` and try dropping a CSV, pinning a month and changing providers. Test the keyboard and narrow screens too.

With just installed, `just stress` runs 10,000 inputs per property and 1,000 sequences of 50 actions per component. Use `just stress 42` for a different seed or run the replay command Tear prints on failure.

For audio changes, try a fresh browser profile with playback muted at the device or browser-test level. Reload and hover several months before clicking. With autoplay blocked, **Click for sound** should appear. Click it once, then hover another month. Only the confirmation and the new note should play. With autoplay allowed, the first hover should play immediately. In Chromium tests, inspect the page with `Runtime.evaluate` and `userGesture: false`: ordinary Playwright evaluation can grant activation and hide the bug.

## Add a model or tool

For a model family, update `src/usage.ts` and the recognition tests. For a coding tool, document which local counters to read in [the collection guide](docs/collect.md). Include an invented example covering cache accounting, duplicate messages and forks. Keep file discovery outside the viewer.

## Maintainers

- Run `just social` with Inter Display and librsvg to redraw the 1280 × 640 card from the sample. Review changes to the fictional CSV and artwork before updating the approved digests in `verify.ts`.
- Run `just source` with zip installed to prepare the offline bundle. A release attaches the standalone viewer and the source bundle.
- Run `just dry-run` to inspect the Cloudflare target and assets. Workers Builds runs `bun run build` and `bun run deploy` on main. GitHub Actions only runs checks.
