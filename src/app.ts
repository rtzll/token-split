import { ByteSize, Effect, Result, Schema } from "effect";
import { Command, Component, Mount, UiSchema, type View } from "effect/ui";
import { Html, HtmlCommand, HtmlFiles } from "effect/ui/html";
import { Dismissal, FileDrop, type FileDropRejectReason } from "effect/ui/kit";
import { Chart } from "./chart";
import { at } from "./at";
import { PageAudio, Playback } from "./audio";
import { maxBytes, readCsv, Report } from "./report";

const Model = Schema.Struct({
  report: Report,
  version: Schema.Int,
  open: Schema.Boolean,
  sound: Schema.Boolean,
  needsGesture: Schema.Boolean,
  copy: Schema.Literals(["idle", "copied", "failed"]),
  error: Schema.NullOr(Schema.String),
});
const FileSchema = Schema.instanceOf(File);
export const Msg = UiSchema.TaggedEnum({
  Toggle: {},
  ToggleSound: {},
  PlaybackChanged: { needsGesture: Schema.Boolean },
  Reset: {},
  Copy: {},
  Copied: {},
  CopyFailed: {},
  ClearCopy: {},
  Dismiss: { refocus: Schema.Boolean },
  Choose: { file: FileSchema },
  Rejected: { reason: Schema.Literals(["too-many-files", "invalid-type", "file-too-large"]) },
  Read: { text: Schema.String },
  Failed: { reason: Schema.String },
});
export const ReadFile = Command.make(
  "Read monthly totals",
  { args: { file: FileSchema }, mode: "switch" },
  ({ file }) =>
    HtmlFiles.readAsText(file).pipe(
      Effect.match({
        onSuccess: (text) => Msg.Read({ text }),
        onFailure: () =>
          Msg.Failed({ reason: "Could not read the file. Try pasting the rows instead." }),
      }),
    ),
);
const importRef = Html.ref("Import CSV", "button");
const focusImport = () => HtmlCommand.focus(importRef, () => Component.noop);
const dismissal = Dismissal.TrackDismissal({ reasons: ["escape-key"] }).pipe(
  Mount.map(() => Msg.Dismiss({ refocus: !!document.activeElement?.closest("#import-panel") })),
);
const rejections: Record<FileDropRejectReason, string> = {
  "too-many-files": "Drop one CSV file at a time.",
  "invalid-type": "Choose a .csv file.",
  "file-too-large": "Use a monthly summary under 2 MB.",
};
async function copyPrompt(prompt: string, signal: AbortSignal) {
  try {
    await navigator.clipboard.writeText(prompt);
    return;
  } catch {
    signal.throwIfAborted();
  }
  // Some offline viewers only support copying a selection during a click.
  const field = document.createElement("textarea");
  field.value = prompt;
  field.readOnly = true;
  field.style.cssText = "position:fixed;inset:0 auto auto 0;opacity:0;pointer-events:none";
  const focus = document.activeElement;
  document.body.append(field);
  try {
    field.focus({ preventScroll: true });
    field.select();
    if (document.activeElement !== field || !document.execCommand("copy")) {
      throw new Error("Clipboard unavailable");
    }
  } finally {
    field.remove();
    if (focus instanceof HTMLElement) focus.focus({ preventScroll: true });
  }
}
export const CopyPrompt = Command.make(
  "Copy setup prompt",
  { args: { prompt: Schema.String }, mode: "switch" },
  ({ prompt }) =>
    Effect.tryPromise({
      try: (signal) => copyPrompt(prompt, signal),
      catch: () => Msg.CopyFailed(),
    }).pipe(Effect.match({ onSuccess: () => Msg.Copied(), onFailure: (failed) => failed })),
);
export const ClearFeedback = Command.make("Clear copy feedback", { args: {}, mode: "switch" }, () =>
  Effect.sleep("1200 millis").pipe(Effect.as(Msg.ClearCopy())),
);

