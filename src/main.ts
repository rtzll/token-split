import { Effect, Layer } from "effect";
import { BrowserHost } from "effect/ui/html";
import { App } from "./app";
import type { Report } from "./report";

// Only the static README instructions are ever passed to the clipboard.
declare const __AGENT_PROMPT__: string;
const report: Report = JSON.parse(document.getElementById("usage")!.textContent!);
BrowserHost.mount(App, { report, prompt: __AGENT_PROMPT__ }, document.getElementById("root")!).pipe(
  Layer.launch,
  Effect.runFork,
);
