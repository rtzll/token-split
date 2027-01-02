import { Effect, Schema, Stream } from "effect";
import { Csv } from "effect/encoding";
import type { Row } from "./usage";

const Counts = Schema.Tuple([Schema.Int, Schema.Int, Schema.Int]);
export const Report = Schema.Struct({
  rows: Schema.Array(Schema.Tuple([Schema.String, Schema.String, Counts, Counts])),
  detailed: Schema.Boolean,
  source: Schema.Literals(["personal", "sample", "import"]),
  note: Schema.String,
  coverage: Schema.Record(Schema.String, Schema.String),
});
export type Report = typeof Report.Type;
export const decodeReport = Schema.decodeUnknownSync(Schema.fromJsonString(Report));

export const maxBytes = 2 * 1024 * 1024;
const detail = [
  "input_excluding_cache_reads",
  "cache_reads",
  "output_including_reasoning",
] as const;
const full = ["scope", "month", "model", "total_tokens", "without_cache_reads", ...detail];

export class ReportError extends Schema.TaggedError<
  ReportError,
  { readonly brand: unique symbol }
>()("ReportError", { message: Schema.String }) {}
const fail = (message: string) => Effect.fail(new ReportError({ message }));

// One physical line per record. Cells are trimmed.
const records = (text: string) =>
  Stream.make(text).pipe(
    Stream.pipeThroughChannel(Csv.decodeString({ maxRecordSize: Infinity })),
    Stream.runCollect,
    Effect.catchTag("CsvError", ({ line }) => fail(`Check the quotes on line ${line}.`)),
    Effect.flatMap((rows) => {
      const broken = rows.findIndex((row) => row.some((cell) => /[\r\n]/.test(cell)));
      return broken < 0
        ? Effect.succeed(rows.map((row) => row.map((cell) => cell.trim())))
        : fail(`Check the quotes on line ${broken + 1}.`);
    }),
  );
// The builder and the browser accept the same two formats. Never combine
// a main-only row with its inclusive counterpart by addition.
const parse = Effect.fnUntraced(function* (text: string) {
  if (new TextEncoder().encode(text).length > maxBytes)
    return yield* fail("Use a monthly summary under 2 MB.");
  const [first = [""], ...body] = yield* records(text.trim());
  const header = first.map((s) => s.toLowerCase());
  const matches = (cols: string[]) =>
    header.length === cols.length && cols.every((c) => header.includes(c));
  const detailed = matches(full);
  if (
    !detailed &&
    !matches(["month", "model", "tokens"]) &&
    !matches(["month", "model", "total_tokens"])
  ) {
    return yield* fail(
      "Start with the three column names month,model,tokens or use a full Token Split report.",
    );
  }
  type Amounts = [number, number, number];
  type Pair = { month: string; model: string; main?: Amounts; with_delegated?: Amounts };
  const pairs = new Map<string, Pair>();
  let total = 0;
  for (const [i, values] of body.entries()) {
    if (values.length === 1 && !values[0]) continue;
    const get = (name: string) => values[header.indexOf(name)];
    const failLine = (why: string) => fail(`Line ${i + 2} — ${why}`);
    if (values.length !== header.length)
      return yield* failLine("Column count differs from the header.");
    const month = get("month"),
      model = get("model");
    if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
      return yield* failLine("Use a month like 2026-03.");
    if (!model || model.length > 120)
      return yield* failLine("Use a model name of 1–120 characters.");
    const count = (name: string) => {
      const field = get(name);
      return field !== undefined && /^\d+$/.test(field) && Number.isSafeInteger(Number(field))
        ? Effect.succeed(Number(field))
        : failLine("Use whole token counts without separators.");
    };
    const tokens = yield* count(header.includes("tokens") ? "tokens" : "total_tokens");
    const scope = detailed ? get("scope") : "with_delegated";
    if (scope !== "main" && scope !== "with_delegated") return yield* failLine("Unknown scope.");
    const amounts: Amounts = detailed
      ? [yield* count(detail[0]), yield* count(detail[1]), yield* count(detail[2])]
      : [tokens, 0, 0];
    const [input, cache, output] = amounts;
    if (
      detailed &&
      (input + cache + output !== tokens ||
        input + output !== (yield* count("without_cache_reads")))
    )
      return yield* failLine("Token columns disagree.");
    const key = month + "|" + model;
    const pair: Pair = pairs.get(key) ?? { month, model };
    if (pair[scope])
      return yield* failLine(
        "Duplicate month and model. Combine matching totals into one row per scope.",
      );
    pair[scope] = amounts;
    pairs.set(key, pair);
    if (scope === "with_delegated") total += tokens;
  }
  const rows: Row[] = [];
  for (const { month, model, main, with_delegated: inclusive } of pairs.values()) {
    if (!inclusive || (main && ([0, 1, 2] as const).some((i) => main[i] > inclusive[i])))
      return yield* fail("Every main row needs matching inclusive totals at least as large.");
    rows.push([month, model, detailed ? (main ?? [0, 0, 0]) : inclusive, inclusive]);
  }
  if (!total || !Number.isSafeInteger(total))
    return yield* fail(
      "Provide at least one positive token count and keep the total within the safe integer range.",
    );
  return { rows, detailed };
});

/** Read a CSV report. A problem with the text comes back as a value. */
export const readCsv = (text: string) => Effect.runSync(Effect.result(parse(text)));
