import { Component } from "effect/ui";
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html";
import { WIDTH } from "./dots";
import {
  clear,
  end,
  focus,
  Msg,
  plot,
  same,
  State,
  targets,
  years,
  type Filters,
  type Plot,
} from "./model";
import { Report } from "./report";
import { chartView, rankingRef, subagentsRef } from "./view";

function filter(s: State, report: Report, filters: Filters): State {
  const prev = focus(s, true);
  const name =
    prev.provider === null ? null : plot(report, s.filters).data.groups[prev.provider].name;
  const { data } = plot(report, filters);
  const i = data.groups.findIndex((g) => g.name === name);
  const next = { ...s, ...clear, filters, opacity: [], time: end(s.mode) };
  if (prev.month !== null && data.monthTotals[prev.month]) {
    return { ...next, pinned: { mode: "month", index: prev.month }, withinMonth: i < 0 ? null : i };
  }
  return { ...next, pinned: i < 0 ? null : { mode: "provider", index: i } };
}
const focusOn = <N extends HTMLElement>(
  ref: Parameters<typeof HtmlCommand.focus<N, typeof Component.noop>>[0],
) => HtmlCommand.focus(ref, () => Component.noop);
function pin(s: State, selection: State["pinned"]): State {
  if (selection?.mode === "provider" && s.pinned?.mode === "month") {
    return {
      ...s,
      hover: null,
      pointed: null,
      withinMonth: s.withinMonth === selection.index ? null : selection.index,
    };
  }
  const close = selection !== null && same(selection, s.pinned);
  return { ...s, ...clear, pinned: close ? null : selection, expanded: !close };
}

function moving(s: State, p: Plot) {
  return (
    !s.reduced &&
    (s.time !== end(s.mode) || targets(s, p).some((a, i) => a !== (s.opacity[i] ?? 1)))
  );
}
function approach(now: number, goal: number, step: number) {
  return Math.abs(now - goal) <= step ? goal : now + Math.sign(goal - now) * step;
}
function advance(s: State, p: Plot, delta: number): State {
  const dt = Math.min(64, Math.max(0, delta));
  return {
    ...s,
    time: approach(s.time, end(s.mode), dt),
    opacity: targets(s, p).map((a, i) => approach(s.opacity[i] ?? 1, a, dt / 165)),
  };
}

export const Chart = Html.component({
  name: "Token Split chart",
  props: Report,
  model: State,
  message: Msg,
}).make({
  init: ({ props }) => ({
    filters: { year: years(props)[0], metric: "all", subagents: true },
    mode: "month",
    ...clear,
    expanded: false,
    width: WIDTH,
    reduced: false,
    time: 0,
    opacity: [],
  }),
  update: {
    Filter: ($, { filters }) => filter($.model, $.props, filters),
    Mode: ($, { mode }) =>
      mode === $.model.mode
        ? $.model
        : $.evolve({ ...clear, mode, time: $.model.reduced ? end(mode) : $.model.time }),
    Inspect: ($, { selection, pointed }) =>
      $.evolve({ hover: selection, pointed: pointed ?? null }),
    Pin: ($, { selection }) => pin($.model, selection),
    Close: ($) => $.evolve({ ...clear, expanded: false }),
    ClearPin: ($) => $.set(pin($.model, null)).run(focusOn(rankingRef)),
    ClosePanel: ($) => $.evolve({ ...clear, expanded: false }).run(focusOn(rankingRef)),
    ShowAll: ($) =>
      $.set(
        filter($.model, $.props, { ...$.model.filters, metric: "all", subagents: true }),
      ).run(focusOn(subagentsRef)),
    Resized: ($, { width }) => $.evolve({ width, pointed: null }),
    Reduced: ($, { reduced }) =>
      $.evolve({
        reduced,
        time: reduced ? end($.model.mode) : $.model.time,
        opacity: targets($.model, plot($.props, $.model.filters)),
      }),
    Frame: ($, { delta }) => advance($.model, plot($.props, $.model.filters), delta),
  },
  subscriptions: ({ model, props }) => [
    HtmlSubscription.onMediaQuery("(prefers-reduced-motion: reduce)", (reduced) =>
      Msg.Reduced({ reduced }),
    ),
    // A panel that handles its own Escape marks the event as prevented.
    HtmlSubscription.onDocument("keydown", ({ key, composing, defaultPrevented }) =>
      key === "Escape" && !composing && !defaultPrevented ? Msg.Close() : undefined,
    ),
    moving(model, plot(props, model.filters)) &&
      HtmlSubscription.onAnimationFrame((delta) => Msg.Frame({ delta })),
  ],
  view: (h, s) => chartView(h, s, h.props, plot(h.props, s.filters)),
});
