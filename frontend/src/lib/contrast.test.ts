/** WCAG AA contrast for every text/background pair the app uses, read from the real tokens in index.css. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

type RGBA = [number, number, number, number];
const css = readFileSync(resolve(__dirname, "../index.css"), "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf("\n}", start));
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]),
  );
}
const light = block(":root");
const dark = { ...light, ...block(".dark") };

function parse(v: string, vars: Record<string, string>): RGBA {
  const ref = v.match(/^var\(--([\w-]+)\)$/);
  if (ref) return parse(vars[ref[1]], vars);
  const hex = v.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(1) as RGBA;
  const rgb = v.match(/^rgb\((\d+) (\d+) (\d+)(?: \/ (\d+)%)?\)$/);
  if (rgb) return [+rgb[1], +rgb[2], +rgb[3], rgb[4] ? +rgb[4] / 100 : 1];
  if (v === "#fff" || v === "white") return [255, 255, 255, 1];
  throw new Error(`Can't read colour ${v}`);
}
const over = (top: RGBA, under: RGBA): RGBA =>
  [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1) as RGBA;
const lum = ([r, g, b]: RGBA) => {
  const c = [r, g, b].map((x) => {
    const s = x / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: RGBA, b: RGBA) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

/** Text colour on a stack of backgrounds (top first), all as token names or literal colours. */
function contrast(vars: Record<string, string>, text: string, ...layers: string[]) {
  const val = (t: string) => (t.startsWith("#") || t.startsWith("rgb") ? t : `var(--${t})`);
  let bg = parse(val(layers[layers.length - 1]), vars);
  for (const l of layers.slice(0, -1).reverse()) bg = over(parse(val(l), vars), bg);
  return ratio(over(parse(val(text), vars), bg), bg);
}

const PHASES = ["buying", "shipping", "clearing", "preparing", "selling"];

describe.each([
  ["light", light],
  ["dark", dark],
] as const)("%s mode", (_, vars) => {
  const cases: [string, string, ...string[]][] = [
    ["ink on page", "ink", "bg"],
    ["ink on panel", "ink", "panel"],
    ["muted on panel", "muted", "panel"],
    ["muted on page", "muted", "bg"],
    ["muted on striped row", "muted", "faint", "panel"],
    ["overdue text on panel", "over", "panel"],
    ["overdue text on stuck card", "over", "stuck-bg", "panel"],
    ["green text on panel", "green-text", "panel"],
    ["primary button", "midnight", "sea-green"],
    ["info button and badge", "#ffffff", "cerulean-fill"],
    ["user menu initials", "#ffffff", "cerulean-fill"],
    ["danger button", "#ffffff", "raspberry-fill"],
    ["stuck badge", "#ffffff", "raspberry-fill"],
    ["sidebar stuck count", "#ffffff", "raspberry-fill"],
    ["copilot question", "ink", "shipping-tint", "panel"],
    ["copilot answer", "ink", "panel"],
    ["dark toast", "#ffffff", "#0d3a49"],
    ["light toast", "#ffffff", "midnight"],
    ["sidebar text", "sea-mist", "side"],
    ...PHASES.map((p): [string, string, ...string[]] => [
      `${p} badge`,
      `${p}-text`,
      `${p}-tint`,
      "panel",
    ]),
    ...PHASES.map((p): [string, string, ...string[]] => [
      `muted in ${p} block`,
      "muted",
      `${p}-tint`,
      "panel",
    ]),
  ];
  it.each(cases)("%s reaches AA (4.5:1)", (_name, text, ...layers) => {
    expect(contrast(vars, text, ...layers)).toBeGreaterThanOrEqual(4.5);
  });
});
