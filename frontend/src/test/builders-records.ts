import type { Customer, Shipment, Supplier } from "../lib/types";
import { eur } from "./builders";

type Purchase = NonNullable<Customer["purchases"]>[number];
type SupplierCar = NonNullable<Supplier["cars"]>[number];
type ShipmentCar = NonNullable<Shipment["cars"]>[number];

export type Candidate = {
  id: number;
  vin: string | null;
  make: string;
  model: string;
  year: number | null;
  location: string | null;
};

export const buildPurchase = (over: Partial<Purchase> = {}): Purchase => ({
  sale_id: 1,
  car_id: 1,
  car: "2019 BMW 320d",
  vin: "WBA12345678123456",
  status: "reserved",
  stage_label: "Reserved",
  reserved_on: "2026-12-20",
  sold_on: null,
  sale_price: null,
  net_sale: null,
  ...over,
});

export const buildSoldPurchase = (over: Partial<Purchase> = {}): Purchase =>
  buildPurchase({
    status: "sold",
    stage_label: "Sold",
    sold_on: "2026-12-21",
    sale_price: eur(2_500_000),
    ...over,
  });

export const buildSupplierCar = (over: Partial<SupplierCar> = {}): SupplierCar => ({
  id: 1,
  vin: "WBA12345678123456",
  make: "BMW",
  model: "320d",
  year: 2019,
  stage: "purchased",
  stage_label: "Purchased",
  status: "active",
  ...over,
});

export const buildShipmentCar = (over: Partial<ShipmentCar> = {}): ShipmentCar => ({
  id: 1,
  vin: "WBA12345678123456",
  make: "BMW",
  model: "320d",
  year: 2019,
  stage: "awaiting_pickup",
  stage_label: "Awaiting pickup",
  location: "Munich",
  ...over,
});

export const buildCandidate = (over: Partial<Candidate> = {}): Candidate => ({
  id: 9,
  vin: "WAUZZZ8K9AA654321",
  make: "Audi",
  model: "A4",
  year: 2018,
  location: "Antwerp",
  ...over,
});
