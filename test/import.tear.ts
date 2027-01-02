import { Result } from "effect";
import { assert, choice, expect, host, test } from "@anomaly/tear/mbt";
import { HtmlCommand } from "effect/ui/html";
import { Story } from "effect/ui/testing";
import { at } from "../src/at";
import { App, ClearFeedback, CopyPrompt, Msg, ReadFile } from "../src/app";
import { readCsv, type Report } from "../src/report";

const csv = (name: string) => "month,model,tokens\n2026-03," + name + ",15";
const sample: Report = {
  ...Result.getOrThrow(readCsv(csv("Sample"))),
  source: "sample",
  coverage: {},
  note: "",
};
const prompt = "Collect local totals";
const file = new File([csv("File")], "report.csv", { lastModified: 0 });

type Action = {
  op:
    | "toggle"
    | "reset"
    | "file"
    | "finish"
    | "fail"
    | "paste"
    | "invalid"
    | "oversize"
    | "copy"
    | "copied"
    | "denied"
    | "expire"
    | "sound"
    | "blocked"
    | "ready";
};
const open = () => Story.start(App, { report: sample, prompt });
// Whether the last action moved focus back to the importer's button.
const refocused = new WeakMap<ReturnType<typeof open>, boolean>();
function observe(s: ReturnType<typeof open>) {
  return {
    active: at(s.model.report.rows, 0)[1],
    open: s.model.open,
    error: s.model.error !== null,
    reads: s.pending.filter((p) => p.command.name === ReadFile.name).length,
    writes: s.pending.filter((p) => p.command.name === CopyPrompt.name).length,
    timers: s.pending.filter((p) => p.command.name === ClearFeedback.name).length,
    feedback: s.model.copy,
    sound: s.model.sound,
    needsGesture: s.model.needsGesture,
    refocused: refocused.get(s) ?? false,
  };
}
type Snapshot = ReturnType<typeof observe>;

// Interleave file reads, clipboard writes and the feedback timer with more clicks.
const viewer = host<ReturnType<typeof open>, Action, void, Snapshot>({
  open,
  observe,
  act(s, { op }) {
    switch (op) {
      case "sound":
        s.send(Msg.ToggleSound());
        break;
      case "blocked":
      case "ready":
        s.send(Msg.PlaybackChanged({ needsGesture: op === "blocked" }));
        break;
      case "toggle":
        s.send(Msg.Toggle());
        break;
      case "reset":
        s.send(Msg.Reset());
        break;
      case "file":
        s.send(Msg.Choose({ file })).keepPending(ReadFile);
        break;
      case "finish":
        s.resolve(ReadFile, Msg.Read({ text: csv("File") }));
        break;
      case "fail":
        s.resolve(ReadFile, Msg.Failed({ reason: "Read failed" }));
        break;
      case "paste":
        s.send(Msg.Read({ text: csv("Paste") }));
        break;
      case "invalid":
        s.send(Msg.Read({ text: "invalid" }));
        break;
      case "oversize":
        s.send(Msg.Rejected({ reason: "file-too-large" }));
        break;
      case "copy":
        s.send(Msg.Copy()).expectHas(CopyPrompt.make({ prompt })).keepPending(CopyPrompt);
        break;
      case "copied":
      case "denied":
        s.resolve(CopyPrompt, op === "copied" ? Msg.Copied() : Msg.CopyFailed()).keepPending(
          ClearFeedback,
        );
        break;
      case "expire":
        s.resolve(ClearFeedback, Msg.ClearCopy());
        break;
    }
    const focus = s.pending.some((p) => p.command.name === HtmlCommand.Focus.name);
    if (focus) s.resolve(HtmlCommand.Focus, { found: true });
    refocused.set(s, focus);
  },
});

type Previous = { before: Snapshot; op: Action["op"] };
export default test<Action, { last: Previous | null }, { viewer: typeof viewer }>({
  id: "import-precedence",
  maxSteps: 24,
  hosts: { viewer },
  state: () => ({ last: null }),
  choices({ snapshots: { viewer: s } }) {
    // File drops are also possible while the importer is closed.
    const ops: Action["op"][] = ["toggle", "copy", "file", "oversize", "sound"];
    ops.push(s.needsGesture ? "ready" : "blocked");
    if (s.active !== "Sample") ops.push("reset");
    if (s.open) ops.push("paste", "invalid");
    if (s.reads) ops.push("finish", "fail");
    if (s.writes) ops.push("copied", "denied");
    if (s.timers) ops.push("expire");
    return ops.map((op) => choice({ op }, op === "file" ? 3 : 1));
  },
  act({ state, snapshots, hosts }, a) {
    state.last = { before: snapshots.viewer, op: a.op };
    hosts.viewer.send(a);
  },
  check(ctx) {
    const {
      state: { last },
      snapshots: { viewer: s },
    } = ctx;
    if (!last) {
      assert(s.sound && !s.needsGesture, "sound starts enabled");
      return;
    }
    const { before, op } = last;
    if (op === "blocked" || op === "ready") {
      if (!before.sound) ctx.collect("late playback result while muted");
      expect(s, "the browser cannot override the user's mute setting").toEqual({
        ...before,
        needsGesture: before.sound && op === "blocked",
        refocused: false,
      });
      return;
    }
    if (op === "sound") {
      if (before.needsGesture) ctx.collect("click for sound");
      if (before.writes) ctx.collect("sound switch while copying");
      expect(s, "requesting playback never mutes the chart or interrupts pending work").toEqual({
        ...before,
        sound: before.needsGesture || !before.sound,
        refocused: false,
      });
      return;
    }
    expect(s.needsGesture, "only playback can clear the hint").toEqual(before.needsGesture);
    expect(s.sound, "imports and clipboard actions preserve mute").toEqual(before.sound);
    if (op === "copy" || op === "copied" || op === "denied" || op === "expire") {
      if (op === "copy" && s.active !== "Sample") ctx.collect("copy after import");
      if (op === "copy" && before.writes) ctx.collect("repeat while copying");
      if (op === "copy" && before.feedback === "failed") ctx.collect("retry after denial");
      if (before.reads) ctx.collect("clipboard during file read");
      expect(s, "only the latest copy owns feedback and never changes the import").toEqual({
        ...before,
        writes: op === "copy" ? 1 : 0,
        timers: op === "copied" || op === "denied" ? 1 : 0,
        feedback: op === "copied" ? "copied" : op === "denied" ? "failed" : "idle",
        refocused: false,
      });
      return;
    }
    if (before.reads) ctx.collect("pending read + " + op);
    expect([s.writes, s.timers, s.feedback], "import preserves clipboard state").toEqual([
      before.writes,
      before.timers,
      before.feedback,
    ]);
    expect(s.reads, "only the latest file can complete").toEqual(op === "file" ? 1 : 0);
    const errors = ["invalid", "oversize", "fail"].includes(op);
    expect(s.error, "surface import errors").toEqual(errors);
    if (errors) assert(s.open, "failed imports stay editable");
    const result =
      op === "finish" ? "File" : op === "paste" ? "Paste" : op === "reset" ? "Sample" : null;
    expect(s.active, "replace only on success or reset").toEqual(result ?? before.active);
    if (result) assert(!s.open, "close importer on success");
    // Closing or submitting removes the focused control. A drop on a closed importer does not.
    expect(s.refocused, "return focus to the import button").toEqual(
      op === "reset" || (before.open && (op === "toggle" || op === "paste" || op === "finish")),
    );
  },
});
