import { Result } from "effect";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readdirSync } from "node:fs";
import { decodeReport, readCsv } from "./src/report";

// Review any replacement sample and artwork explicitly before releasing them.
const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const sample = Bun.file("test/sample.csv");
assert.equal(
  hash(await sample.bytes()),
  "3ea62b01f9a5910e14f842591245855671f03a13c6078989b1fda3678ea073cf",
);
assert.equal(
  hash(await Bun.file("dist/social.png").bytes()),
  "2031c2d191ddba32730d1cd57d68f0aec95f4b4463c6b06e50eecf2a2c18d801",
);
assert.equal(await Bun.file("dist/favicon.svg").text(), await Bun.file("src/favicon.svg").text());
const assets = ["favicon.svg", "index.html", "social.png"];
assert(lstatSync("dist").isDirectory());
assert.deepEqual(readdirSync("dist").sort(), assets);
for (const name of assets) assert(lstatSync("dist/" + name).isFile());

const expected = Result.getOrThrow(readCsv(await sample.text()));
const site = await Bun.file("dist/index.html").text();
const offline = await Bun.file("share/token-split.html").text();
const metadata = await Bun.file("src/site.html").text();
assert(
  site.includes(metadata) && site.replace(metadata, "") === offline,
  "Unexpected site content",
);
const payload = offline.match(/<script type="application\/json" id="usage">(.+?)<\/script>/)?.[1];
assert(payload, "Missing sample report");
const report = decodeReport(payload);
assert(report.source === "sample" && Object.keys(report.coverage).length === 0);
assert(
  report.detailed === expected.detailed &&
    JSON.stringify(report.rows) === JSON.stringify(expected.rows),
  "Refusing to release a report that differs from the fictional CSV",
);
assert(
  !/(?:\/Users\/|\/home\/|file:\/\/|[A-Z]:\\\\Users\\\\)/i.test(site),
  "Local path in the viewer",
);
console.log("Verified fictional usage, offline viewer and three public assets.");
