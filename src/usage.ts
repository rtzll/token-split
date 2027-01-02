import { at } from "./at";

type Counts = readonly [fresh: number, cache: number, output: number];
export type Row = readonly [month: string, model: string, main: Counts, inclusive: Counts];
export type Metric = "all" | "uncached" | "output";
export type Item = { name: string; count: number; rank: number | null };
export type Model = Item & { color: string };
export type Group = { name: Provider; color: string; count: number; models: Model[] };

export const months =
  "January February March April May June July August September October November December".split(
    " ",
  );
const unlabelled = "Unlabelled";
// Display the model family independently of the app that ran it.
export const palette = {
  Gemini: "#bc75f7",
  Anthropic: "#ff7211",
  OpenAI: "#356cff",
  DeepSeek: "#13b486",
  Other: "#8793a7",
};
export type Provider = keyof typeof palette;
export function provider(name: string): Provider {
  // Routers may qualify a model with a provider or publisher path.
  name = name.slice(name.lastIndexOf("/") + 1);
  if (/^(gpt[- ]|o[134]($|[- ]))/i.test(name)) return "OpenAI";
  if (/^claude[- ]/i.test(name)) return "Anthropic";
  if (/^gemini[- ]/i.test(name)) return "Gemini";
  if (/^deepseek(?:$|[- /])/i.test(name)) return "DeepSeek";
  return "Other";
}
const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);

// Keep the leader in the original hue. Alternate tints and shades so that
// adjacent models remain distinct even when a band is only one row tall.
function shade(base: string, index: number) {
  if (index === 0) return base;
  const tint = index % 2 === 1;
  const strength = (tint ? 0.32 : 0.18) + ((Math.floor(index / 2) * 0.173) % 0.32);
  return base.replace(/[a-f\d]{2}/gi, (hex) => {
    const channel = Number.parseInt(hex, 16);
    return Math.round(channel + ((tint ? 255 : 0) - channel) * strength)
      .toString(16)
      .padStart(2, "0");
  });
}

function ranking(values: Map<string, number>): Item[] {
  let index = 0,
    rank = 0,
    last = -1;
  return [...values]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([name, count]) => {
      if (name === unlabelled) return { name, count, rank: null };
      index++;
      if (last !== count) rank = index;
      last = count;
      return { name, count, rank };
    });
}

export function summarize(rows: readonly Row[], year: string, metric: Metric, subagents: boolean) {
  const byMonth = months.map(() => new Map<string, number>());
  const totals = new Map<string, number>();
  for (const [period, model, main, inclusive] of rows) {
    if (period.slice(0, 4) !== year) continue;
    const [input, cache, out] = subagents ? inclusive : main;
    const value =
      metric === "all" ? input + cache + out : metric === "uncached" ? input + out : out;
    if (!value) continue;
    const map = at(byMonth, Number(period.slice(5)) - 1);
    map.set(model, (map.get(model) ?? 0) + value);
    totals.set(model, (totals.get(model) ?? 0) + value);
  }
  const annual = ranking(totals);
  const monthly = byMonth.map(ranking);
  const groups: Group[] = [];
  for (const name of Object.keys(palette) as Provider[]) {
    const color = palette[name];
    const models = annual
      .filter((x) => provider(x.name) === name)
      .map((item, i) => ({ ...item, color: shade(color, i) }));
    if (models.length) groups.push({ name, color, models, count: sum(models.map((x) => x.count)) });
  }
  groups.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const counts = monthly.map((list) =>
    groups.map((g) => sum(list.filter((x) => provider(x.name) === g.name).map((x) => x.count))),
  );
  const monthTotals = counts.map(sum);
  return { annual, monthly, groups, counts, monthTotals, total: sum(monthTotals) };
}
export type Summary = ReturnType<typeof summarize>;
