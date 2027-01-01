# Contributing to Token Split

Use fictional examples in tests, screenshots and issues. Keep local reports, transcripts and account details private. Never attach a real usage file to a bug report.

## Check a change

Install Bun 1.5.0 and just, then run `just setup` to install the locked dependencies.

- `just check` runs the same checks as CI: Oxfmt, type-aware Oxlint, strict TypeScript, seeded tests, and a verified build of the viewer and site. The equivalent Bun commands are `bun run check` and `bun run build`.
- `just fmt` applies formatting. `just lint` runs type-aware linting. The HTML templates and CSS are embedded verbatim and excluded from formatting.
- `just test` runs unit and property tests and 100 Tear sequences per component with seed 23. `just stress 42` runs 10,000 inputs per property and 1,000 sequences of up to 50 actions per component. Pass a different seed or run the replay command Tear prints on failure.
- `just build` builds the fictional example. `just run` serves only `dist/` at [localhost:5173](http://127.0.0.1:5173/) using Python 3. You can also open `share/token-split.html` offline. Try dropping a CSV, pinning a month and changing providers. Test the keyboard and narrow screens too.
- `just personal` builds the private `index.html` from `.local/usage.csv`. `just personal path/to/report.csv` and `just build path/to/report.csv` accept an explicit report.

For audio changes, try a fresh browser profile with playback muted at the device or browser-test level. Reload and hover several months before clicking. With autoplay blocked, **Click for sound** should appear. Click it once, then hover another month. Only the confirmation and the new note should play. With autoplay allowed, the first hover should play immediately. In Chromium tests, inspect the page with `Runtime.evaluate` and `userGesture: false`: ordinary Playwright evaluation can grant activation and hide the bug.

## Add a model or tool

For a model family, update `src/usage.ts` and the recognition tests. For a coding tool, document which local counters to read in [the collection guide](docs/collect.md). Include an invented example covering cache accounting, duplicate messages and forks. Keep file discovery outside the viewer.

## Maintainers

- Run `just social` with Inter Display and librsvg to redraw the 1280 × 640 card from the sample. Review changes to the fictional CSV and artwork before updating the approved digests in `verify.ts`.
- Run `just source` with zip installed to prepare the offline bundle.
- Run `just dry-run` to inspect the Cloudflare target and assets. Workers Builds runs `bun run build` and `bun run deploy` on main. GitHub Actions only runs checks.
