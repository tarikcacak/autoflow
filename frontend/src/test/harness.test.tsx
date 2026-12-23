import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { api } from "../lib/api";
import { useCar } from "../lib/queries";
import { buildCar } from "./builders";
import { TEST_CONFIG, TEST_ME, TEST_OBJECT_URL, fileReply, mockApi, reply } from "./mock-api";
import { renderWithApp } from "./render";

function CarName() {
  const car = useCar(1);
  return <p>{car.data ? `${car.data.make} ${car.data.model}` : "Loading"}</p>;
}

describe("test harness", () => {
  it("serves mocked API replies to rendered components", async () => {
    mockApi({ "GET /cars/1": buildCar({ make: "Audi", model: "A4" }) });
    renderWithApp(<CarName />);
    expect(await screen.findByText("Audi A4")).toBeInTheDocument();
  });

  it("records calls and their JSON bodies", async () => {
    const mock = mockApi({ "POST /cars": reply(201, buildCar()) });
    await api.post("/cars", { make: "BMW" });
    expect(mock.callsTo("POST", "/cars")[0].body).toEqual({ make: "BMW" });
  });

  it("answers for the app's settings and the signed-in person unless told otherwise", async () => {
    mockApi({});
    expect(await (await fetch("/config.json")).json()).toEqual(TEST_CONFIG);
    expect(await api.get("/me")).toEqual(TEST_ME);
    mockApi({ "GET /me": { ...TEST_ME, name: null } });
    expect(await api.get("/me")).toEqual({ ...TEST_ME, name: null });
  });

  it("records the sign-in token a request carries", async () => {
    const mock = mockApi({});
    await fetch("/api/me", { headers: { Authorization: "Bearer test-token" } });
    await fetch("/api/me");
    expect(mock.callsTo("GET", "/me").map((c) => c.authorization)).toEqual([
      "Bearer test-token",
      undefined,
    ]);
  });

  it("serves files with their own type", async () => {
    mockApi({ "GET /documents/1/file": fileReply("content", "application/pdf") });
    const response = await fetch("/api/documents/1/file");
    const file = await response.blob();
    expect(file.type).toBe("application/pdf");
    expect(await file.text()).toBe("content");
    expect(URL.createObjectURL(file)).toBe(TEST_OBJECT_URL);
  });
});
