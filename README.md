# Token Split

[Play the demo with sound](https://token-split.christianrotzoll.com/) · [Download the offline viewer](https://github.com/rtzll/token-split/releases/latest/download/token-split.html)

Explore your coding agent tokens by month, model and provider.

Sweep from January to December. The taller the column, the higher the note. Switch to **Provider** and play the blue column from top to bottom. The demo uses fictional data.

[![A cursor sweeps through twelve months of fictional token usage, switches to Provider and highlights three OpenAI models in turn.](docs/demo.gif)](https://token-split.christianrotzoll.com/)

## Make your chart with a coding agent

Click **Copy prompt** in the demo or paste this line into a coding agent that can run local commands.

```text
Please set up https://github.com/rtzll/token-split with my coding agent usage. Keep my data local.
```

The viewer opens with fictional data. It has no directory scanner, analytics or upload endpoint. Your agent runs separately and needs permission to read local usage counters. Review [what it should read](docs/collect.md) before granting access.

### Setup instructions for agents

When asked to set up Token Split, build the user's private chart. Opening the demo alone leaves the task unfinished.

1. Use an existing checkout or clone this repository into a fresh directory. Read [the collection guide](docs/collect.md) first. Respect the user's scope, file permissions and existing files.
2. Run local scripts to read available usage counters for Codex, Claude Code, Gemini CLI, Antigravity and OpenCode. Look across all available months. Never send logs, prompts, credentials or totals to a service or put them in the conversation.
3. Deduplicate responses and inherited session history. Include cached input and reasoning once. Group by local calendar month and model. Save only aggregates to `.local/usage.csv`. Use the detailed format where reliable.
4. Follow the guide to build and verify the private `index.html`. If Bun is unavailable, return the CSV for the user to drop into the viewer. Report the local path, included sources and any gaps. Never commit, upload or publish personal files.

## Already have a CSV?

Drop a UTF-8 CSV onto the chart or choose **Import CSV** to pick a file or paste rows. Try this small example.

```csv
month,model,tokens
2026-01,GPT-5,2400000
2026-01,Claude Sonnet 4,1200000
2026-02,Gemini 3 Pro,3100000
```

Use one row per calendar month and model, up to 2 MB. Use whole numbers without thousands separators. You can also name the last column `total_tokens`. Quote model names containing commas. **Clear data** or reload to return to the sample. Imports stay in memory in this tab. The [offline viewer](https://github.com/rtzll/token-split/releases/latest/download/token-split.html) works without a connection.

For **Output only**, **Skip cache reads** and **Subagents**, see the [detailed example](test/sample.csv). For each month and model, `with_delegated` includes all calls. A `main` row gives counts without subagents. Omit it for delegated-only usage. The chart chooses one scope at a time.

## Reading the chart

Switch between **Month** and **Provider** to watch the dots regroup. Hover or focus a column for a breakdown. Click or tap for exact rankings. Pin a month and choose a provider to see its models that month.

Sound starts on in the live demo. If your browser blocks the first hover, choose **Click for sound** or click a column, then sweep across the chart. Use the speaker button to mute it. The current offline download predates sound; build locally for the latest viewer.

Providers appear in descending order of usage for the current year and filters. Model names determine the family, including names with a router prefix. Other families and missing labels go into **Other**. `Unlabelled` tokens count toward totals without a model rank.

Each month rounds to the nearest dot. Providers divide those dots by largest remainder. Hover over a provider to see its models in shades of the same color. Small models can have no dots. Totals and rankings always use original counts. Missing logs and tools without local counters can leave gaps.

## Build locally

With [Bun](https://bun.sh) 1.5 installed, run the following commands.

```sh
bun install --frozen-lockfile --ignore-scripts
bun run check
bun run build
```

- **Share** `share/token-split.html` to send the fictional example. Only the three checked files in `dist/` go to the demo site.
- **Keep private** the `index.html` produced by `bun run build.ts personal .local/usage.csv`. This file embeds your counts.
- **Contribute** using the [development guide](CONTRIBUTING.md). The optional `just` recipes also cover stress tests, artwork and packaging.

## Credits and license

Built with [Effect UI](https://github.com/Effect-TS/effect) and tested with Tear. [Ruido](https://github.com/AnaArsonist/ruido) synthesizes the notes in your browser. Token Split is [MIT licensed](LICENSE). The viewer includes the licenses for Effect and Ruido.

The demo uses real model names and invented counts. [OpenCode Data](https://opencode.ai/data) inspired the late DeepSeek V4.1 Flash surge. The rounded daily totals from November 2–30 and December 1–27, 2026 suggested roughly 71% and 73% shares for those periods. We applied those shares to fictional full months. The rest of the split and the 42 billion annual total are invented.
