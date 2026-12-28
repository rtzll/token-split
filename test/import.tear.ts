import { Result } from "effect";
import { assert, choice, expect, host, test } from "@anomaly/tear/mbt";
import { HtmlCommand } from "effect/ui/html";
import { Story } from "effect/ui/testing";
import { App, CopyPrompt, Msg, ReadFile } from "../src/app";
import { maxBytes, readCsv, type Report } from "../src/report";

const csv = (name: string) => "month,model,tokens\n2026-03," + name + ",15";
const sample: Report = { ...Result.getOrThrow(readCsv(csv("Sample"))), source: "sample", coverage: {}, note: "" };
const prompt = "Collect local totals";
const file = new File([csv("File")], "report.csv", { lastModified: 0 });
const large = new File([new Uint8Array(maxBytes + 1)], "large.csv", { lastModified: 0 });

type Action = {
  op: "toggle" | "reset" | "file" | "finish" | "fail" | "paste" | "invalid" | "oversize" | "copy";
};
const open = () => Story.start(App, { report: sample, prompt });
// Whether the last action moved focus back to the importer's button.
const refocused = new WeakMap<ReturnType<typeof open>, boolean>();
function observe(s: ReturnType<typeof open>) {
  return {
    active: s.model.report.rows[0][1],
    open: s.model.open,
    error: s.model.error !== null,
    reads: s.pending.filter((p) => p.command.name === ReadFile.name).length,
    refocused: refocused.get(s) ?? false,
  };
}
type Snapshot = ReturnType<typeof observe>;

// Leave reads in flight so Tear can interleave the next user action before completion.
const viewer = host<ReturnType<typeof open>, Action, void, Snapshot>({
  open,
  observe,
  act(s, { op }) {
    switch (op) {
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
        s.send(Msg.Choose({ file: large }));
        break;
      case "copy":
        s.send(Msg.Copy()).expectHas(CopyPrompt.make({ prompt })).keepPending(CopyPrompt);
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
    const ops: Action["op"][] = ["toggle", "copy", "file", "oversize"];
    if (s.active !== "Sample") ops.push("reset");
    if (s.open) ops.push("paste", "invalid");
    if (s.reads) ops.push("finish", "fail");
    return ops.map((op) => choice({ op }, op === "file" ? 3 : 1));
  },
  act({ state, snapshots, hosts }, a) {
    state.last = { before: snapshots.viewer, op: a.op };
    hosts.viewer.send(a);
  },
  check({ state: { last }, snapshots: { viewer: s }, collect }) {
    if (!last) return;
    const { before, op } = last;
    if (before.reads && op !== "copy") collect("pending read + " + op);
    if (op === "copy") {
      if (s.active !== "Sample") collect("copy after import");
      expect(s, "copy preserves import state").toEqual({ ...before, refocused: false });
      return;
    }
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
