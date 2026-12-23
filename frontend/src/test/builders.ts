import type {
  Actions,
  Authorship,
  Board,
  BoardStage,
  Card,
  Car,
  Cost,
  Customer,
  Dashboard,
  Doc,
  Financials,
  Lead,
  Money,
  Page,
  Person,
  Sale,
  Settings,
  Shipment,
  Supplier,
  TimelineEvent,
} from "../lib/types";

export const eur = (cents: number): Money => ({ cents, currency: "EUR" });

export const page = <T>(items: T[]): Page<T> => ({ items, total: items.length });

const RECORD_AUTHOR: Person = { id: 1, name: "Ana Kovač" };
const RECORDED_AT = "2026-12-20T10:00:00";

export const buildAuthorship = (over: Partial<Authorship> = {}): Authorship => ({
  created_by: RECORD_AUTHOR,
  updated_by: RECORD_AUTHOR,
  created_at: RECORDED_AT,
  updated_at: RECORDED_AT,
  ...over,
});

export const CHANGED_BY_MARKO: Partial<Authorship> = {
  updated_by: { id: 2, name: "Marko Ilić" },
  updated_at: "2026-12-21T09:00:00",
};
export const CHANGED_BY_MARKO_LINE =
  "Added by Ana Kovač, 20 Dec 2026 · Last changed by Marko Ilić, 21 Dec 2026";

export const buildActions = (over: Partial<Actions> = {}): Actions => ({
  next: "paid",
  back: null,
  next_needs_form: false,
  back_is_cancel: false,
  cancel: false,
  drop: true,
  restore: false,
  locked_by: null,
  ...over,
});

export const buildCard = (over: Partial<Card> = {}): Card => ({
  id: 1,
  make: "BMW",
  model: "320d",
  year: 2019,
  vin_tail: "123456",
  location: "Munich",
  stage: "purchased",
  days: 2,
  limit: 7,
  stuck: false,
  over: 0,
  shipment: null,
  actions: buildActions(),
  ...over,
});

export const buildBoard = (cards: Card[] = [buildCard()]): Board => ({
  phases: [
    {
      key: "buying",
      label: "Buying",
      count: cards.length,
      stuck: 0,
      stages: ["sourcing", "purchased", "paid"],
    },
    {
      key: "shipping",
      label: "Shipping",
      count: 0,
      stuck: 0,
      stages: ["awaiting_pickup", "in_transit", "arrived"],
    },
    { key: "clearing", label: "Clearing", count: 0, stuck: 0, stages: ["customs", "inspection"] },
    { key: "preparing", label: "Preparing", count: 0, stuck: 0, stages: ["reconditioning"] },
    {
      key: "selling",
      label: "Selling",
      count: 0,
      stuck: 0,
      stages: ["listed", "reserved", "sold", "delivered"],
    },
  ],
  stages: [
    {
      key: "sourcing",
      label: "Sourcing",
      phase: "buying",
      limit: 14,
      count: 0,
      stuck: 0,
      cars: [],
    },
    {
      key: "purchased",
      label: "Purchased",
      phase: "buying",
      limit: 7,
      count: cards.length,
      stuck: 0,
      cars: cards,
    },
    { key: "paid", label: "Paid", phase: "buying", limit: 7, count: 0, stuck: 0, cars: [] },
  ],
});

export const buildCar = (over: Partial<Car> = {}): Car => ({
  ...buildAuthorship(),
  id: 1,
  vin: "WBA12345678123456",
  make: "BMW",
  model: "320d",
  year: 2019,
  mileage_km: 85000,
  fuel: "diesel",
  color: "black",
  location: "Munich",
  supplier_id: 1,
  supplier_name: "Auto Haus",
  asking_price: eur(2_500_000),
  stage: "purchased",
  stage_label: "Purchased",
  phase: "buying",
  stage_entered_at: "2026-12-20T10:00:00Z",
  status: "active",
  dropped_reason: null,
  notes: null,
  days_in_stage: 2,
  stage_limit: 7,
  stuck: false,
  over: 0,
  landed_cost: eur(1_800_000),
  shipment: null,
  shipments: [],
  actions: buildActions(),
  is_sample: false,
  ...over,
});

export const buildTimelineEvent = (over: Partial<TimelineEvent> = {}): TimelineEvent => ({
  ...buildAuthorship(),
  id: 1,
  at: "2026-12-20T10:00:00Z",
  kind: "move",
  from_stage: "sourcing",
  from_label: "Sourcing",
  to_stage: "purchased",
  to_label: "Purchased",
  note: null,
  shipment: null,
  ...over,
});

