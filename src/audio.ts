import { isEnabled, play, setEnabled, setVolume, unlock, type Handle } from "@anaarsonist/ruido";
import { Effect, Queue, Schema, Stream } from "effect";
import { Component, Mount } from "effect/ui";
import { same, State } from "./model";
import { degree, sounds } from "./sounds";
import { at } from "./at";
import type { Summary } from "./usage";

// The sound button survives chart replacements. During startup keep only the
// current note: Ruido would otherwise queue a resume per hover.
const firstHover = new WeakMap<Document, (note: () => void) => void>();

function watchPlayback(button: HTMLButtonElement, notify: (needsGesture: boolean) => void) {
  const doc = button.ownerDocument;
  const controller = new AbortController();
  const { signal } = controller;
  let prompted = false;
  let attempt = 0;
  let pendingNote: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout>;
  const dispose = () => {
    controller.abort();
    clearTimeout(timer);
    pendingNote = undefined;
    firstHover.delete(doc);
  };
  const start = async () => {
    const current = ++attempt;
    clearTimeout(timer);
    const prompt = () => {
      if (!prompted) {
        prompted = true;
        notify(true);
      }
    };
    // A blocked resume can stay pending until a gesture. Don't wait for the
    // full unlock timeout before telling the reader what to do.
    const ready = unlock();
    timer = setTimeout(prompt, 150);
    const ok = await ready.catch(() => false);
    if (signal.aborted || current !== attempt) return;
    clearTimeout(timer);
    const note = pendingNote;
    pendingNote = undefined;
    if (!ok) return prompt();
    dispose();
    if (prompted) notify(false);
    if (isEnabled()) note?.();
  };
  const activate = (event: Event) => {
    const explicit = button.contains(event.target as Node);
    if (explicit && event.type === "keydown") return; // Enter/Space will click.
    if (explicit && !prompted) return dispose(); // Ordinary mute.
    // Never replay an earlier hover when a click or key unlocks playback.
    pendingNote = explicit ? () => play(sounds.on) : undefined;
    void start();
  };
  firstHover.set(doc, (note) => {
    if (!prompted && attempt <= 1) pendingNote = note;
    if (attempt) return;
    doc.addEventListener("click", activate, { capture: true, signal });
    doc.addEventListener("keydown", activate, { capture: true, signal });
    void start();
  });
  return dispose;
}

export const Playback = Mount.makeStream("Check hover audio", {}, (button: HTMLButtonElement) =>
  Stream.callback<boolean>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => watchPlayback(button, (blocked) => Queue.offerUnsafe(queue, blocked))),
      (dispose) => Effect.sync(dispose),
    ),
  ),
);

// The page owns the volume and mute switch across chart replacements.
// Creating the first audio context is left to the user's first interaction.
export const PageAudio = Mount.make(
  "Chart sound settings",
  {
    args: {
      enabled: Schema.Boolean,
      copied: Schema.Boolean,
      open: Schema.Boolean,
      imported: Schema.Boolean,
      version: Schema.Int,
    },
  },
  (node: HTMLElement, initial, changes) =>
    Effect.gen(function* () {
      const doc = node.ownerDocument;
      let prev = initial;
      const sync = () => setEnabled(prev.enabled && !doc.hidden);
      setVolume(0.62);
      sync();
      doc.addEventListener("visibilitychange", sync);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          doc.removeEventListener("visibilitychange", sync);
          setEnabled(false);
        }),
      );
      yield* Stream.runForEach(changes, (next) =>
        Effect.sync(() => {
          const old = prev;
          prev = next;
          if (next.enabled !== old.enabled) {
            sync();
            if (next.enabled) play(sounds.on);
          }
          if (next.copied && !old.copied) play(sounds.copy);
          if (next.version !== old.version) {
            play(next.imported ? sounds.imported : sounds.close, { volume: 0.64 });
          } else if (next.open !== old.open) {
            play(next.open ? sounds.open : sounds.close, { volume: 0.72 });
          }
        }),
      );
      return Component.noop;
    }),
);

