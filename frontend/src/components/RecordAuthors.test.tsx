import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { setLanguage, type Language } from "../i18n";
import type { Authorship } from "../lib/types";
import { buildAuthorship } from "../test/builders";
import { RecordAuthors, personName } from "./RecordAuthors";

const MARKO = { id: 2, name: "Marko Ilić" };
const SAMPLE = { created_by: null, updated_by: null };

const buildChangedRecord = (over: Partial<Authorship> = {}) =>
  buildAuthorship({
    created_at: "2026-12-22T10:00:00",
    updated_by: MARKO,
    updated_at: "2026-12-23T23:30:00",
    ...over,
  });

async function lineIn(language: Language, record: Authorship) {
  await setLanguage(language);
  render(<RecordAuthors record={record} />);
  return screen.getByTestId("record-authors");
}

describe("RecordAuthors", () => {
  it.each<[Language, string]>([
    ["en", "Added by Ana Kovač, 22 Dec 2026 · Last changed by Marko Ilić, 23 Dec 2026"],
    [
      "de",
      "Hinzugefügt von Ana Kovač, 22. Dez. 2026 · Zuletzt geändert von Marko Ilić, 23. Dez. 2026",
    ],
    ["es", "Añadido por Ana Kovač, 22 dic 2026 · Última modificación: Marko Ilić, 23 dic 2026"],
  ])("names both people with dates in %s", async (language, line) => {
    expect(await lineIn(language, buildChangedRecord())).toHaveTextContent(line);
  });

  it.each<[Language, string]>([
    ["en", "Added by Sample data, 22 Dec 2026 · Last changed by Sample data, 23 Dec 2026"],
    [
      "de",
      "Hinzugefügt von Beispieldaten, 22. Dez. 2026 · Zuletzt geändert von Beispieldaten, 23. Dez. 2026",
    ],
    [
      "es",
      "Añadido por Datos de ejemplo, 22 dic 2026 · Última modificación: Datos de ejemplo, 23 dic 2026",
    ],
  ])("shows sample data in place of a person in %s", async (language, line) => {
    expect(await lineIn(language, buildChangedRecord(SAMPLE))).toHaveTextContent(line);
  });

  it("keeps sample data as the one who added a sample record someone changed", async () => {
    expect(await lineIn("en", buildChangedRecord({ created_by: null }))).toHaveTextContent(
      "Added by Sample data, 22 Dec 2026 · Last changed by Marko Ilić, 23 Dec 2026",
    );
  });

  it("names a person on their own", () => {
    expect(personName(MARKO)).toBe("Marko Ilić");
    expect(personName(null)).toBe("Sample data");
  });
});
