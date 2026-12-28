import { expect, test } from "bun:test";
import { Result } from "effect";
import { HtmlCommand } from "effect/ui/html";
import { Story } from "effect/ui/testing";
import { App, Msg as AppMsg } from "../src/app";
import { Chart } from "../src/chart";
import { Msg } from "../src/model";
import { readCsv, type Report } from "../src/report";

const report: Report = {
  ...Result.getOrThrow(readCsv("month,model,tokens\n2026-03,GPT-X,15")),
  source: "sample",
  coverage: {},
  note: "",
};

// Which element the last update asked to focus, settling that Command.
function focused(story: { pending: ReadonlyArray<{ command: { name: string; args?: unknown } }> }) {
  const pending = story.pending.find((p) => p.command.name === HtmlCommand.Focus.name);
  return pending ? (pending.command.args as { ref: { name: string } }).ref.name : null;
}

test("closing a chart panel returns to Rankings only when focus was inside", () => {
  for (const refocus of [true, false]) {
    const story = Story.start(Chart, report);
    story.send(Msg.Pin({ selection: null })).send(Msg.ClosePanel({ refocus }));
    expect(story.model.expanded).toBe(false);
    expect(focused(story)).toBe(refocus ? "Rankings" : null);
    if (refocus) story.resolve(HtmlCommand.Focus, { found: true });
  }
});

test("controls that remove themselves hand focus on", () => {
  for (const [message, name] of [
    [Msg.ClearPin(), "Rankings"],
    [Msg.ShowAll(), "Subagents"],
  ] as const) {
    const story = Story.start(Chart, report);
    story.send(message);
    expect(focused(story)).toBe(name);
    story.resolve(HtmlCommand.Focus, { found: true });
  }
});

test("dismissing the importer returns to its button only when focus was inside", () => {
  for (const refocus of [true, false]) {
    const story = Story.start(App, { report, prompt: "Collect local totals" });
    story.send(AppMsg.Toggle()).send(AppMsg.Dismiss({ refocus }));
    expect(focused(story)).toBe(refocus ? "Import CSV" : null);
    if (refocus) story.resolve(HtmlCommand.Focus, { found: true });
  }
});

test("copy feedback leaves focus and the import panel alone", () => {
  for (const result of [AppMsg.Copied(), AppMsg.CopyFailed()]) {
    const story = Story.start(App, { report, prompt: "Collect local totals" });
    story.send(result);
    expect(focused(story)).toBeNull();
    expect(story.model.open).toBe(false);
  }
});