function importer(
  h: Html.H<typeof Msg.Type>,
  s: typeof Model.Type,
  prompt: string,
  picker: View.Children<typeof Msg.Type, never>[number],
) {
  const imported = s.report.source === "import";
  const personal = s.report.source === "personal";
  const playing = s.sound && !s.needsGesture;
  return h.div.class("importer").children(
    h.div.class("source-bar").children(
      h.span
        .attr("role", "status")
        .children(
          personal
            ? "Personal · local only"
            : imported
              ? "Your CSV · local only"
              : "Fictional data",
        ),
      h.button
        .id("sound")
        .onMount(
          Playback().pipe(Mount.map((needsGesture) => Msg.PlaybackChanged({ needsGesture }))),
        )
        .class(s.needsGesture && "blocked")
        .attrs({
          "aria-label": s.needsGesture ? "Click for sound" : "Chart sounds",
          "aria-pressed": playing ? "true" : "false",
          title: s.needsGesture ? "Click for sound" : `Turn ${playing ? "off" : "on"} chart sounds`,
        })
        .on("click", Msg.ToggleSound())
        .children(
          h.svg
            .attrs({
              "aria-hidden": "true",
              width: "17",
              height: "17",
              viewBox: "0 0 24 24",
              fill: "none",
              stroke: "currentColor",
              "stroke-width": "2",
              "stroke-linecap": "round",
              "stroke-linejoin": "round",
            })
            .children(
              h.path.attr("d", "M11 4 5 9H2v6h3l6 5Z"),
              h.path.attr("d", playing ? "M15 8q4 4 0 8m3-11q7 7 0 14" : "m16 10 5 5m0-5-5 5"),
            ),
          h.b(s.needsGesture ? "Click for sound" : "Sound"),
        ),
      h.button
        .id("copy-prompt")
        .class(s.copy !== "idle" && s.copy)
        .attrs({
          "aria-label":
            s.copy === "failed"
              ? "Copy prompt failed. Try again."
              : s.copy === "copied"
                ? "Copy prompt, copied"
                : "Copy prompt",
        })
        .on("click", Msg.Copy())
        .children(h.i.attr("aria-hidden", "true"), "Copy prompt"),
      imported && h.button.id("reset").on("click", Msg.Reset()).children("Clear data"),
      !personal &&
        h.button
          .id("import")
          .ref(importRef)
          .attr("aria-expanded", s.open ? "true" : "false")
          .on("click", Msg.Toggle())
          .children(s.open ? "Cancel" : imported ? "Replace CSV" : "Import CSV"),
    ),
    s.open &&
      h.section
        .id("import-panel")
        .attr("aria-label", "Import monthly totals")
        .onMount(dismissal)
        .children(
          h.h2("Use your own totals"),
          h.p("Drop or choose a CSV, or paste one row per month and model."),
          h.form
            .on("submit", ({ fields }) => Msg.Read({ text: fields.csv ?? "" }))
            .children(
              h.textarea.attrs({
                name: "csv",
                rows: "4",
                "aria-label": "Monthly CSV",
                autocomplete: "off",
                spellcheck: "false",
                placeholder: "month,model,tokens\n2026-01,GPT-5,24000\n2026-02,GPT-5,51000",
              }),
              h.div
                .class("file-actions")
                .children(picker, h.button.attr("type", "submit").children("Show chart")),
              s.error
                ? h.p.attr("role", "alert").children(s.error)
                : h.p("Your totals stay in this tab. Reload to clear them."),
            ),
          h.details(
            h.summary("How do I get my totals?"),
            h.p(
              "Paste this prompt into your coding agent. It will follow the setup guide to create your chart locally.",
            ),
            h.p.class("prompt").children(prompt),
          ),
        ),
  );
}

