import { at } from "./at";
import type { Model, Summary } from "./usage";

export const WIDTH = 552;
export const HEIGHT = 300;
export const DURATION = 560;
export type Slot = { x: number; y: number; r: number };
export type Dot = { from: Slot; to: Slot; delay: number };
export type Batch = { month: number; provider: number; model: Model; dots: Dot[] };

// Aim for about five dots across a month. Use the same unit in both views.
function dotUnit(peak: number, peakDots: number) {
  if (peak <= peakDots) return 1;
  const target = peak / peakDots;
  const base = 10 ** Math.floor(Math.log10(target));
  return Math.round(
    [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
      .map((n) => n * base)
      .reduce((a, b) => (Math.abs(a - target) < Math.abs(b - target) ? a : b)),
  );
}

// Rounding every bucket independently would bias small months. Allocate
// the month's rounded total by largest remainder, leaving exact counts alone.
export function apportion(row: number[], unit: number) {
  const total = row.reduce((a, b) => a + b, 0);
  const counts = row.map((n) => Math.floor(n / unit));
  const spare = Math.round(total / unit) - counts.reduce((a, b) => a + b, 0);
  const order = row
    .map((n, i) => ({ i, fraction: n % unit }))
    .sort((a, b) => b.fraction - a.fraction);
  for (const { i } of order.slice(0, spare)) counts[i] = at(counts, i) + 1;
  return counts;
}

// The upper rows taper around each column's center.
// Every slot has a partner when the dots regroup.
function stacks(sizes: number[]) {
  if (!sizes.length) return [];
  const band = WIDTH / sizes.length,
    span = band * 0.81,
    height = HEIGHT - 32;
  const max = Math.max(...sizes);
  let columns = 1,
    pitch = 0;
  for (let c = 1; c <= max; c++) {
    const candidate = Math.min(15, span / c, height / (Math.ceil(max / c) + 2));
    if (candidate > pitch) {
      pitch = candidate;
      columns = c;
    }
    if (span / c < pitch) break;
  }
  return sizes.map((n, i) => {
    const base = Math.max(0, Math.floor(n / columns) - 2);
    const heights = Array<number>(columns).fill(base);
    const weight = (j: number) =>
      Math.abs((j + 0.5) / columns - 0.5) + (n < columns ? 0 : 0.26 * Math.sin(j * 7 + i * 11));
    const order = heights.map((_, j) => j).sort((a, b) => weight(a) - weight(b));
    let left = n - base * columns;
    for (let level = 0; left > 0; level++) {
      for (const j of order.slice(0, Math.max(1, columns - level))) {
        heights[j] = at(heights, j) + 1;
        if (!--left) break;
      }
    }
    const slots: Slot[] = [];
    for (let y = 0; y < Math.max(...heights); y++) {
      for (const [x, columnHeight] of heights.entries()) {
        if (columnHeight > y)
          slots.push({
            x: band * (i + 0.5) + pitch * (x + 0.5 - columns / 2),
            y: height - pitch * (y + 0.5),
            r: pitch * 0.405,
          });
      }
    }
    return slots;
  });
}

export function layout(data: Summary, peakDots = 180) {
  // Splitting a provider out of Other must not change the token scale.
  // Each layout can still size its dots to fit the available column width.
  const unit = dotUnit(Math.max(...data.monthTotals), peakDots);
  const pixels = data.counts.map((row) => apportion(row, unit));
  const byMonth = stacks(pixels.map((row) => row.reduce((a, b) => a + b, 0)));
  const byProvider = stacks(
    data.groups.map((_, m) => pixels.reduce((n, row) => n + at(row, m), 0)),
  );
  // Repartition the existing provider slots, bottom to top. A second rounding
  // against the global unit could add or lose dots when inspecting a column.
  const modelsBySlot = data.groups.map(({ count, models }, i) => {
    const size = at(byProvider, i).length;
    if (!size) return [];
    const amounts = apportion(
      models.map((m) => m.count),
      count / size,
    );
    return models.flatMap((model, j) => Array<Model>(at(amounts, j)).fill(model));
  });
  const cursors = data.groups.map(() => ({ slot: 0 }));
  const batches: Batch[] = [];
  pixels.forEach((row, month) => {
    const origins = at(byMonth, month);
    let offset = 0;
    row.forEach((n, provider) => {
      if (!n) return;
      const cursor = at(cursors, provider);
      const destinations = at(byProvider, provider);
      const models = at(modelsBySlot, provider);
      let batch: Batch | undefined;
      for (let i = 0; i < n; i++) {
        const from = at(origins, offset++);
        const slot = cursor.slot++;
        const to = at(destinations, slot);
        const model = at(models, slot);
        if (batch?.model !== model) {
          batch = { month, provider, model, dots: [] };
          batches.push(batch);
        }
        batch.dots.push({ from, to, delay: (200 * to.x) / WIDTH + 80 * (1 - to.y / HEIGHT) });
      }
    });
  });
  const tops = byProvider.map((slots) =>
    slots.reduce((top, s) => Math.min(top, s.y - s.r), HEIGHT - 32),
  );
  return { unit, batches, tops };
}

// Treat the gaps between neighboring dots as part of the closest dot.
export function modelAt(batches: Batch[], provider: number, x: number, y: number) {
  let nearest: Model | undefined;
  let distance = Infinity;
  for (const batch of batches) {
    if (batch.provider !== provider) continue;
    for (const { to } of batch.dots) {
      const d = (x - to.x) ** 2 + (y - to.y) ** 2;
      if (d < distance && d <= (to.r * 2) ** 2) {
        nearest = batch.model;
        distance = d;
      }
    }
  }
  return nearest;
}

export function progress(time: number, delay: number) {
  const u = Math.max(0, Math.min(1, (time - delay) / 280));
  return u < 0.5 ? 4 * u ** 3 : 1 - 4 * (1 - u) ** 3;
}
