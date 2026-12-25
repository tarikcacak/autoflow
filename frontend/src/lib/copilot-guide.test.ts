import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { de } from "../i18n/de";
import { en } from "../i18n/en";
import { es } from "../i18n/es";

type Texts = { [key: string]: string | Texts };

const GUIDES = resolve(__dirname, "../../../backend/app/copilot_guide");
const BOLD = /\*\*(.+?)\*\*/g;
const STAGE = "{{stage}}";
const CATALOGUES = { en, de, es };

const textsIn = (texts: Texts): string[] =>
  Object.values(texts).flatMap((text) => (typeof text === "string" ? [text] : textsIn(text)));

const withStages = (text: string, stages: string[]) =>
  text.includes(STAGE) ? stages.map((stage) => text.replace(STAGE, stage)) : [text];

const labelsIn = (language: string) =>
  [...readFileSync(resolve(GUIDES, `${language}.md`), "utf8").matchAll(BOLD)].map((m) => m[1]);

describe("the copilot's guide", () => {
  it.each(Object.entries(CATALOGUES))("%s names only what the screen shows", (language, texts) => {
    const stages = textsIn(texts.stages);
    const shown = new Set(textsIn(texts).flatMap((text) => withStages(text, stages)));
    const labels = labelsIn(language);
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.filter((label) => !shown.has(label))).toEqual([]);
  });

  it("names as many buttons in every language", () => {
    const counts = Object.keys(CATALOGUES).map((language) => labelsIn(language).length);
    expect(new Set(counts).size).toBe(1);
  });
});
