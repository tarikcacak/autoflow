import { screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LANGUAGE_STORAGE_KEY, currentLanguage } from "../i18n";
import { buildDashboard, buildSettings } from "../test/builders";
import { mockApi } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { Layout, PageHeader } from "./Layout";

const PICKER = "Language";

function NotesPage() {
  const [text, setText] = useState("");
  return (
    <>
      <PageHeader title="Notes page" />
      <label>
        Draft
        <input value={text} onChange={(e) => setText(e.target.value)} />
      </label>
    </>
  );
}

function setup() {
  const mock = mockApi({
    "GET /dashboard": buildDashboard(),
    "GET /settings": buildSettings(),
  });
  const view = renderWithApp(
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<NotesPage />} />
      </Route>
    </Routes>,
  );
  return { ...view, mock };
}

const mainNav = () => screen.getByRole("navigation", { name: /Main|Hauptmenü|Principal/ });

describe("Language picker", () => {
  beforeEach(() => {
    window.matchMedia = vi
      .fn()
      .mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
  });

  it("starts in English and lists each language in its own words", () => {
    setup();
    const picker = screen.getByRole("combobox", { name: PICKER });
    expect(picker).toHaveValue("en");
    expect(
      within(picker)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["English", "Deutsch", "Español"]);
    expect(document.documentElement.lang).toBe("en");
  });

  it("switches the page to German at once and keeps what was typed", async () => {
    const { user, mock } = setup();
    await user.type(screen.getByLabelText("Draft"), "Call the buyer");
    await user.selectOptions(screen.getByRole("combobox", { name: PICKER }), "de");
    expect(within(mainNav()).getByRole("link", { name: "Übersicht" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Auto hinzufügen/ })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Sprache" })).toHaveValue("de");
    expect(screen.getByLabelText("Draft")).toHaveValue("Call the buyer");
    expect(document.documentElement.lang).toBe("de");
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("de");
    await waitFor(() =>
      expect(mock.callsTo("GET", "/dashboard").some((c) => c.language === "de")).toBe(true),
    );
  });

  it("switches to Spanish", async () => {
    const { user } = setup();
    await user.selectOptions(screen.getByRole("combobox", { name: PICKER }), "es");
    expect(within(mainNav()).getByRole("link", { name: "Inventario" })).toBeInTheDocument();
    expect(currentLanguage()).toBe("es");
  });

  it("sends the picked language with every request", async () => {
    const { mock } = setup();
    await waitFor(() => expect(mock.callsTo("GET", "/dashboard")).not.toHaveLength(0));
    expect(mock.callsTo("GET", "/dashboard")[0].language).toBe("en");
  });
});
