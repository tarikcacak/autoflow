import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Settings } from "../lib/types";
import { buildSettings } from "../test/builders";
import { apiError, mockApi, reply, type MockCall } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { SettingsPage } from "./Settings";

const NOW = new Date("2026-12-22T12:00:00Z");
const TODAY_BACKUP = "2026-12-22T09:00:00";
const YESTERDAY_EVENING_BACKUP = "2026-12-21T20:00:00";
const RECENT_BACKUP = "2026-12-19T09:00:00";
const OLD_BACKUP = "2026-12-01T09:00:00";
const INVALID_DAYS = "0";
const TOO_MANY_DAYS = "3651";

const renderSettings = (over: Partial<Settings> = {}, routes: Record<string, unknown> = {}) => {
  const mock = mockApi({ "GET /settings": buildSettings(over), ...routes });
  return { mock, ...renderWithApp(<SettingsPage />) };
};
const limitInput = (stage: string) => screen.getByLabelText(`${stage} limit in days`);
const lastBackup = () => screen.getByTestId("last-backup");
const saveLimits = () => screen.getByRole("button", { name: "Save limits" });

describe("Settings page", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("shows the API error when settings can't be loaded", async () => {
    mockApi({ "GET /settings": apiError(500, "Settings are unavailable.") });
    renderWithApp(<SettingsPage />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent("Settings are unavailable.");
  });

  it("shows each stage's limit and leaves no-limit stages empty", async () => {
    renderSettings();
    expect(await screen.findByLabelText("Sourcing limit in days")).toHaveValue("14");
    expect(limitInput("Listed for sale")).toHaveValue("45");
    expect(limitInput("Delivered")).toHaveValue("");
  });

  it("saves the edited limits, sending empty limits as none", async () => {
    let stored = buildSettings();
    const mock = mockApi({
      "GET /settings": () => stored,
      "PATCH /settings": (call: MockCall) => {
        stored = buildSettings(call.body as Partial<Settings>);
        return stored;
      },
    });
    const { user } = renderWithApp(<SettingsPage />);
    await user.clear(await screen.findByLabelText("Paid limit in days"));
    await user.type(limitInput("Paid"), " 10 ");
    await user.clear(limitInput("Sourcing"));
    await user.click(saveLimits());
    expect(await screen.findByText("Stuck limits saved.")).toBeInTheDocument();
    const sent = mock.callsTo("PATCH", "/settings")[0].body as Pick<Settings, "stage_limits">;
    expect(sent.stage_limits).toMatchObject({ paid: 10, sourcing: null, delivered: null });
    expect(await screen.findByLabelText("Paid limit in days")).toHaveValue("10");
  });

  it("rejects limits outside whole days from 1 to 3650 without saving", async () => {
    const { mock, user } = renderSettings();
    await user.clear(await screen.findByLabelText("Paid limit in days"));
    await user.type(limitInput("Paid"), INVALID_DAYS);
    await user.clear(limitInput("Sold"));
    await user.type(limitInput("Sold"), TOO_MANY_DAYS);
    await user.clear(limitInput("Arrived"));
    await user.type(limitInput("Arrived"), "2.5");
    await user.click(saveLimits());
    expect(screen.getAllByText("Whole days from 1 to 3650, or empty.")).toHaveLength(3);
    expect(limitInput("Paid")).toHaveAttribute("aria-invalid", "true");
    expect(limitInput("Sourcing")).toHaveAttribute("aria-invalid", "false");
    expect(mock.callsTo("PATCH", "/settings")).toHaveLength(0);
  });

  it("shows the server's field errors next to the matching stage", async () => {
    const { user } = renderSettings(
      {},
      {
        "PATCH /settings": apiError(422, "Check the limits.", {
          "stage_limits.customs": "Too long for customs.",
        }),
      },
    );
    await user.click(await screen.findByRole("button", { name: "Save limits" }));
    expect(await screen.findByText("Too long for customs.")).toBeInTheDocument();
    expect(limitInput("Customs clearance")).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByText("Check the limits.")).not.toBeInTheDocument();
  });

  it("shows a toast and no field errors when saving fails otherwise", async () => {
    const { user } = renderSettings({}, { "PATCH /settings": apiError(500, "Server is down.") });
    await user.click(await screen.findByRole("button", { name: "Save limits" }));
    expect(await screen.findByText("Server is down.")).toBeInTheDocument();
    expect(screen.queryByText("Whole days from 1 to 3650, or empty.")).not.toBeInTheDocument();
  });

  it("shows the fixed BAM rate and the last USD rate", async () => {
    renderSettings({ last_usd_rate: "0.92" });
    expect(await screen.findByText("1.95583 KM = €1")).toBeInTheDocument();
    expect(screen.getByText("0.92")).toBeInTheDocument();
  });

  it("says when no USD rate has been used yet", async () => {
    renderSettings();
    expect(await screen.findByText("None yet")).toBeInTheDocument();
  });

  it("warns when there has never been a backup", async () => {
    renderSettings();
    expect(await screen.findByTestId("last-backup")).toHaveTextContent("never");
    expect(lastBackup()).toHaveClass("text-over");
  });

  it("shows a backup made today", async () => {
    renderSettings({ last_backup_at: TODAY_BACKUP });
    expect(await screen.findByTestId("last-backup")).toHaveTextContent(/22 Dec 2026.*\(today\)/);
    expect(lastBackup()).toHaveClass("text-strong");
  });

  it("says yesterday for a backup made the evening before", async () => {
    renderSettings({ last_backup_at: YESTERDAY_EVENING_BACKUP });
    expect(await screen.findByTestId("last-backup")).toHaveTextContent("(yesterday)");
  });

  it.each([
    ["America/Los_Angeles", "2026-12-21T23:30:00Z", "2026-12-22T00:20:00", "today"],
    ["Asia/Tokyo", "2026-12-22T16:00:00Z", "2026-12-22T00:20:00", "today"],
    ["America/Los_Angeles", "2026-12-21T23:30:00Z", "2026-12-21T23:50:00", "yesterday"],
  ])("counts a backup's age in the company's days on a device in %s", async (...testCase) => {
    const [timezone, now, backupAt, age] = testCase;
    vi.stubEnv("TZ", timezone);
    vi.setSystemTime(new Date(now));
    renderSettings({ last_backup_at: backupAt });
    expect(await screen.findByTestId("last-backup")).toHaveTextContent(`(${age})`);
  });

  it("shows a recent backup's age in days", async () => {
    renderSettings({ last_backup_at: RECENT_BACKUP });
    expect(await screen.findByTestId("last-backup")).toHaveTextContent("(3 days ago)");
    expect(lastBackup()).toHaveClass("text-strong");
  });

  it("warns when the last backup is more than a week old", async () => {
    renderSettings({ last_backup_at: OLD_BACKUP });
    expect(await screen.findByTestId("last-backup")).toHaveTextContent("(21 days ago)");
    expect(lastBackup()).toHaveClass("text-over");
  });

  it("says there is no sample data left", async () => {
    renderSettings();
    expect(
      await screen.findByText("There is no sample data left. Everything here is real."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove sample data" })).not.toBeInTheDocument();
  });

  it("keeps the sample data when the confirmation is declined", async () => {
    const { mock, user } = renderSettings({ has_sample_data: true });
    await user.click(await screen.findByRole("button", { name: "Remove sample data" }));
    const dialog = screen.getByRole("dialog", { name: "Remove all sample data?" });
    await user.click(within(dialog).getByRole("button", { name: "Keep it" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mock.callsTo("POST", "/settings/remove-sample-data")).toHaveLength(0);
  });

  it("removes the sample data after confirmation", async () => {
    const { mock, user } = renderSettings(
      { has_sample_data: true },
      { "POST /settings/remove-sample-data": reply(204) },
    );
    await user.click(await screen.findByRole("button", { name: "Remove sample data" }));
    const dialog = screen.getByRole("dialog", { name: "Remove all sample data?" });
    await user.click(within(dialog).getByRole("button", { name: "Remove sample data" }));
    expect(await screen.findByText("Sample data removed.")).toBeInTheDocument();
    expect(mock.callsTo("POST", "/settings/remove-sample-data")).toHaveLength(1);
  });
});
