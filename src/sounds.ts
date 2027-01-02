import { defineCue, defineTheme, setTheme } from "@anaarsonist/ruido";
import { air, knock, struck, tick, tone } from "@anaarsonist/ruido/layers";
import { room } from "@anaarsonist/ruido/effects";
import { wood } from "@anaarsonist/ruido/themes";
import { at } from "./at";

setTheme(
  defineTheme({
    name: "dots",
    extends: wood,
    space: room({ decay: 0.32, predelay: 0.009, tone: 3500, mix: 0.085 }),
    cues: {},
  }),
);

// D major pentatonic. Keep the data notes in the same key as the switches.
const steps = [0, 2, 4, 7, 9, 12, 14, 16, 19];
const hz = (step: number) => 293.665 * 2 ** (step / 12);
export const degree = (fraction: number) =>
  at(steps, Math.round(Math.max(0, Math.min(1, fraction)) * (steps.length - 1)));

// A round, bending attack under the pitched wooden note. Small glass partials
// give the provider stack a different texture from the individual months.
function drop(
  step: number,
  offset: number,
  pan: number,
  level: number,
  decay: number,
  material: "marimba" | "glass" | "wood" = "marimba",
) {
  const frequency = hz(step);
  return [
    // Keep the glide one octave below the mallet to avoid cancellation.
    tone({
      frequency: frequency * 0.34,
      glideTo: frequency * 0.5,
      glideTime: 0.026,
      attack: 0.004,
      decay: 0.12,
      peak: level * 0.75,
      offset,
      pan,
    }),
    struck({
      frequency,
      material,
      offset: offset + 0.009,
      pan,
      decay,
      hardness: 1450,
      contact: level * 0.52,
      peak: level,
    }),
  ];
}

function roll(up: boolean) {
  // The graph travels for 560 ms. Start with a little latch, gather speed
  // across the plot, then let the last bead bounce back on the downbeat.
  const notes = [
    [up ? 0 : 19, 0.063, 0.096],
    [up ? 7 : 16, 0.153, 0.078],
    [up ? 9 : 14, 0.232, 0.095],
    [up ? 14 : 9, 0.301, 0.068],
    [up ? 16 : 7, 0.361, 0.082],
    [up ? 19 : 4, 0.412, 0.056],
    [up ? 24 : 0, 0.49, up ? 0.064 : 0.1],
  ] as const;
  return defineCue({
    layers: [
      knock(up ? 280 : 235, { peak: 0.14, decay: 0.048 }),
      tick(1600, { peak: 0.115, decay: 0.012 }),
      air(up ? 400 : 2200, up ? 2200 : 400, {
        offset: 0.055,
        attack: 0.144,
        decay: 0.31,
        peak: 0.085,
      }),
      notes.map(([step, time, level], i) =>
        drop(
          step,
          time,
          (up ? 1 : -1) * (i - 3) * 0.16,
          level,
          i === 6 ? 0.34 : 0.21,
          i % 2 ? "wood" : "marimba",
        ),
      ),
      struck({
        frequency: hz(up ? 12 : 7),
        material: "glass",
        offset: 0.503,
        hardness: 0,
        peak: 0.053,
        decay: 0.33,
      }),
      knock(up ? 410 : 182, { offset: 0.536, peak: 0.078, decay: 0.055 }),
    ],
  });
}

export const sounds = {
  on: defineCue({ layers: [drop(7, 0, -0.15, 0.09, 0.2), drop(14, 0.086, 0.15, 0.084, 0.32)] }),
  month: defineCue({
    layers: [drop(0, 0, 0, 0.13, 0.36), knock(152, { peak: 0.11, decay: 0.054 })],
    minInterval: 0.045,
  }),
  provider: defineCue({
    layers: [drop(0, 0, 0, 0.12, 0.4, "glass"), knock(130, { peak: 0.13, decay: 0.055 })],
    minInterval: 0.05,
  }),
  model: defineCue({
    layers: [drop(0, 0, 0, 0.064, 0.31, "glass"), drop(7, 0.075, 0.1, 0.041, 0.42)],
  }),
  pin: defineCue({
    layers: [
      knock(170, { peak: 0.145, decay: 0.063 }),
      drop(-12, 0.012, 0, 0.128, 0.26),
      drop(0, 0.071, 0, 0.083, 0.34),
    ],
  }),
  group: roll(true),
  spread: roll(false),
  open: "open",
  close: "close",
  toggle: "toggle",
  copy: defineCue({
    gain: 0.8,
    layers: [
      tick(2100, { decay: 0.014, peak: 0.12 }),
      knock(230, { decay: 0.044, peak: 0.125 }),
      drop(7, 0.008, -0.07, 0.1, 0.19, "wood"),
      drop(12, 0.079, 0.07, 0.115, 0.36, "glass"),
    ],
    retrigger: "replace",
  }),
  imported: "success",
} as const;
