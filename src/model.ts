import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { DURATION, layout } from "./dots";
import type { Report } from "./report";
import { summarize, type Summary } from "./usage";

const Mode = Schema.Literals(["month", "provider"]);
const Selection = Schema.Struct({ mode: Mode, index: Schema.Int });
const Filters = Schema.Struct({
  year: Schema.String,
  metric: Schema.Literals(["all", "uncached", "output"]),
  subagents: Schema.Boolean,
});
export type Filters = typeof Filters.Type;
export const State = Schema.Struct({
  filters: Filters,
  mode: Mode,
  hover: Schema.NullOr(Selection),
  pinned: Schema.NullOr(Selection),
  withinMonth: Schema.NullOr(Schema.Int),
  pointed: Schema.NullOr(Schema.String),
  expanded: Schema.Boolean,
  width: Schema.Finite,
  reduced: Schema.Boolean,
  time: Schema.Finite,
  opacity: Schema.Array(Schema.Finite),
});
export type State = typeof State.Type;
export const Msg = UiSchema.TaggedEnum({
  Filter: { filters: Filters },
  Mode: { mode: Mode },
  Inspect: { selection: Schema.NullOr(Selection), pointed: Schema.optional(Schema.String) },
  Pin: { selection: Schema.NullOr(Selection) },
  Close: {},
  // These remove the control that sent them, so they also move focus.
  ClearPin: {},
  ClosePanel: { refocus: Schema.Boolean },
  ShowAll: {},
  Resized: { width: Schema.Finite },
  Reduced: { reduced: Schema.Boolean },
  Frame: { delta: Schema.Finite },
});

export type Plot = { data: Summary; scene: ReturnType<typeof layout> };
// A chart gets a fresh filter object on import or filter change. Reuse its
// counts and geometry across pointer events and animation frames.
const plots = new WeakMap<Filters, Plot & { report: Report }>();
export function plot(report: Report, filters: Filters): Plot {
  const cached = plots.get(filters);
  if (cached?.report === report) return cached;
  const data = summarize(report.rows, filters.year, filters.metric, filters.subagents);
  const result = { report, data, scene: layout(data) };
  plots.set(filters, result);
  return result;
}
export function years(report: Report) {
  return [...new Set(report.rows.map((row) => row[0].slice(0, 4)))].sort().reverse();
}

export const clear = { hover: null, pinned: null, withinMonth: null, pointed: null };
export const end = (mode: State["mode"]) => (mode === "month" ? 0 : DURATION);
export const same = (a: State["hover"], b: State["hover"]) =>
  a?.mode === b?.mode && a?.index === b?.index;
export function focus(s: State, fixed = false) {
  const selection = fixed ? s.pinned : (s.hover ?? s.pinned);
  return {
    month:
      selection?.mode === "month"
        ? selection.index
        : s.pinned?.mode === "month"
          ? s.pinned.index
          : null,
    provider:
      selection?.mode === "provider"
        ? selection.index
        : same(selection, s.pinned)
          ? s.withinMonth
          : null,
  };
}
export function targets(s: State, { scene }: Plot) {
  const f = focus(s);
  return scene.batches.map((batch) => {
    if (
      (f.month !== null && batch.month !== f.month) ||
      (f.provider !== null && batch.provider !== f.provider)
    )
      return 0.42;
    return s.pointed && batch.model.name !== s.pointed ? 0.76 : 1;
  });
}
