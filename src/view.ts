import { Effect, Schema } from "effect";
import { Component, Mount } from "effect/ui";
import { Canvas, Html, HtmlMount } from "effect/ui/html";
import { Dismissal } from "effect/ui/kit";
import { chartAudio } from "./audio";
import { at } from "./at";
import { Msg, focus, targets, years, type Plot, type State } from "./model";
import { DURATION, HEIGHT, WIDTH, modelAt, progress } from "./dots";
import { months, palette, provider, type Group, type Metric, type Summary } from "./usage";
import type { Report } from "./report";

export const rankingRef = Html.ref("Rankings", "button");
export const subagentsRef = Html.ref("Subagents", "input");
type H = Html.H<typeof Msg.Type>;
const format = (n: number) => n.toLocaleString("en-US");
const suffixes = ["", "K", "M", "B", "T", "Q"];
export function compact(n: number) {
  let unit = 0;
  while (n >= 999.995 && unit < suffixes.length - 1) {
    n /= 1000;
    unit++;
  }
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 }) + suffixes[unit];
}
function percent(n: number, total: number) {
  if (!total) return "—";
  const p = (100 * n) / total;
  if (p > 0 && p < 0.05) return "<0.1%";
  if (p < 100 && p >= 99.95) return ">99.9%";
  return p.toLocaleString("en-US", { maximumFractionDigits: 1 }) + "%";
}
const dot = (h: H, color: string) =>
  h.i.class("dot").style({ "--color": color }).attr("aria-hidden", "true");
function selected(s: State, data: Summary, fixed = false) {
  const f = focus(s, fixed);
  const total = f.month === null ? data.total : at(data.monthTotals, f.month);
  const split = f.month === null ? data.groups.map((g) => g.count) : at(data.counts, f.month);
  const count = f.provider === null ? total : at(split, f.provider);
  const group = f.provider === null ? null : at(data.groups, f.provider);
  return { ...f, group, total, split, count };
}

function modelKey(h: H, s: State, p: Plot, group: Group) {
  const band = s.width / p.data.groups.length;
  const width = Math.max(0, Math.min(330, s.width - band - 10));
  const overlap = Math.ceil(width / band);
  const space = (Math.min(...p.scene.tops.slice(-overlap)) * s.width) / WIDTH;
  const capacity = Math.min(11, Math.floor((space - 52) / 17));
  const below = width < 230 || capacity < 4;
  if (below && s.expanded && s.pinned?.index === p.data.groups.indexOf(group)) return;
  const maxRows = below ? 6 : capacity;
  const limit = group.models.length > maxRows ? maxRows - 1 : maxRows;
  const shown = group.models.slice(0, limit);
  const pointed = group.models.find((m) => m.name === s.pointed);
  if (pointed && !shown.includes(pointed)) shown[limit - 1] = pointed;
  const remaining = group.count - shown.reduce((sum, m) => sum + m.count, 0);
  return h.div
    .id("model-key")
    .attr("role", "tooltip")
    .class(below && "below")
    .style({ width: below ? "100%" : width + "px", "--color": group.color })
    .children(
      h.div.class("key-row").children(h.strong(group.name), h.span("Tokens"), h.span("Share")),
      shown.map((m) =>
        h.div
          .key(m.name)
          .class("key-row", m === pointed && "pointed")
          .children(
            h.span(dot(h, m.color), h.span(m.name)),
            h.span(compact(m.count)),
            h.span(percent(m.count, group.count)),
          ),
      ),
      remaining > 0 &&
        h.div
          .class("key-row", "more")
          .children(
            h.span("+" + (group.models.length - shown.length) + " more"),
            h.span(compact(remaining)),
            h.span(percent(remaining, group.count)),
          ),
    );
}

