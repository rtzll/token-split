import { Result } from "effect";
import { at } from "./src/at";
import { layout, WIDTH } from "./src/dots";
import { readCsv } from "./src/report";
import { months, summarize } from "./src/usage";

// The social card always uses the fictional year. Larger dots survive feed-size previews.
const sample = Result.getOrThrow(readCsv(await Bun.file("test/sample.csv").text()));
const data = summarize(sample.rows, "2026", "all", true);
const { batches } = layout(data, 96);
const icon = await Bun.file("src/favicon.svg").text();

// Keep dots round while spreading the twelve stacks across the wider artwork.
const slots = batches.flatMap((batch) => batch.dots.map((dot) => dot.from));
const top = Math.min(...slots.map((p) => p.y - p.r));
const bottom = Math.max(...slots.map((p) => p.y + p.r));
const scale = 442 / (bottom - top);
const center = (i: number) => 64 + (i + 0.5) * 96;
const circles = batches.flatMap(({ month, provider, dots }) => {
  const offset = center(month) - ((month + 0.5) * WIDTH * scale) / 12;
  const color = at(data.groups, provider).color;
  return dots.map(({ from }) => {
    const x = offset + from.x * scale;
    const y = 532 - (bottom - from.y) * scale;
    return `<circle cx="${x}" cy="${y}" r="${from.r * scale}" fill="${color}"/>`;
  });
});
const labels = months.map(
  (name, i) => `<text x="${center(i)}" y="578" text-anchor="middle">${name.slice(0, 3)}</text>`,
);

await Bun.write(
  Bun.stdout,
  `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="640">
  <rect width="1280" height="640" fill="#0d1117"/>
  <g transform="translate(78 67) scale(2.625)">${icon}</g>
  <g font-family="Inter Display, sans-serif">
    <text x="185" y="147" font-size="105" font-weight="700" letter-spacing="-4" fill="#f6f7fb">Token Split</text>
    <g font-size="26" font-weight="500" fill="#b8c2d0">${labels.join("")}</g>
  </g>
  ${circles.join("")}
</svg>`,
);
