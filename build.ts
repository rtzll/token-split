import { Result } from "effect";
import { createHash } from "node:crypto";
import { readCsv, type Report } from "./src/report";

const [mode, csv, ...extra] = Bun.argv.slice(2);
if (
  !mode ||
  !["personal", "demo", "share", "site"].includes(mode) ||
  (mode !== "personal" && csv) ||
  extra.length
) {
  throw new Error("Choose personal, demo, share or site. Only personal accepts a CSV path.");
}
const personal = mode === "personal";
const source = Bun.file(personal ? csv || ".local/usage.csv" : "test/sample.csv");
const target = personal
  ? "index.html"
  : mode === "site"
    ? "dist/index.html"
    : mode === "share"
      ? "share/token-split.html"
      : ".local/demo.html";
if (!(await source.exists()))
  throw new Error("Provide your monthly CSV with just build path/to/report.csv");
const report: Report = {
  ...Result.getOrThrow(readCsv(await source.text())),
  source: personal ? "personal" : "sample",
  note: personal
    ? "Local personal records · Snapshot " +
      new Date(source.lastModified).toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZoneName: "short",
      })
    : "Fictional usage with real model names. The late DeepSeek surge was inspired by OpenCode Data.",
  coverage: {},
};

// Use the same static prompt in the viewer and GitHub's copyable code block.
const readme = await Bun.file("README.md").text();
const prompt = readme.match(/^```text\r?\n([\s\S]+?)\r?\n```\r?$/m)?.[1];
if (!prompt) throw new Error("Missing the agent prompt in README.md.");
const result = await Bun.build({
  entrypoints: ["src/main.ts"],
  target: "browser",
  format: "iife",
  minify: true,
  conditions: ["production"],
  env: "disable",
  define: { __AGENT_PROMPT__: JSON.stringify(prompt) },
});
const [bundle] = result.outputs;
if (!result.success || !bundle || result.outputs.length !== 1)
  throw new AggregateError(result.logs, "Failed to bundle the offline viewer.");
const license = await Bun.file("node_modules/effect/LICENSE").text();
const ruido = await Bun.file("node_modules/@anaarsonist/ruido/LICENSE").text();
const js = (`/*! Effect\n${license}*/\n/*! Ruido\n${ruido}*/\n` + (await bundle.text())).replace(
  /<\/script/gi,
  "<\\/script",
);
const parts: Record<string, string> = {
  SITE: mode === "site" ? await Bun.file("src/site.html").text() : "",
  HASH: createHash("sha256").update(js).digest("base64"),
  ICON:
    "data:image/svg+xml;base64," +
    Buffer.from(await Bun.file("src/favicon.svg").text()).toString("base64"),
  CSS: await Bun.file("src/style.css").text(),
  DATA: JSON.stringify(report).replaceAll("<", "\\u003c"),
  JS: js,
};
const html = (await Bun.file("src/page.html").text()).replace(
  /\/\*(SITE|HASH|ICON|CSS|DATA|JS)\*\//g,
  (_, name: string) => {
    const part = parts[name];
    if (part === undefined) throw new Error(`Missing template part: ${name}`);
    return part;
  },
);
if (mode === "site") {
  await Bun.write("dist/social.png", Bun.file("docs/social.png"));
  await Bun.write("dist/favicon.svg", Bun.file("src/favicon.svg"));
}
await Bun.write(target, html);
console.log(`${target}  ·  ${report.source}  ·  ${report.rows.length} monthly model totals`);