export const App = Html.component({
  name: "Token Split",
  props: Schema.Struct({ report: Report, prompt: Schema.String }),
  model: Model,
  message: Msg,
}).make({
  init: ({ props }) => ({
    report: props.report,
    version: 0,
    open: false,
    sound: true,
    needsGesture: false,
    error: null,
    copy: "idle",
  }),
  update: {
    // While blocked the click asks the browser to resume. Keep the preference
    // on and wait for the playback mount to confirm success.
    ToggleSound: ($) => ($.model.needsGesture ? $.model : $.evolve({ sound: !$.model.sound })),
    PlaybackChanged: ($, { needsGesture }) =>
      $.evolve({ needsGesture: $.model.sound && needsGesture }),
    Copy: ($) =>
      $.evolve({ copy: "idle" }).run(
        Command.interrupt(ClearFeedback),
        CopyPrompt.make({ prompt: $.props.prompt }),
      ),
    Copied: ($) => $.evolve({ copy: "copied" }).run(ClearFeedback.make({})),
    CopyFailed: ($) => $.evolve({ copy: "failed" }).run(ClearFeedback.make({})),
    ClearCopy: ($) => $.evolve({ copy: "idle" }),
    Toggle: ($) => {
      const next = $.evolve({ open: !$.model.open, error: null }).run(Command.interrupt(ReadFile));
      return $.model.open ? next.run(focusImport()) : next;
    },
    Reset: ($) =>
      $.evolve({
        report: $.props.report,
        version: $.model.version + 1,
        open: false,
        error: null,
      }).run(Command.interrupt(ReadFile), focusImport()),
    Choose: ($, { file }) => $.evolve({ error: null }).run(ReadFile.make({ file })),
    Rejected: ($, { reason }) =>
      $.evolve({ open: true, error: rejections[reason] }).run(Command.interrupt(ReadFile)),
    Dismiss: ($, { refocus }) => {
      const next = $.evolve({ open: false, error: null }).run(Command.interrupt(ReadFile));
      return refocus ? next.run(focusImport()) : next;
    },
    Read: ($, { text }) => {
      // A paste supersedes an in-flight file even if the pasted CSV is invalid.
      const parsed = readCsv(text);
      if (Result.isFailure(parsed))
        return $.evolve({ open: true, error: parsed.failure.message }).run(
          Command.interrupt(ReadFile),
        );
      const report: Report = {
        ...parsed.success,
        source: "import",
        note: "Monthly totals from your CSV.",
        coverage: {},
      };
      const next = $.evolve({
        report,
        version: $.model.version + 1,
        open: false,
        error: null,
      }).run(Command.interrupt(ReadFile));
      // A file dropped on a closed importer leaves focus where it was.
      return $.model.open ? next.run(focusImport()) : next;
    },
    Failed: ($, { reason }) =>
      $.evolve({ open: true, error: reason }).run(Command.interrupt(ReadFile)),
  },
  view: (h, s) =>
    FileDrop(h, {
      props: {
        accept: [".csv"],
        maxSize: ByteSize.bytes(maxBytes),
        disabled: s.report.source === "personal",
      },
      onEmit: {
        Picked: ({ files }) => Msg.Choose({ file: at(files, 0) }),
        Rejected: ({ reason }) => Msg.Rejected({ reason }),
      },
      view: (drop) =>
        drop.root(h.main).children(
          h.div
            .class("stage")
            .onMount(
              PageAudio({
                enabled: s.sound,
                copied: s.copy === "copied",
                open: s.open,
                imported: s.report.source === "import",
                version: s.version,
              }),
            )
            .children(
              importer(
                h,
                s,
                h.props.prompt,
                drop.trigger(h.button).class("file-button").children("Choose CSV"),
              ),
              Chart(h, { key: String(s.version), props: s.report }),
              s.report.source !== "personal" &&
                h.footer.children(
                  h.span("Drop a CSV anywhere. Your data stays in this tab."),
                  h.a
                    .attr("href", "https://github.com/rtzll/token-split")
                    .attrs({ target: "_blank", rel: "noopener noreferrer" })
                    .children("GitHub ↗"),
                ),
            ),
          drop.dragOver &&
            h.div
              .class("drop-hint")
              .attr("role", "status")
              .children(h.strong("Drop your CSV here"), h.span("Monthly totals stay in this tab.")),
        ),
    }),
});
