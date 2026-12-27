import { Schema } from "effect";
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

export const maxBytes = 2 * 1024 * 1024;
const detail = ["input_excluding_cache_reads", "cache_reads", "output_including_reasoning"];
const full = ["scope", "month", "model", "total_tokens", "without_cache_reads", ...detail];

// One physical line per record. Allow quoted commas and escaped double quotes.
function fields(line: string, n: number) {
  const values: string[] = [];
  const field = /(?:[ \t]*"((?:[^"]|"")*)"[ \t]*|([^",]*))(,|$)/y;
  while (true) {
    const match = field.exec(line);
    if (!match) throw new Error(`Check the quotes on line ${n}.`);
    values.push((match[1]?.replaceAll('""', '"') ?? match[2]).trim());
    if (!match[3]) return values;
  }
}

// The builder and the browser accept the same two formats. Never combine
// a main-only row with its inclusive counterpart by addition.
export function readCsv(text: string): Pick<Report, "rows" | "detailed"> {
  if (new TextEncoder().encode(text).length > maxBytes)
    throw new Error("Use a monthly summary under 2 MB.");
  const lines = text.trim().split(/\r\n?|\n/);
  const header = fields(lines[0], 1).map((s) => s.toLowerCase());
  const matches = (cols: string[]) =>
    header.length === cols.length && cols.every((c) => header.includes(c));
  const detailed = matches(full);
  if (
    !detailed &&
    !matches(["month", "model", "tokens"]) &&
    !matches(["month", "model", "total_tokens"])
  ) {
    throw new Error(
      "Start with the three column names month,model,tokens or use a full Token Split report.",
    );
  }
  type Amounts = [number, number, number];
  type Pair = { month: string; model: string; main?: Amounts; with_delegated?: Amounts };
  const pairs = new Map<string, Pair>();
  let total = 0;
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const values = fields(lines[i], i + 1);
    const get = (name: string) => values[header.indexOf(name)];
    const fail = (why: string): never => {
      throw new Error(`Line ${i + 1} — ${why}`);
    };
    if (values.length !== header.length) fail("Column count differs from the header.");
    const month = get("month"),
      model = get("model");
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) fail("Use a month like 2026-03.");
    if (!model || model.length > 120) fail("Use a model name of 1–120 characters.");
    const count = (name: string) => {
      const field = get(name);
      if (!/^\d+$/.test(field) || !Number.isSafeInteger(Number(field)))
        fail("Use whole token counts without separators.");
      return Number(field);
    };
    const tokens = count(header.includes("tokens") ? "tokens" : "total_tokens");
    const scope = detailed ? get("scope") : "with_delegated";
    if (scope !== "main" && scope !== "with_delegated")
      throw new Error(`Line ${i + 1} — Unknown scope.`);
    const amounts: Amounts = detailed
      ? [count(detail[0]), count(detail[1]), count(detail[2])]
      : [tokens, 0, 0];
    const [input, cache, output] = amounts;
    if (
      detailed &&
      (input + cache + output !== tokens || input + output !== count("without_cache_reads"))
    )
      fail("Token columns disagree.");
    const key = month + "|" + model;
    const pair: Pair = pairs.get(key) ?? { month, model };
    if (pair[scope])
      fail("Duplicate month and model. Combine matching totals into one row per scope.");
    pair[scope] = amounts;
    pairs.set(key, pair);
    if (scope === "with_delegated") total += tokens;
  }
  const rows: Row[] = [];
  for (const { month, model, main, with_delegated: inclusive } of pairs.values()) {
    if (!inclusive || main?.some((n, i) => n > inclusive[i]))
      throw new Error("Every main row needs matching inclusive totals at least as large.");
    rows.push([month, model, detailed ? (main ?? [0, 0, 0]) : inclusive, inclusive]);
  }
  if (!total || !Number.isSafeInteger(total))
    throw new Error(
      "Provide at least one positive token count and keep the total within the safe integer range.",
    );
  return { rows, detailed };
}