export const buildCost = (over: Partial<Cost> = {}): Cost => ({
  ...buildAuthorship(),
  id: 1,
  car_id: 1,
  category: "purchase",
  description: "Purchase price",
  amount: eur(1_800_000),
  rate_to_eur: "1",
  eur: eur(1_800_000),
  vat_reclaimable: null,
  incurred_on: "2026-12-20",
  counts_in_landed_cost: true,
  ...over,
});

export const buildFinancials = (over: Partial<Financials> = {}): Financials => ({
  landed_cost: eur(1_800_000),
  by_category: { purchase: eur(1_800_000) },
  reclaimable_vat: eur(0),
  sale_price: null,
  sale_vat: null,
  net_sale: null,
  profit: null,
  margin: null,
  ...over,
});

export const buildSale = (over: Partial<Sale> = {}): Sale => ({
  ...buildAuthorship(),
  id: 1,
  car_id: 1,
  customer: { id: 1, name: "Amra Hodzic" },
  status: "reserved",
  deposit: eur(100_000),
  reserved_on: "2026-12-20",
  sale_price: null,
  sale_vat: null,
  net_sale: null,
  sold_on: null,
  delivered_on: null,
  cancelled_on: null,
  deposit_outcome: null,
  notes: null,
  ...over,
});

export const buildDoc = (over: Partial<Doc> = {}): Doc => ({
  ...buildAuthorship(),
  id: 1,
  car_id: 1,
  kind: "document",
  original_name: "invoice.pdf",
  content_type: "application/pdf",
  size_bytes: 2048,
  url: "/api/documents/1/file",
  ...over,
});

export const buildLead = (over: Partial<Lead> = {}): Lead => ({
  ...buildAuthorship(),
  id: 1,
  customer: { id: 1, name: "Amra Hodzic" },
  car: { id: 1, label: "2019 BMW 320d" },
  status: "open",
  follow_up_on: "2026-12-22",
  due: true,
  overdue: false,
  notes: null,
  ...over,
});

export const buildCustomer = (over: Partial<Customer> = {}): Customer => ({
  ...buildAuthorship(),
  id: 1,
  name: "Amra Hodzic",
  phone: "+387 61 000 000",
  email: "amra@example.com",
  city: "Sarajevo",
  notes: null,
  ...over,
});

export const buildSupplier = (over: Partial<Supplier> = {}): Supplier => ({
  ...buildAuthorship(),
  id: 1,
  name: "Auto Haus",
  kind: "dealer",
  country: "Germany",
  contact_name: "Klaus",
  phone: null,
  email: null,
  notes: null,
  car_count: 1,
  ...over,
});

export const buildShipment = (over: Partial<Shipment> = {}): Shipment => ({
  ...buildAuthorship(),
  id: 1,
  reference: "SH-001",
  mode: "truck",
  carrier: "Fast Freight",
  tracking_number: null,
  origin: "Munich",
  destination: "Sarajevo",
  departed_on: null,
  expected_arrival_on: null,
  arrived_on: null,
  stage: "awaiting_pickup",
  stage_label: "Awaiting pickup",
  open: true,
  notes: null,
  car_count: 0,
  cars: [],
  ...over,
});

export const buildSettings = (over: Partial<Settings> = {}): Settings => ({
  stage_limits: {
    sourcing: 14,
    purchased: 7,
    paid: 7,
    awaiting_pickup: 7,
    in_transit: 14,
    arrived: 3,
    customs: 7,
    inspection: 7,
    reconditioning: 14,
    listed: 45,
    reserved: 14,
    sold: 7,
    delivered: null,
  },
  last_usd_rate: null,
  last_backup_at: null,
  bam_per_eur: "1.95583",
  bam_rate: "1.95583",
  has_sample_data: false,
  ...over,
});

const withoutCars = ({ key, label, phase, limit, count, stuck }: BoardStage) => ({
  key,
  label,
  phase,
  limit,
  count,
  stuck,
});

export const buildDashboard = (over: Partial<Dashboard> = {}): Dashboard => {
  const board = buildBoard();
  return {
    today: "2026-12-22",
    total_cars: 1,
    phases: board.phases,
    stages: board.stages.map(withoutCars),
    money_tied_up: eur(1_800_000),
    money_tied_up_cars: 1,
    profit_this_month: eur(0),
    sold_this_month: 0,
    average_margin: null,
    sold_per_month: [{ month: "2026-12", count: 0 }],
    stuck_total: 0,
    stuck: [],
    follow_ups: [],
    ...over,
  };
};
