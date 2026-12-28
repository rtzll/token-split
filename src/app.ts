import { Effect, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html, HtmlCommand, HtmlFiles } from "effect/ui/html";
import { Chart } from "./chart";
import { maxBytes, readCsv, Report } from "./report";

const Model = Schema.Struct({
  report: Report,
  version: Schema.Int,
  open: Schema.Boolean,
  dragging: Schema.Boolean,
  copy: Schema.Literals(["idle", "copied", "manual"]),
  error: Schema.NullOr(Schema.String),
});
const FileSchema = Schema.instanceOf(File);
export const Msg = UiSchema.TaggedEnum({
  Toggle: {},
  Reset: {},
  Copy: {},
  Copied: {},
  ManualCopy: {},
  ClearCopy: {},
  CloseCopy: {},
  Choose: { file: FileSchema },
  Drag: { active: Schema.Boolean },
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
const promptRef = Html.ref("Setup instructions", "textarea");
const copyRef = Html.ref("Copy prompt", "button");
const importRef = Html.ref("Import CSV", "button");
// Return focus to a panel's button when the focused control is about to go.
const focusButton = (ref: typeof copyRef) => HtmlCommand.focus(ref, () => Component.noop);
const onEscape =
  (message: typeof Msg.Type | false) =>
  ({ key, composing }: { key: string; composing: boolean }) =>
    key === "Escape" && !composing && message ? message : undefined;
export const CopyPrompt = Command.make(
  "Copy setup prompt",
  { args: { prompt: Schema.String }, mode: "switch" },
  ({ prompt }) =>
    Effect.tryPromise(() => navigator.clipboard.writeText(prompt)).pipe(
      Effect.match({ onSuccess: () => Msg.Copied(), onFailure: () => Msg.ManualCopy() }),
    ),
);
const ClearFeedback = Command.make("Clear copy feedback", { args: {}, mode: "switch" }, () =>
  Effect.sleep("2 seconds").pipe(Effect.as(Msg.ClearCopy())),
);

function importer(h: Html.H<typeof Msg.Type>, s: typeof Model.Type, prompt: string) {
  const imported = s.report.source === "import";
  const personal = s.report.source === "personal";
  const copied = s.copy === "copied";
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
        .id("copy-prompt")
        .ref(copyRef)
        .class(copied && "copied")
        .attrs({
          title: "Copy setup instructions for your coding agent. No usage data is included.",
          "aria-live": "polite",
        })
        .on("click", Msg.Copy())
        .on("keydown", onEscape(s.copy === "manual" && Msg.CloseCopy()), { preventDefault: true })
        .children(h.i.attr("aria-hidden", "true"), copied ? "Copied" : "Copy prompt"),
      imported && h.button.id("reset").on("click", Msg.Reset()).children("Clear data"),
      !personal &&
        h.button
          .id("import")
          .ref(importRef)
          .attr("aria-expanded", s.open ? "true" : "false")
          .on("click", Msg.Toggle())
          .on("keydown", onEscape(s.open && Msg.Toggle()), { preventDefault: true })
          .children(s.open ? "Cancel" : imported ? "Replace CSV" : "Import CSV"),
    ),
    s.copy === "manual" &&
      h.section
        .class("manual-copy")
        .on("keydown", onEscape(Msg.CloseCopy()), { preventDefault: true })
        .children(
          h.div
            .class("panel-top")
            .children(
              h.p
                .attr("role", "status")
                .children("Copy this text and paste it into your coding agent."),
              h.button.on("click", Msg.CloseCopy()).children("Close"),
            ),
          h.textarea
            .ref(promptRef)
            .class("prompt")
            .attrs({ readonly: "", rows: "4", "aria-label": "Setup prompt" })
            .value(prompt),
        ),
    s.open &&
      h.section
        .id("import-panel")
        .attr("aria-label", "Import monthly totals")
        .on("keydown", onEscape(Msg.Toggle()), { preventDefault: true })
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
              h.div.class("file-actions").children(
                h.label.class("file-button").children(
                  h.input
                    .attrs({ type: "file", accept: ".csv,text/csv" })
                    .value("")
                    .on("change", ({ files }) =>
                      files[0] ? Msg.Choose({ file: files[0] }) : undefined,
                    ),
                  "Choose CSV",
                ),
                h.button.attr("type", "submit").children("Show chart"),
              ),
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
    dragging: false,
    error: null,
    copy: "idle",
  }),
  update: {
    Copy: ($) =>
      $.run(Command.interrupt(ClearFeedback), CopyPrompt.make({ prompt: $.props.prompt })),
    Copied: ($) => $.evolve({ copy: "copied" }).run(ClearFeedback.make({})),
    ManualCopy: ($) =>
      $.evolve({ copy: "manual" }).run(
        HtmlCommand.focus(promptRef, () => Component.noop),
        HtmlCommand.select(promptRef, () => Component.noop),
      ),
    ClearCopy: ($) => $.evolve({ copy: "idle" }),
    CloseCopy: ($) => $.evolve({ copy: "idle" }).run(focusButton(copyRef)),
    Toggle: ($) => {
      const next = $.evolve({ open: !$.model.open, error: null }).run(Command.interrupt(ReadFile));
      return $.model.open ? next.run(focusButton(importRef)) : next;
    },
    Reset: ($) =>
      $.evolve({
        report: $.props.report,
        version: $.model.version + 1,
        open: false,
        error: null,
      }).run(Command.interrupt(ReadFile), focusButton(importRef)),
    Drag: ($, { active }) => $.evolve({ dragging: active }),
    Choose: ($, { file }) =>
      file.size > maxBytes
        ? $.evolve({ open: true, error: "Use a monthly summary under 2 MB." }).run(
            Command.interrupt(ReadFile),
          )
        : $.evolve({ error: null }).run(ReadFile.make({ file })),
    Read: ($, { text }) => {
      // A paste supersedes an in-flight file even if the pasted CSV is invalid.
      try {
        const report: Report = {
          ...readCsv(text),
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
        return $.model.open ? next.run(focusButton(importRef)) : next;
      } catch (error) {
        return $.evolve({
          open: true,
          error: error instanceof Error ? error.message : "Check the format of your CSV.",
        }).run(Command.interrupt(ReadFile));
      }
    },
    Failed: ($, { reason }) =>
      $.evolve({ open: true, error: reason }).run(Command.interrupt(ReadFile)),
  },
  view: (h, s) => {
    const personal = s.report.source === "personal";
    const main = personal
      ? h.main
      : h.main
          .dropTarget({ accepts: ["Files"], dropEffect: "copy" })
          .on("dragenter", Msg.Drag({ active: true }))
          .on("dragleave", Msg.Drag({ active: false }))
          .on("drop", ({ files }) =>
            files.length === 1 && /\.csv$/i.test(files[0].name)
              ? Msg.Choose({ file: files[0] })
              : Msg.Failed({ reason: "Drop one CSV file at a time." }),
          );
    return main.children(
      h.div
        .class("stage")
        .children(
          importer(h, s, h.props.prompt),
          Chart(h, { key: String(s.version), props: s.report }),
          !personal &&
            h.footer.children(
              h.span("Drop a CSV anywhere. Your data stays in this tab."),
              h.a
                .attr("href", "https://github.com/rtzll/token-split")
                .attrs({ target: "_blank", rel: "noopener noreferrer" })
                .children("GitHub ↗"),
            ),
        ),
      s.dragging &&
        h.div
          .class("drop-hint")
          .attr("role", "status")
          .children(h.strong("Drop your CSV here"), h.span("Monthly totals stay in this tab.")),
    );
  },
});
