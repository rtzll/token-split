import { Result } from "effect";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/bun";
import { expect } from "bun:test";
import { at } from "../src/at";
import { readCsv } from "../src/report";
import { summarize, type Row } from "../src/usage";
import { layout, modelAt, WIDTH, HEIGHT, type Slot } from "../src/dots";

const header =
  "scope,month,model,total_tokens,without_cache_reads,input_excluding_cache_reads,cache_reads,output_including_reasoning";
const count = gen.oneOf(gen.int({ min: 0, max: 5 }), gen.int({ min: 0, max: 10_000_000_000 }));
const usage = gen.record({ fresh: count, cache: count, output: count });

propTest(
  "CSV scopes count input, cache and output exactly once",
  property(usage, usage, gen.bool(), (main, child, reverse) => {
    const inclusive = {
      fresh: main.fresh + child.fresh,
      cache: main.cache + child.cache,
      output: main.output + child.output,
    };
    const row = (scope: string, { fresh, cache, output }: typeof main) =>
      [
        scope,
        "2026-03",
        "GPT-X",
        fresh + cache + output,
        fresh + output,
        fresh,
        cache,
        output,
      ].join(",");
    const lines = [row("main", main), row("with_delegated", inclusive)];
    if (reverse) lines.reverse();
    // A different year ensures a positive report even for all-zero generated inputs.
    const extra = "with_delegated,2025-03,GPT-X,1,1,1,0,0";
    const { rows } = Result.getOrThrow(readCsv([header, ...lines, extra].join("\n")));
    for (const delegated of [true, false]) {
      const { fresh, cache, output } = delegated ? inclusive : main;
      const total = (metric: "all" | "uncached" | "output") =>
        summarize(rows, "2026", metric, delegated).total;
      expect(total("all"), "inclusive total").toBe(fresh + cache + output);
      expect(total("uncached"), "skip only reads").toBe(fresh + output);
      expect(total("output"), "output only").toBe(output);
    }
  }),
);

propTest(
  "quoted model names survive column reordering and line endings",
  property(
    gen.stringOf(gen.constantFrom(" ", ",", '"', "ü", "🤖", "<", ">", "文", "|"), {
      maxLength: 40,
    }),
    gen.constantFrom("\n", "\r", "\r\n"),
    count,
    (label, newline, tokens) => {
      const model = "Model " + label + " X";
      const csv = [
        "\uFEFFMODEL,total_tokens,month",
        '"' + model.replaceAll('"', '""') + '",' + (tokens + 1) + ",2026-03",
      ].join(newline);
      const { rows } = Result.getOrThrow(readCsv(csv));
      const amounts = [tokens + 1, 0, 0] as const;
      expect(rows, "CSV round trip").toEqual([["2026-03", model, amounts, amounts]]);
    },
  ),
);

propTest(
  "bad counts, duplicate records and contradictory scopes reject the whole import",
  property(count, (n) => {
    const simple = "month,model,tokens\n2026-01,GPT-X,1\n";
    for (const bad of ["-" + (n + 1), n + ".1", n + "e1", n + ",0"]) {
      expect(Result.isFailure(readCsv(simple + "2026-02,GPT-X," + bad)), "invalid number").toBe(
        true,
      );
    }
    expect(Result.isFailure(readCsv(simple + "2026-01,GPT-X," + n)), "duplicate").toBe(true);
    const row = (scope: string, input: number, cache: number) =>
      [scope, "2026-02", "Claude X", input + cache, input, input, cache, 0].join(",");
    const invalid = [header, row("main", n + 1, 0), row("with_delegated", n, 2)];
    expect(Result.isFailure(readCsv(invalid.join("\n"))), "negative delegated input").toBe(true);
  }),
);

const entry = gen.record({
  month: gen.int({ min: 1, max: 12 }),
  model: gen.constantFrom(
    "GPT-A",
    "GPT-B",
    "Claude X",
    "Gemini X",
    "DeepSeek X",
    "Kimi",
    "Unlabelled",
  ),
  tokens: count,
});
const entries = gen.array(entry, { maxLength: 32 });
const asRows = (input: Array<{ month: number; model: string; tokens: number }>): Row[] =>
  input.map(({ month, model, tokens }) => [
    "2026-" + String(month).padStart(2, "0"),
    model,
    [0, 0, tokens],
    [0, 0, tokens],
  ]);

propTest(
  "monthly and annual rankings conserve totals and ties regardless of row order",
  property(entries, (input) => {
    const rows = asRows(input);
    const data = summarize(rows, "2026", "all", true);
    expect(data, "order independent").toEqual(summarize(rows.reverse(), "2026", "all", true));
    expect(data.total, "annual sum").toBe(input.reduce((sum, r) => sum + r.tokens, 0));
    for (const [i, total] of data.monthTotals.entries()) {
      expect(total, "monthly sum").toBe(
        input.filter((r) => r.month === i + 1).reduce((sum, r) => sum + r.tokens, 0),
      );
    }
    for (const list of [data.annual, ...data.monthly]) {
      for (const item of list) {
        const ahead = list.filter((x) => x.name !== "Unlabelled" && x.count > item.count);
        expect(item.rank, "rank by strictly higher counts").toBe(
          item.name === "Unlabelled" ? null : ahead.length + 1,
        );
      }
    }
    for (const [i, group] of data.groups.entries()) {
      expect(group.count, "sum of monthly provider totals").toBe(
        data.counts.reduce((sum, row) => sum + at(row, i), 0),
      );
      if (i)
        expect(group.count, "providers sorted").toBeLessThanOrEqual(at(data.groups, i - 1).count);
    }
  }),
);

function fits({ x, y, r }: Slot) {
  return r > 0 && x >= r && y >= r && x + r <= WIDTH && y + r <= HEIGHT;
}
propTest(
  "regrouping preserves rounded monthly dots and every model band can be hit",
  property(entries, (input) => {
    const data = summarize(asRows(input), "2026", "all", true);
    const { batches, unit } = layout(data);
    const dots = Array<number>(12).fill(0);
    for (const batch of batches) {
      dots[batch.month] = at(dots, batch.month) + batch.dots.length;
      expect(
        batch.dots.every((d) => fits(d.from) && fits(d.to)),
        "visible endpoints",
      ).toBe(true);
      const { x, y } = at(batch.dots, 0).to;
      expect(modelAt(batches, batch.provider, x, y)?.name, "hit test").toBe(batch.model.name);
      expect(at(data.groups, batch.provider).models, "model in provider").toContain(batch.model);
    }
    expect(dots, "rounded once per month").toEqual(
      data.monthTotals.map((n) => Math.round(n / unit)),
    );
  }),
);