export function shapes(s: State, p: Plot): Canvas.Shape[] {
  const { data, scene } = p;
  const f = focus(s);
  const opacity = s.reduced ? targets(s, p) : s.opacity;
  let left = WIDTH,
    top = HEIGHT,
    bottom = 0;
  const shapes: Canvas.Shape[] = scene.batches.map((batch, i) => {
    const split = s.time === DURATION && f.provider === batch.provider;
    const fill = split ? batch.model.color : at(data.groups, batch.provider).color;
    return Canvas.Group({
      opacity: opacity[i] ?? 1,
      shapes: batch.dots.map(({ from, to, delay }) => {
        const t = progress(s.time, delay);
        const x = from.x + (to.x - from.x) * t,
          y = from.y + (to.y - from.y) * t;
        const radius = from.r + (to.r - from.r) * t;
        if (split && s.pointed) {
          left = Math.min(left, x - radius);
          if (batch.model.name === s.pointed) {
            top = Math.min(top, y - radius);
            bottom = Math.max(bottom, y + radius);
          }
        }
        return Canvas.Circle({ x, y, radius, fill });
      }),
    });
  });
  if (bottom > top && f.provider !== null) {
    const x = left - 5.75;
    shapes.push(
      Canvas.Path({
        stroke: at(data.groups, f.provider).color,
        lineWidth: 2.5,
        lineCap: "round",
        commands: [
          Canvas.PathCommand.MoveTo({ x, y: top + 1.25 }),
          Canvas.PathCommand.LineTo({ x, y: bottom - 1.25 }),
        ],
      }),
    );
  }
  return shapes;
}

function graph(h: H, s: State, p: Plot) {
  const { data, scene } = p;
  const f = selected(s, data),
    fixed = focus(s, true);
  const key = s.mode === "provider" && f.group ? modelKey(h, s, p, f.group) : undefined;
  const button = (mode: State["mode"], index: number, legend = false) => {
    const selection = { mode, index };
    const byMonth = mode === "month";
    const name = byMonth ? at(months, index) : at(data.groups, index).name;
    const count = at(byMonth ? data.monthTotals : f.split, index);
    const total = byMonth ? data.total : f.total;
    const scope = !byMonth && f.month !== null ? months[f.month] : s.filters.year;
    const current = f[mode] === index;
    const inspect = Msg.Inspect({ selection }),
      leave = Msg.Inspect({ selection: null });
    return h.button
      .key(mode + index)
      .attrs({
        "data-group": mode,
        "data-i": String(index),
        "aria-label": `${name}, ${scope}, ${format(count)} tokens, ${percent(count, total)}. Show model rankings`,
        "aria-controls": "panel",
        "aria-pressed": fixed[mode] === index ? "true" : "false",
        "aria-describedby": key && current ? "model-key" : undefined,
      })
      .disabled(byMonth && !count)
      .class(current && "active", f[mode] !== null && !current && "dim")
      // Waiting for movement avoids a spurious hover when a form closes over the chart.
      .on("pointermove", ({ pointerType, x, y }) => {
        if (pointerType !== "mouse" || (byMonth && !count)) return;
        let pointed: string | undefined;
        if (!legend && mode === "provider") {
          const rect = document.querySelector("canvas")!.getBoundingClientRect();
          pointed = modelAt(
            scene.batches,
            index,
            ((x - rect.left) * WIDTH) / rect.width,
            ((y - rect.top) * HEIGHT) / rect.height,
          )?.name;
        }
        if (current && (pointed ?? null) === s.pointed) return;
        return Msg.Inspect({ selection, pointed });
      })
      .on("pointerleave", ({ pointerType }) => (pointerType === "mouse" ? leave : undefined))
      .on("focus", ({ focusVisible }) => (focusVisible ? inspect : undefined))
      .on("blur", leave)
      .on("click", Msg.Pin({ selection }));
  };
  return h.div.class("graph").children(
    h.div
      .class("plot")
      .onMount(HtmlMount.Size().pipe(Mount.map(({ width }) => Msg.Resized({ width }))))
      .children(
        Canvas.view(h, { width: WIDTH, height: HEIGHT, pixelRatio: "auto", shapes: shapes(s, p) })
          .style({ width: "100%" })
          .attr("aria-hidden", "true"),
        h.div
          .id("bars")
          .attrs({ role: "group", "aria-label": "Show rankings" })
          .children(
            s.mode === "month"
              ? months.map((month, i) =>
                  button("month", i).children(h.span(month[0], h.span(month.slice(1, 3)))),
                )
              : data.groups.map((group, i) =>
                  button("provider", i).children(h.span(compact(group.count))),
                ),
          ),
      ),
    h.div
      .id("legend")
      .attrs({ role: "group", "aria-label": "Providers" })
      .children(
        data.groups.map((g, i) => {
          const count = at(f.split, i);
          return button("provider", i, true)
            .attr(
              "title",
              (f.month === null ? s.filters.year : months[f.month]) +
                " · " +
                format(count) +
                " tokens",
            )
            .children(h.span(dot(h, g.color), g.name), h.small(percent(count, f.total)));
        }),
      ),
    key,
  );
}

