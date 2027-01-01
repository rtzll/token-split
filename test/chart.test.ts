import { expect, test } from "bun:test";
import { Effect, Result } from "effect";
import { HtmlCommand } from "effect/ui/html";
import { Story } from "effect/ui/testing";
import { Chart } from "../src/chart";
import { DURATION } from "../src/dots";
import { focus, Msg, plot } from "../src/model";
import { readCsv, type Report } from "../src/report";
import { compact, shapes } from "../src/view";

test("short labels promote large token totals before rounding spills into the next column", () => {
  expect(compact(999_994_999)).toBe("999.99M");
  expect(compact(999_995_000)).toBe("1B");
  expect(compact(999_995_000_000)).toBe("1T");
  expect(compact(753_211_114_088_049)).toBe("753.21T");
  expect(compact(Number.MAX_SAFE_INTEGER)).toBe("9.01Q");
});

const sample: Report = {
  source: "sample",
  coverage: {},
  note: "",
  ...Result.getOrThrow(
    readCsv(
      "month,model,tokens\n2026-02,GPT-Demo,400\n2026-02,GPT-Small,100\n2026-02,Claude Demo,50\n2025-03,Claude Demo,50\n2025-03,GPT-Demo,20",
    ),
  ),
};
test("EffectUI keeps model highlights out of dot geometry and follows providers through sorting", () => {
  Effect.gen(function* () {
    const s = yield* Story.make(Chart, sample);
    s.send(Msg.Mode({ mode: "provider" })).send(Msg.Frame({ delta: 30 }));
    expect(s.model.time).toBe(30);
    s.send(Msg.Mode({ mode: "month" })).send(Msg.Frame({ delta: 20 }));
    expect(s.model.time).toBe(10);
    s.send(Msg.Reduced({ reduced: true })).send(Msg.Mode({ mode: "provider" }));
    expect(s.model.time).toBe(DURATION);
    const selection = { mode: "provider" as const, index: 0 };
    const scene = () => shapes(s.model, plot(sample, s.model.filters));
    const radii = () =>
      scene().flatMap((g) =>
        g._tag === "Group" ? g.shapes.map((c) => (c._tag === "Circle" ? c.radius : 0)) : [],
      );
    const original = radii();
    s.send(Msg.Inspect({ selection, pointed: "GPT-Small" }));
    expect(radii()).toEqual(original);
    expect(scene().at(-1)?._tag).toBe("Path");
    expect(scene().map((g) => (g._tag === "Group" ? g.opacity : null))).toEqual([
      0.76,
      1,
      0.42,
      null,
    ]);
    s.send(Msg.Pin({ selection })).send(
      Msg.Filter({ filters: { ...s.model.filters, year: "2025" } }),
    );
    expect(focus(s.model, true).provider).toBe(1);
    s.send(Msg.Close());
    expect(s.model.expanded).toBe(false);
    expect(s.model.pinned).toBeNull();
  }).pipe(Effect.scoped, Effect.runSync);
});

test("a pinned month can be inspected and pinned by provider", () => {
  Effect.gen(function* () {
    const s = yield* Story.make(Chart, sample);
    s.send(Msg.Pin({ selection: { mode: "month", index: 1 } }));
    const selection = { mode: "provider" as const, index: 0 };
    s.send(Msg.Inspect({ selection }));
    expect(focus(s.model)).toEqual({ month: 1, provider: 0 });
    expect(focus(s.model, true)).toEqual({ month: 1, provider: null });
    s.send(Msg.Pin({ selection }));
    expect(focus(s.model, true)).toEqual({ month: 1, provider: 0 });
    s.send(Msg.Pin({ selection }));
    expect(focus(s.model, true)).toEqual({ month: 1, provider: null });
  }).pipe(Effect.scoped, Effect.runSync);
});

test("controls that remove themselves hand focus to one that stays", () => {
  Effect.gen(function* () {
    const s = yield* Story.make(Chart, sample);
    const month = { mode: "month" as const, index: 1 };
    s.send(Msg.Pin({ selection: month }))
      .send(Msg.ClearPin())
      .resolve(HtmlCommand.Focus, { found: true });
    expect([s.model.pinned, s.model.expanded]).toEqual([null, true]);
    s.send(Msg.Pin({ selection: month }))
      .send(Msg.ClosePanel({ refocus: true }))
      .resolve(HtmlCommand.Focus, { found: true });
    expect([s.model.pinned, s.model.expanded]).toEqual([null, false]);
    s.send(Msg.Filter({ filters: { ...s.model.filters, metric: "output" } }))
      .send(Msg.ShowAll())
      .resolve(HtmlCommand.Focus, { found: true });
    expect([s.model.filters.metric, s.model.filters.subagents]).toEqual(["all", true]);
  }).pipe(Effect.scoped, Effect.runSync);
});