// Leave frame time, opacities and layout out of the mount's input. Only
// changes in what the reader is exploring should trigger another note.
const ChartAudio = Mount.make(
  "Play chart interactions",
  {
    args: {
      mode: State.fields.mode,
      hover: State.fields.hover,
      pinned: State.fields.pinned,
      withinMonth: State.fields.withinMonth,
      expanded: Schema.Boolean,
      reduced: Schema.Boolean,
      filters: State.fields.filters,
      pitch: Schema.Finite,
      pan: Schema.Finite,
      model: Schema.Int,
    },
  },
  (node: HTMLElement, initial, changes) =>
    Effect.gen(function* () {
      let prev = initial;
      let roll: Handle | undefined;
      let model: Handle | undefined;
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          roll?.stop();
          model?.stop();
        }),
      );
      yield* Stream.runForEach(changes, (next) =>
        Effect.sync(() => {
          const old = prev;
          prev = next;
          if (!isEnabled()) return;
          const { pitch, pan } = next;
          const entered = !same(old.hover, next.hover);
          const pinned = !same(old.pinned, next.pinned) || old.withinMonth !== next.withinMonth;
          const filtered =
            old.filters.year !== next.filters.year ||
            old.filters.metric !== next.filters.metric ||
            old.filters.subagents !== next.filters.subagents;
          if (entered || next.model !== old.model || pinned || filtered) model?.stop();
          if (old.mode !== next.mode) {
            roll?.stop();
            const grouping = next.mode === "provider";
            roll = next.reduced
              ? play(sounds.toggle, { pitch: grouping ? 4 : -3 })
              : play(grouping ? sounds.group : sounds.spread);
          } else if (filtered) {
            play(sounds.toggle, { volume: 0.64, pitch: next.filters.subagents ? 5 : 0 });
          } else if (pinned) {
            if (next.pinned && (old.withinMonth === null || next.withinMonth !== null)) {
              play(sounds.pin, { pitch, pan });
            } else play(sounds.close, { volume: 0.7 });
          } else if (next.expanded !== old.expanded) {
            play(next.expanded ? sounds.open : sounds.close, { volume: 0.72 });
          } else if (next.hover) {
            const { mode } = next.hover;
            const note = () => {
              if (!node.isConnected || prev !== next) return;
              if (entered) play(sounds[mode], { pitch, pan });
              // A quick sweep cancels a pending note before the thin band sounds.
              if (next.model >= 0 && (entered || next.model !== old.model)) {
                model = play(sounds.model, {
                  pitch: degree(1 - next.model / 8),
                  pan,
                  delay: 0.075,
                });
              }
            };
            const check = firstHover.get(node.ownerDocument);
            if (check) check(note);
            else note();
          }
        }),
      );
      return Component.noop;
    }),
);

export function chartAudio(s: State, data: Summary) {
  const { mode, hover, pinned, withinMonth, expanded, reduced, filters } = s;
  const active =
    hover ?? (withinMonth === null ? pinned : { mode: "provider", index: withinMonth });
  const month = active?.mode === "month";
  const values = month
    ? data.monthTotals
    : pinned?.mode === "month"
      ? at(data.counts, pinned.index)
      : data.groups.map((g) => g.count);
  const index = active?.index ?? 0;
  const pitch = degree((values[index] ?? 0) / Math.max(1, ...values));
  const pan = values.length > 1 ? 0.68 * (index / (values.length - 1) - 0.5) : 0;
  const model =
    hover?.mode === "provider" && s.pointed
      ? at(data.groups, index).models.findIndex((m) => m.name === s.pointed)
      : -1;
  return ChartAudio({
    mode,
    hover,
    pinned,
    withinMonth,
    expanded,
    reduced,
    filters,
    pitch,
    pan,
    model,
  });
}
