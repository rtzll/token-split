import { assert, choice, expect, host, test } from "@anomaly/tear/mbt";
import { Story } from "effect/ui/testing";
import { Chart } from "../src/chart";
import { DURATION } from "../src/dots";
import { focus, Msg, plot, type Filters, type State } from "../src/model";
import type { Report } from "../src/report";

// Switching filters reorders providers, removes individual months and can
// leave an entire year empty when subagents are excluded.
const report: Report = {
  source: "sample",
  detailed: true,
  note: "",
  coverage: {},
  rows: [
    ["2026-01", "GPT-A", [2, 70, 2], [4, 91, 5]],
    ["2026-01", "GPT-B", [0, 0, 0], [1, 1, 1]],
    ["2026-01", "Claude X", [2, 3, 14], [2, 5, 18]],
    ["2026-12", "Gemini X", [0, 0, 0], [6, 2, 31]],
    ["2025-01", "Claude X", [0, 0, 0], [20, 5, 0]],
    ["2025-12", "GPT-A", [0, 0, 0], [1, 3, 2]],
  ],
};
type Action =
  | { op: "mode" | "frame" | "motion" | "close" | "leave" }
  | { op: "filter"; change: Partial<Filters> }
  | { op: "hover" | "pin"; selection: NonNullable<State["pinned"]> };

const open = () => Story.start(Chart, report);
function observe({ model: s }: ReturnType<typeof open>) {
  const { data } = plot(report, s.filters);
  const fixed = focus(s, true);
  const providers = data.groups.map((g) => g.name);
  return {
    providers,
    months: data.monthTotals.flatMap((n, i) => (n ? [i] : [])),
    month: fixed.month,
    provider: fixed.provider === null ? null : providers[fixed.provider],
    mode: s.mode,
    expanded: s.expanded,
    reduced: s.reduced,
    time: s.time,
    filters: s.filters,
    visible: focus(s),
    hovering: s.hover !== null,
  };
}
type Snapshot = ReturnType<typeof observe>;
const chart = host<ReturnType<typeof open>, Action, void, Snapshot>({
  open,
  observe,
  act(story, action) {
    const s = story.model;
    switch (action.op) {
      case "mode":
        story.send(Msg.Mode({ mode: s.mode === "month" ? "provider" : "month" }));
        break;
      case "frame":
        story.send(Msg.Frame({ delta: 48 }));
        break;
      case "motion":
        story.send(Msg.Reduced({ reduced: !s.reduced }));
        break;
      case "filter":
        story.send(Msg.Filter({ filters: { ...s.filters, ...action.change } }));
        break;
      case "hover":
        story.send(Msg.Inspect({ selection: action.selection }));
        break;
      case "leave":
        story.send(Msg.Inspect({ selection: null }));
        break;
      case "pin":
        story.send(Msg.Pin({ selection: action.selection }));
        break;
      case "close":
        story.send(Msg.Close());
        break;
    }
  },
});

type Previous = { before: Snapshot; action: Action };
export default test<Action, { last: Previous | null }, { chart: typeof chart }>({
  id: "chart-interactions",
  maxSteps: 32,
  hosts: { chart },
  state: () => ({ last: null }),
  choices({ snapshots: { chart: s } }) {
    const { year, subagents, metric } = s.filters;
    const actions: Action[] = [
      { op: "mode" },
      { op: "motion" },
      { op: "close" },
      { op: "filter", change: { year: year === "2026" ? "2025" : "2026" } },
      { op: "filter", change: { subagents: !subagents } },
      {
        op: "filter",
        change: { metric: metric === "all" ? "output" : metric === "output" ? "uncached" : "all" },
      },
    ];
    if (s.hovering) actions.push({ op: "leave" });
    if (s.time !== (s.mode === "month" ? 0 : DURATION)) actions.push({ op: "frame" });
    for (const op of ["pin", "hover"] as const) {
      if (s.mode === "month")
        for (const index of s.months) actions.push({ op, selection: { mode: "month", index } });
      for (const index of s.providers.keys())
        actions.push({ op, selection: { mode: "provider", index } });
    }
    return actions.map((a) => choice(a));
  },
  act({ state, hosts, snapshots }, action) {
    state.last = { before: snapshots.chart, action };
    hosts.chart.send(action);
  },
  check(ctx) {
    const {
      state: { last },
      snapshots: { chart: s },
    } = ctx;
    if (!last) return;
    const { before, action } = last;
    const pin = [s.month, s.provider];
    if (s.month !== null && s.provider !== null) ctx.collect("provider within month");
    if (!s.providers.length) ctx.collect("empty chart");
    if (s.time > 0 && s.time < DURATION) ctx.collect("mid-animation");
    if (s.reduced)
      expect(s.time, "reduced motion snaps to endpoint").toEqual(s.mode === "month" ? 0 : DURATION);
    assert(s.time >= 0 && s.time <= DURATION, "bounded transition");
    if (s.month !== null || s.provider !== null) assert(s.expanded, "pin opens rankings");
    if (action.op === "hover") {
      const { mode, index } = action.selection;
      expect(s.visible[mode], "inspect the hovered column").toEqual(index);
    }
    if (action.op === "leave") {
      const visible = s.visible.provider;
      expect(
        [s.visible.month, visible === null ? null : s.providers[visible]],
        "restore pin on leave",
      ).toEqual(pin);
    }
    switch (action.op) {
      case "filter":
        expect(s.filters, "apply only the requested filter").toEqual({
          ...before.filters,
          ...action.change,
        });
        if (
          before.provider &&
          s.providers.indexOf(before.provider) !== before.providers.indexOf(before.provider)
        )
          ctx.collect("pinned provider moved or disappeared");
        expect(s.provider, "follow provider by name").toEqual(
          before.provider && s.providers.includes(before.provider) ? before.provider : null,
        );
        expect(s.month, "keep a nonempty month").toEqual(
          before.month !== null && s.months.includes(before.month) ? before.month : null,
        );
        break;
      case "close":
        assert(!s.expanded, "close rankings");
        expect(pin, "escape clears pins").toEqual([null, null]);
        break;
      case "mode":
        assert(s.mode !== before.mode, "switch grouping");
        expect(pin, "regroup clears pins").toEqual([null, null]);
        break;
      case "pin": {
        const { mode, index } = action.selection;
        if (mode === "month")
          expect(pin, "toggle month").toEqual([before.month === index ? null : index, null]);
        else {
          const provider = before.providers[index];
          expect(pin, "toggle provider without losing month").toEqual([
            before.month,
            before.provider === provider ? null : provider,
          ]);
        }
        break;
      }
      default:
        expect(pin, "transient actions preserve selection").toEqual([
          before.month,
          before.provider,
        ]);
    }
  },
});