// Reveal the first rows once when opening the panel. Keep the plot under the
// pointer when a mouse user pins a column to compare it with its neighbours.
const RevealRankings = Mount.make(
  "Reveal rankings",
  { args: { pinned: Schema.Boolean } },
  (node: HTMLElement, { pinned }) =>
    Effect.sync(() => {
      const win = node.ownerDocument.defaultView;
      if (win && (!pinned || win.matchMedia("(pointer: coarse)").matches)) {
        node.scrollIntoView({
          block: "nearest",
          behavior: win.matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "instant"
            : "smooth",
        });
      }
      return Component.noop;
    }),
);

function rankings(h: H, s: State, report: Report, data: Summary) {
  const { month, group, count } = selected(s, data, true);
  const list = month === null ? data.annual : at(data.monthly, month);
  const models = s.mode === "provider" ? group?.models : undefined;
  const items = models ?? (group ? list.filter((x) => provider(x.name) === group.name) : list);
  const period = (month === null ? "" : months[month] + " ") + s.filters.year;
  return h.section
    .id("panel")
    .attr("aria-label", "Ranked models")
    .onMount(
      Dismissal.TrackDismissal({ reasons: ["escape-key"] }).pipe(
        Mount.map(() => Msg.ClosePanel({ refocus: !!document.activeElement?.closest("#panel") })),
      ),
    )
    .children(
      h.div
        .class("panel-top")
        .children(
          h.h2.id("rank-title").children(period + " · " + (group?.name ?? "Models")),
          s.pinned && h.button.id("clear").on("click", Msg.ClearPin()).children("Full year"),
        ),
      h.p
        .id("exact")
        .onMount(RevealRankings({ pinned: !!s.pinned }))
        .children(
          count
            ? format(count) +
                " tokens" +
                (group ? " · Ranks across all models, shares within " + group.name : "")
            : "No recorded tokens for this selection.",
        ),
      h.div.id("list").children(
        items.length > 0 &&
          h.div
            .class("ranking-row")
            .children(
              h.span("#"),
              h.span.class("name").children("Model"),
              h.span(),
              h.span("Tokens"),
              h.span("Share"),
            ),
        items.map((item, i) => {
          const color = models ? at(models, i).color : palette[provider(item.name)];
          return h.div
            .key(item.name)
            .class("ranking-row")
            .children(
              h.span(item.rank?.toString() ?? "—"),
              h.span.class("name").children(dot(h, color), item.name),
              h.span.class("track").children(
                h.b.style({
                  "--color": color,
                  width: (100 * item.count) / at(items, 0).count + "%",
                }),
              ),
              h.span(format(item.count)),
              h.span(percent(item.count, count)),
            );
        }),
      ),
      h.p
        .id("coverage")
        .class("note")
        .children(
          [
            report.note,
            report.coverage[s.filters.year],
            "Provider follows the model name. Other includes smaller providers and unlabelled usage. Dots are rounded per month. Ranks and shares use exact counts.",
          ]
            .filter(Boolean)
            .join(" "),
        ),
    );
}

function emptyChart(h: H, filters: State["filters"], report: Report) {
  const reset = report.rows.some(
    ([month, , , counts]) => month.startsWith(filters.year) && counts.some((n) => n > 0),
  );
  return h.div
    .class("empty-chart")
    .children(
      h.p
        .attr("role", "status")
        .children(
          reset ? "No tokens match these filters." : "No usage recorded for " + filters.year + ".",
        ),
      reset && h.button.on("click", Msg.ShowAll()).children("Show all tokens"),
    );
}

