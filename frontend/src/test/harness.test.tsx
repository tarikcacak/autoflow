import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { api } from "../lib/api";
import { useCar } from "../lib/queries";
import { buildCar } from "./builders";
import { mockApi, reply } from "./mock-api";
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
});
