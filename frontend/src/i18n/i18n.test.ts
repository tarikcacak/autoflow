import { describe, expect, it, vi } from "vitest";
import { de } from "./de";
import { en } from "./en";
import { es } from "./es";
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  currentLanguage,
  i18n,
  isLanguage,
  localeOf,
  savedLanguage,
  setLanguage,
  translate,
  translateMessage,
} from ".";

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((out, [key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === "string"
      ? { ...out, [path]: value }
      : { ...out, ...flatten(value, path) };
  }, {});
}

const placeholders = (text: string) => [...text.matchAll(/\{\{\s*(\w+)/g)].map((m) => m[1]).sort();
const tags = (text: string) => [...text.matchAll(/<(\w+)>/g)].map((m) => m[1]).sort();

const english = flatten(en);
const OTHERS = { de: flatten(de), es: flatten(es) };

describe("translations", () => {
  it.each(Object.entries(OTHERS))("%s has every English key and no extra ones", (_, strings) => {
    expect(Object.keys(strings).sort()).toEqual(Object.keys(english).sort());
  });

  it.each(Object.entries(OTHERS))("%s has no empty texts", (_, strings) => {
    expect(Object.entries(strings).filter(([, text]) => !text.trim())).toEqual([]);
  });

  it.each(Object.entries(OTHERS))("%s keeps every placeholder and tag", (_, strings) => {
    const mismatched = Object.keys(english).filter(
      (key) =>
        placeholders(strings[key]).join() !== placeholders(english[key]).join() ||
        tags(strings[key]).join() !== tags(english[key]).join(),
    );
    expect(mismatched).toEqual([]);
  });
});

describe("language choice", () => {
  it("is English when nothing is saved", () => {
    expect(savedLanguage()).toBe(DEFAULT_LANGUAGE);
    expect(currentLanguage()).toBe("en");
  });

  it("ignores an unknown saved value", () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, "fr");
    expect(savedLanguage()).toBe("en");
  });

  it("is saved, marks the page and is read back", async () => {
    await setLanguage("es");
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("es");
    expect(document.documentElement.lang).toBe("es");
    expect(savedLanguage()).toBe("es");
    expect(localeOf()).toBe("es-ES");
  });

  it("still works when the browser blocks storage", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(savedLanguage()).toBe("en");
    await setLanguage("de");
    expect(currentLanguage()).toBe("de");
  });

  it("knows its languages", () => {
    expect(isLanguage("de")).toBe(true);
    expect(isLanguage("fr")).toBe(false);
  });
});

describe("messages", () => {
  it("translates keys and leaves server text as it is", async () => {
    expect(translateMessage("validation.make")).toBe("Enter the make.");
    expect(translateMessage("This car is in shipment TR-0142.")).toBe(
      "This car is in shipment TR-0142.",
    );
    await i18n.changeLanguage("de");
    expect(translateMessage("validation.make")).toBe("Geben Sie die Marke ein.");
  });

  it("lowercases a field name in English but not in German", async () => {
    expect(translate("validation.enterField", { field: "Reference" })).toBe("Enter the reference.");
    await i18n.changeLanguage("de");
    expect(translate("validation.enterField", { field: "Referenz" })).toBe(
      "Bitte Referenz angeben.",
    );
  });
});
