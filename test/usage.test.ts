import { expect, test } from "bun:test";
import { at } from "../src/at";
import { apportion, DURATION, HEIGHT, layout, modelAt, progress, WIDTH } from "../src/dots";
import { provider, summarize, type Row } from "../src/usage";

const rows: Row[] = [
  ["2025-11", "GPT-Previous", [1, 2, 3], [4, 5, 6]],
  ["2026-01", "GPT-First", [4, 25, 1], [6, 33, 1]],
  ["2026-11", "GPT-First", [20, 10, 5], [20, 10, 10]],
  ["2026-11", "Claude Sonnet", [5, 3, 2], [6, 4, 5]],
  ["2026-11", "Gemini Neon", [1, 1, 1], [2, 3, 10]],
  ["2026-11", "Gemini Neon S", [0, 0, 0], [1, 0, 0]],
  ["2026-11", "DeepSeek V4.1 Flash", [1, 2, 1], [2, 3, 1]],
  ["2026-11", "Unlabelled", [6, 5, 1], [6, 5, 1]],
  ["2026-11", "Kimi", [1, 0, 1], [2, 0, 1]],
];

test("choose exactly one scope, keep smaller providers, and use unrounded model ranks", () => {
  const data = summarize(rows, "2026", "all", true);
  expect(data.total).toBe(132);
  expect(data.monthTotals[10]).toBe(92);
  expect(data.groups.map((g) => [g.name, g.count])).toEqual([
    ["OpenAI", 80],
    ["Gemini", 16],
    ["Anthropic", 15],
    ["Other", 15],
    ["DeepSeek", 6],
  ]);
  expect(data.counts[10]).toEqual([40, 16, 15, 15, 6]);
  expect(at(data.monthly, 10).map((x) => x.rank)).toEqual([1, 2, 2, null, 4, 5, 6]);
  expect(summarize(rows, "2026", "all", false).total).toBe(96);
  expect(summarize(rows, "2025", "all", true).total).toBe(15);
  expect(summarize(rows, "2026", "output", true).total).toBe(29);
  expect(summarize(rows, "2026", "uncached", true).total).toBe(74);
});

test("provider order follows filtered annual usage and keeps months aligned", () => {
  const sample: Row[] = [
    ["2026-01", "GPT-Demo", [0, 60, 1], [0, 60, 1]],
    ["2026-02", "Claude Demo", [0, 0, 20], [0, 0, 20]],
    ["2026-02", "Gemini Demo", [0, 0, 5], [0, 0, 30]],
  ];
  const all = summarize(sample, "2026", "all", true);
  expect(all.groups.map((g) => g.name)).toEqual(["OpenAI", "Gemini", "Anthropic"]);
  expect(all.counts[1]).toEqual([0, 30, 20]);
  const output = summarize(sample, "2026", "output", true);
  expect(output.groups.map((g) => g.name)).toEqual(["Gemini", "Anthropic", "OpenAI"]);
  expect(output.counts[1]).toEqual([30, 20, 0]);
  expect(at(summarize(sample, "2026", "output", false).groups, 0).name).toBe("Anthropic");
});

test("families are identified by model name", () => {
  for (const name of ["GPT-5.3 Codex", "gpt-6.3-astra-fast", "o3"])
    expect(provider(name)).toBe("OpenAI");
  expect(provider("Claude Opus 5.5")).toBe("Anthropic");
  expect(provider("Gemini 4 Neon S")).toBe("Gemini");
  expect(provider("openai/gpt-5.4")).toBe("OpenAI");
  expect(provider("openrouter/anthropic/claude-sonnet-4")).toBe("Anthropic");
  expect(provider("google/gemini-3-pro")).toBe("Gemini");
  for (const name of [
    "DeepSeek",
    "DeepSeek V4.1 Flash",
    "deepseek-v4.1-flash-free",
    "deepseek/deepseek-v4",
  ])
    expect(provider(name)).toBe("DeepSeek");
  for (const name of ["Grok 4.7", "GLM-5.2", "Kimi K2.6", "Unlabelled"])
    expect(provider(name)).toBe("Other");
});

test("round the whole month first, even for small shares", () => {
  expect(apportion([63, 61, 33, 3], 40)).toEqual([2, 1, 1, 0]);
  expect(apportion([0, 5, 0], 40)).toEqual([0, 0, 0]);
  expect(apportion([15, 12, 10, 11], 40)).toEqual([1, 0, 0, 0]);
});

