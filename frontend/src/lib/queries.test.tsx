import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  buildBoard,
  buildCustomer,
  buildDashboard,
  buildSettings,
  buildSupplier,
  page,
} from "../test/builders";
import { mockApi } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { ApiError } from "./api";
import {
  useAction,
  useBoard,
  useCustomerOptions,
  useDashboard,
  useSettings,
  useSupplierOptions,
} from "./queries";

const CONFLICT = 409;
const UNPROCESSABLE = 422;
const OPTIONS_PAGE_SIZE = "500";

function Summary() {
  const board = useBoard();
  const dashboard = useDashboard();
  const settings = useSettings();
  const suppliers = useSupplierOptions();
  const customers = useCustomerOptions();
  return (
    <ul>
      <li>Cards: {board.data?.stages.length ?? "-"}</li>
      <li>Total: {dashboard.data?.total_cars ?? "-"}</li>
      <li>Rate: {settings.data?.bam_rate ?? "-"}</li>
      <li>Suppliers: {suppliers.data?.map((s) => s.name).join(", ") ?? "-"}</li>
      <li>Customers: {customers.data?.map((c) => c.name).join(", ") ?? "-"}</li>
    </ul>
  );
}

type ActionProps = {
  run: () => Promise<unknown>;
  success?: string | ((r: unknown) => string);
  quiet422?: boolean;
};

function ActionButton({ run, success, quiet422 }: ActionProps) {
  const action = useAction(run, { success, quiet422 });
  return (
    <>
      <button onClick={() => action.mutate(undefined)}>Run</button>
      {action.isError && <p>Failed</p>}
    </>
  );
}

describe("query hooks", () => {
  it("load the board, dashboard, settings and options", async () => {
    const mock = mockApi({
      "GET /cars/board": buildBoard(),
      "GET /dashboard": buildDashboard({ total_cars: 4 }),
      "GET /settings": buildSettings({ bam_rate: "1.9" }),
      "GET /suppliers": page([buildSupplier({ name: "Auto Haus" })]),
      "GET /customers": page([buildCustomer({ name: "Amra" })]),
    });
    renderWithApp(<Summary />);
    expect(await screen.findByText("Total: 4")).toBeInTheDocument();
    expect(await screen.findByText("Rate: 1.9")).toBeInTheDocument();
    expect(await screen.findByText("Suppliers: Auto Haus")).toBeInTheDocument();
    expect(await screen.findByText("Customers: Amra")).toBeInTheDocument();
    expect(screen.getByText(/^Cards: \d+/)).toBeInTheDocument();
    expect(mock.callsTo("GET", "/suppliers")[0].query.get("page_size")).toBe(OPTIONS_PAGE_SIZE);
    expect(mock.callsTo("GET", "/customers")[0].query.get("sort")).toBe("name");
  });
});

describe("useAction", () => {
  it("shows a fixed success message", async () => {
    mockApi({});
    const { user } = renderWithApp(<ActionButton run={async () => 1} success="Saved." />);
    await user.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByText("Saved.")).toBeInTheDocument();
  });

  it("builds the success message from the result", async () => {
    mockApi({});
    const { user } = renderWithApp(
      <ActionButton run={async () => "Golf"} success={(r) => `${String(r)} added.`} />,
    );
    await user.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByText("Golf added.")).toBeInTheDocument();
  });

  it("shows errors as a toast", async () => {
    mockApi({});
    const fail = () => Promise.reject(new ApiError(CONFLICT, "rule", "Car is locked."));
    const { user } = renderWithApp(<ActionButton run={fail} />);
    await user.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByText("Car is locked.")).toBeInTheDocument();
  });

  it("shows a generic toast for non-Error failures", async () => {
    mockApi({});
    const fail = () => Promise.reject("nope");
    const { user } = renderWithApp(<ActionButton run={fail} />);
    await user.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByText("Something went wrong. Try again.")).toBeInTheDocument();
  });

  it("stays quiet about field errors when asked", async () => {
    mockApi({});
    const fail = () => Promise.reject(new ApiError(UNPROCESSABLE, "error", "Check the form."));
    const { user } = renderWithApp(<ActionButton run={fail} quiet422 />);
    await user.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByText("Failed")).toBeInTheDocument();
    expect(screen.queryByText("Check the form.")).not.toBeInTheDocument();
  });
});
