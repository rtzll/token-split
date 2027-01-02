import { Result } from "effect";
import { expect, test } from "bun:test";
import { at } from "../src/at";
import { readCsv } from "../src/report";
import { summarize } from "../src/usage";

const header = "month,model,tokens\n";
const detailed =
  "scope,month,model,total_tokens,without_cache_reads,input_excluding_cache_reads,cache_reads,output_including_reasoning\n";

test("the fictional demo has a late model surge and a different annual provider winner", async () => {
  const { rows, detailed } = Result.getOrThrow(
    readCsv(await Bun.file(import.meta.dir + "/sample.csv").text()),
  );
  expect(detailed).toBe(true);
  for (const year of ["2025", "2026"]) {
    const data = summarize(rows, year, "all", true);
    expect(data.monthTotals.every((n) => n > 0)).toBe(true);
    expect(data.groups).toHaveLength(5);
    expect(summarize(rows, year, "all", false).total).toBeLessThan(data.total);
  }
  const data = summarize(rows, "2026", "all", true);
  expect(data.total).toBe(42_000_000_000);
  expect(at(data.groups, 0).name).toBe("OpenAI");
  expect(at(data.annual, 0).name).toBe("DeepSeek V4.1 Flash");
  expect(
    [10, 11].map((i) =>
      Math.round((100 * at(at(data.monthly, i), 0).count) / at(data.monthTotals, i)),
    ),
  ).toEqual([71, 73]);
});

test("totals-only CSV handles BOM, reordered columns, quoted names and line endings", () => {
  const report = Result.getOrThrow(
    readCsv(
      '\uFEFFmodel,total_tokens,month\r\n"GPT-X, ""Beta""",250,2026-02\r\nClaude Demo,40,2025-12\r\n',
    ),
  );
  expect(report.detailed).toBe(false);
  expect(report.rows[0]).toEqual(["2026-02", 'GPT-X, "Beta"', [250, 0, 0], [250, 0, 0]]);
  expect(summarize(report.rows, "2026", "all", true).total).toBe(250);
});

test("detailed counts keep alternatives separate and support delegated-only rows", () => {
  const report = Result.getOrThrow(
    readCsv(
      detailed +
        "main,2026-03,GPT-X,25,5,4,20,1\n" +
        "with_delegated,2026-03,GPT-X,30,7,5,23,2\n" +
        "with_delegated,2026-03,Claude Y,20,5,4,15,1",
    ),
  );
  expect(report.detailed).toBe(true);
  expect(summarize(report.rows, "2026", "all", false).total).toBe(25);
  expect(summarize(report.rows, "2026", "all", true).total).toBe(50);
  expect(summarize(report.rows, "2026", "uncached", true).total).toBe(12);
  expect(summarize(report.rows, "2026", "output", true).total).toBe(3);
});

test("fail visibly rather than charting ambiguous or malformed totals", () => {
  for (const sample of [
    "",
    header,
    "month,model,tokens,prompt\n2026-01,X,5,text",
    header + "2026-00,X,3",
    header + "2026-13,X,4",
    header + "2026-02,,3",
    header + "2026-01,X,1.5",
    header + "2026-03,X,-1",
    header + "2026-01,X,9007199254740992",
    header + '2025-05,"GPT-X,5',
    header + "2026-02,X,2\n2026-02,X,3",
    detailed + "main,2026-01,Y,6,3,1,3,2",
    detailed + "with_delegated,2026-01,Y,6,4,1,3,2",
    detailed + "main,2026-01,Y,8,4,2,4,2\nwith_delegated,2026-01,Y,7,4,2,3,2",
  ])
    expect(Result.isFailure(readCsv(sample))).toBe(true);
});