test("model bands split the existing column, including usage too small for a dot", () => {
  const sample: Row[] = [
    ["2026-01", "GPT-Sol", [0, 0, 0], [999, 0, 1]],
    ["2026-01", "GPT-Codex", [0, 0, 0], [494, 0, 5]],
    ["2026-01", "GPT-Tiny", [0, 0, 0], [1, 0, 0]],
    ["2026-01", "Claude Demo", [0, 0, 0], [300, 0, 0]],
    ["2026-02", "GPT-Codex", [0, 0, 0], [14, 0, 0]],
    ["2026-03", "GPT-Codex", [0, 0, 0], [14, 0, 0]],
  ];
  const data = summarize(sample, "2026", "all", true);
  const { models, color } = at(data.groups, 0);
  expect(models.map((m) => [m.name, m.count])).toEqual([
    ["GPT-Sol", 1000],
    ["GPT-Codex", 527],
    ["GPT-Tiny", 1],
  ]);
  expect(at(models, 0).color).toBe(color);
  expect(new Set(models.map((m) => m.color)).size).toBe(3);
  const { batches, unit } = layout(data);
  expect(unit).toBe(10);
  const dots = batches.filter((b) => b.provider === 0).flatMap((b) => b.dots);
  // The three months rounded to 150 + 1 + 1 dots, even though 1,528 / 10 rounds to 153.
  expect(dots).toHaveLength(152);
  const hits = dots.map(({ to }) => modelAt(batches, 0, to.x, to.y));
  // Sol has the largest remainder (0.476 versus 0.424 and 0.099).
  expect(hits.slice(0, 100).every((m) => m === models[0])).toBe(true);
  expect(hits.slice(100).every((m) => m === models[1])).toBe(true);
  expect(modelAt(batches, 0, 0, 0)).toBeUndefined();
  const { x, y } = at(dots, 0).to;
  expect(modelAt(batches, 1, x, y)).toBeUndefined();
  const output = at(summarize(sample, "2026", "output", true).groups, 0);
  expect(output.models.map((m) => m.name)).toEqual(["GPT-Codex", "GPT-Sol"]);
  expect(at(output.models, 0).color).toBe(color);
});

test("separating DeepSeek from Other preserves the monthly scale", () => {
  const split: Row[] = [];
  for (let month = 1; month <= 4; month++) {
    const date = "2026-0" + month;
    for (const [name, count] of [
      ["GPT-Demo", 1700],
      ["Claude Demo", 40],
      ["Gemini Demo", 30],
      ["DeepSeek Demo", 20],
      ["Kimi", 10],
    ] as const) {
      split.push([date, name, [count, 0, 0], [count, 0, 0]]);
    }
  }
  const merged: Row[] = split.map(([date, name, main, inclusive]) => [
    date,
    name === "DeepSeek Demo" ? "Legacy model" : name,
    main,
    inclusive,
  ]);
  const before = layout(summarize(merged, "2026", "all", true));
  const after = layout(summarize(split, "2026", "all", true));
  expect(after.unit).toBe(before.unit);
  expect(new Set(after.batches.map((batch) => batch.provider)).size).toBe(5);
});

test("each month contributes the same dots to both layouts and the wave reaches both endpoints", () => {
  for (const factor of [1, 7, 10_000_000, 100_000_000]) {
    const scaled: Row[] = rows.map(([t, m, a, b]) => [
      t,
      m,
      a,
      [b[0] * factor, b[1] * factor, b[2] * factor],
    ]);
    const data = summarize(scaled, "2026", "all", true);
    const { unit, batches } = layout(data);
    const origins = new Set(),
      destinations = new Set();
    const counts = Array<number>(12).fill(0);
    for (const batch of batches) {
      expect(at(data.counts, batch.month)[batch.provider]).toBeGreaterThan(0);
      counts[batch.month] = at(counts, batch.month) + batch.dots.length;
      for (const { from, to, delay } of batch.dots) {
        expect(progress(0, delay)).toBe(0);
        expect(progress(DURATION, delay)).toBe(1);
        expect(progress(delay + 140, delay)).toBeCloseTo(0.5);
        for (const s of [from, to]) {
          expect(
            s.x - s.r >= 0 && s.x + s.r <= WIDTH && s.y - s.r >= 0 && s.y + s.r <= HEIGHT,
          ).toBe(true);
        }
        origins.add([from.x, from.y].join());
        destinations.add([to.x, to.y].join());
      }
    }
    expect(counts).toEqual(data.monthTotals.map((n) => Math.round(n / unit)));
    expect(origins.size).toBe(counts.reduce((a, b) => a + b, 0));
    expect(destinations.size).toBe(origins.size);
  }
  expect(layout(summarize([], "2026", "all", true)).batches).toEqual([]);
});