export function chartView(h: H, s: State, report: Report, p: Plot) {
  const { filters } = s;
  const { data, scene } = p;
  const f = selected(s, data);
  const n = data.annual.filter((m) => m.rank).length;
  const label =
    filters.metric === "output"
      ? "Output tokens"
      : filters.metric === "uncached"
        ? "Tokens excl. cache"
        : report.source === "personal"
          ? "Personal tokens"
          : report.source === "sample"
            ? "Sample tokens"
            : "Total tokens";
  const period = f.month === null ? filters.year : months[f.month];
  const caption = !data.total
    ? label + " · " + filters.year
    : f.group
      ? f.group.name + " · " + period
      : f.month !== null
        ? period + " · " + filters.year
        : label + " · " + n + (n === 1 ? " model" : " models");
  return h.div
    .class("chart")
    .onMount(chartAudio(s, data))
    .children(
      h.section
        .class("card")
        .attr("aria-label", "Token activity")
        .children(
          h.header(
            h.div.class("heading").children(
              h.h1("Token Split"),
              h.label.class("picker").children(
                h.select
                  .id("year")
                  .attr("aria-label", "Year")
                  .value(filters.year)
                  .on("change", ({ value }) => Msg.Filter({ filters: { ...filters, year: value } }))
                  .children(years(report).map((y) => h.option.key(y).attr("value", y).children(y))),
              ),
            ),
            h.div
              .class("toggle", s.mode === "provider" && "provider")
              .attrs({ role: "group", "aria-label": "Group tokens by" })
              .children(
                (["month", "provider"] as const).map((mode) =>
                  h.button
                    .key(mode)
                    .attrs({
                      "data-mode": mode,
                      "aria-pressed": s.mode === mode ? "true" : "false",
                    })
                    .on("click", Msg.Mode({ mode }))
                    .children(mode === "month" ? "Month" : "Provider"),
                ),
              ),
          ),
          h.div.class("readout").children(
            h.div.attrs({ "aria-live": "polite", "aria-atomic": "true" }).children(
              h.div.class("amount").children(
                h.strong
                  .id("value")
                  .attr("title", format(f.count) + " tokens")
                  .children(f.count ? compact(f.count) : "—"),
                (f.month !== null || f.group !== null) &&
                  f.count > 0 &&
                  h.span.id("badge").children(percent(f.count, f.group ? f.total : data.total)),
              ),
              h.p.id("caption").children(caption),
            ),
            data.total > 0 &&
              h.span
                .id("unit")
                .children(
                  "1 dot ≈ " + compact(scene.unit) + (scene.unit === 1 ? " token" : " tokens"),
                ),
          ),
          data.total ? graph(h, s, p) : emptyChart(h, filters, report),
        ),
      h.div.class("controls").children(
        h.button
          .id("ranking")
          .ref(rankingRef)
          .attrs({ "aria-controls": "panel", "aria-expanded": s.expanded ? "true" : "false" })
          .on("click", s.expanded ? Msg.Close() : Msg.Pin({ selection: null }))
          .children("Rankings", h.i()),
        report.detailed
          ? h.div.class("filters").children(
              h.label.class("picker").children(
                h.select
                  .id("metric")
                  .attr("aria-label", "Token metric")
                  .value(filters.metric)
                  .on("change", ({ value }) =>
                    Msg.Filter({ filters: { ...filters, metric: value as Metric } }),
                  )
                  .children(
                    h.option.attr("value", "all").children("All tokens"),
                    h.option.attr("value", "uncached").children("Skip cache reads"),
                    h.option.attr("value", "output").children("Output only"),
                  ),
              ),
              h.label.class("switch").children(
                h.input
                  .id("subagents")
                  .ref(subagentsRef)
                  .attrs({ type: "checkbox", role: "switch" })
                  .checked(filters.subagents)
                  .on("change", ({ checked }) =>
                    Msg.Filter({ filters: { ...filters, subagents: checked } }),
                  ),
                "Subagents",
              ),
            )
          : h.span("Monthly totals"),
      ),
      s.expanded && rankings(h, s, report, data),
      // A press on the background lets go of a pinned or highlighted column, and
      // closes the rankings it opened. An open panel handles Escape itself.
      (s.pinned !== null || s.hover !== null) &&
        h.span.key("selection").onMount(
          Dismissal.TrackDismissal({
            reasons: s.expanded ? ["outside-press"] : ["escape-key", "outside-press"],
            insideSelector: "button, select, input, label, a, #model-key, #panel, #import-panel",
          }).pipe(Mount.map(() => Msg.Close())),
        ),
    );
}
