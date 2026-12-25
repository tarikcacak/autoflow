export type Currency = "EUR" | "BAM" | "USD";
export type Money = { cents: number; currency: Currency };
export type MoneyIn = Money & { rate?: string | null };

export type Person = { id: number; name: string };

export type Authorship = {
  created_by: Person | null;
  updated_by: Person | null;
  created_at: string;
  updated_at: string;
};

export type Me = { id: number; name: string | null; email: string; initials: string };

export type CopilotMessage = { role: "user" | "assistant"; content: string };

export type CopilotAnswer = { answer: string };

export type AppConfig = { supabase_url: string; supabase_publishable_key: string };

export type StageKey =
  | "sourcing"
  | "purchased"
  | "paid"
  | "awaiting_pickup"
  | "in_transit"
  | "arrived"
  | "customs"
  | "inspection"
  | "reconditioning"
  | "listed"
  | "reserved"
  | "sold"
  | "delivered";
export type PhaseKey = "buying" | "shipping" | "clearing" | "preparing" | "selling";

export type Actions = {
  next: StageKey | null;
  back: StageKey | null;
  next_needs_form: boolean;
  back_is_cancel: boolean;
  cancel: boolean;
  drop: boolean;
  restore: boolean;
  locked_by: string | null;
};

export type ShipmentRef = { id: number; reference: string; stage: StageKey };

export type Card = {
  id: number;
  make: string;
  model: string;
  year: number | null;
  vin_tail: string | null;
  location: string | null;
  stage: StageKey;
  days: number;
  limit: number | null;
  stuck: boolean;
  over: number;
  shipment: ShipmentRef | null;
  actions: Actions;
};

export type BoardStage = {
  key: StageKey;
  label: string;
  phase: PhaseKey;
  limit: number | null;
  count: number;
  stuck: number;
  cars: Card[];
};
export type BoardPhase = {
  key: PhaseKey;
  label: string;
  count: number;
  stuck: number;
  stages: StageKey[];
};
export type Board = { phases: BoardPhase[]; stages: BoardStage[] };

export type Car = Authorship & {
  id: number;
  vin: string | null;
  make: string;
  model: string;
  year: number | null;
  mileage_km: number | null;
  fuel: string | null;
  color: string | null;
  location: string | null;
  supplier_id: number | null;
  supplier_name: string | null;
  asking_price: Money | null;
  stage: StageKey;
  stage_label: string;
  phase: PhaseKey;
  stage_entered_at: string;
  status: "active" | "dropped";
  dropped_reason: string | null;
  notes: string | null;
  days_in_stage: number;
  stage_limit: number | null;
  stuck: boolean;
  over: number;
  landed_cost: Money;
  shipment: ShipmentRef | null;
  shipments?: ShipmentRef[];
  actions: Actions;
  is_sample: boolean;
};

export type Page<T> = { items: T[]; total: number };

export type TimelineEvent = Authorship & {
  id: number;
  at: string;
  kind: "move" | "cancel" | "drop" | "restore";
  from_stage: StageKey | null;
  from_label: string | null;
  to_stage: StageKey | null;
  to_label: string | null;
  note: string | null;
  shipment: { id: number; reference: string } | null;
};

export type Cost = Authorship & {
  id: number;
  car_id: number;
  category: string;
  description: string | null;
  amount: Money;
  rate_to_eur: string;
  eur: Money;
  vat_reclaimable: boolean | null;
  incurred_on: string | null;
  counts_in_landed_cost: boolean;
};

export type Financials = {
  landed_cost: Money;
  by_category: Record<string, Money>;
  reclaimable_vat: Money;
  sale_price: Money | null;
  sale_vat: Money | null;
  net_sale: Money | null;
  profit: Money | null;
  margin: string | null;
};

export type Sale = Authorship & {
  id: number;
  car_id: number;
  customer: { id: number; name: string } | null;
  status: "reserved" | "sold" | "cancelled";
  deposit: Money | null;
  reserved_on: string | null;
  sale_price: Money | null;
  sale_vat: Money | null;
  net_sale: Money | null;
  sold_on: string | null;
  delivered_on: string | null;
  cancelled_on: string | null;
  deposit_outcome: "kept" | "refunded" | null;
  notes: string | null;
};

export type Doc = Authorship & {
  id: number;
  car_id: number;
  kind: "photo" | "document";
  original_name: string;
  content_type: string;
  size_bytes: number;
  url: string;
};

export type Lead = Authorship & {
  id: number;
  customer: { id: number; name: string };
  car: { id: number; label: string } | null;
  status: string;
  follow_up_on: string | null;
  due: boolean;
  overdue: boolean;
  notes: string | null;
};

export type StuckCard = Card & { stage_label: string; phase: PhaseKey };

export type Dashboard = {
  today: string;
  total_cars: number;
  phases: BoardPhase[];
  stages: Omit<BoardStage, "cars">[];
  money_tied_up: Money;
  money_tied_up_cars: number;
  profit_this_month: Money;
  sold_this_month: number;
  average_margin: string | null;
  sold_per_month: { month: string; count: number }[];
  stuck_total: number;
  stuck: StuckCard[];
  follow_ups: Lead[];
};

export type Supplier = Authorship & {
  id: number;
  name: string;
  kind: string;
  country: string | null;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  car_count?: number;
  cars?: {
    id: number;
    vin: string | null;
    make: string;
    model: string;
    year: number | null;
    stage: StageKey;
    stage_label: string;
    status: string;
  }[];
};

export type Customer = Authorship & {
  id: number;
  name: string;
  phone: string | null;
  email: string | null;
  city: string | null;
  notes: string | null;
  leads?: Lead[];
  purchases?: {
    sale_id: number;
    car_id: number;
    car: string;
    vin: string | null;
    status: string;
    stage_label: string;
    reserved_on: string | null;
    sold_on: string | null;
    sale_price: Money | null;
    net_sale: Money | null;
  }[];
};

export type Shipment = Authorship & {
  id: number;
  reference: string;
  mode: "truck" | "container";
  carrier: string | null;
  tracking_number: string | null;
  origin: string | null;
  destination: string | null;
  departed_on: string | null;
  expected_arrival_on: string | null;
  arrived_on: string | null;
  stage: StageKey;
  stage_label: string;
  open: boolean;
  notes: string | null;
  car_count: number;
  cars?: {
    id: number;
    vin: string | null;
    make: string;
    model: string;
    year: number | null;
    stage: StageKey;
    stage_label: string;
    location: string | null;
  }[];
};

export type SearchCar = Pick<
  Car,
  "id" | "make" | "model" | "year" | "vin" | "status" | "stage" | "stage_label"
>;
export type SearchShipment = Pick<
  Shipment,
  "id" | "reference" | "carrier" | "stage" | "stage_label"
>;
export type SearchCustomer = Pick<Customer, "id" | "name" | "phone" | "email">;
export type SearchSupplier = Pick<Supplier, "id" | "name" | "phone" | "email">;
export type SearchLead = Pick<Lead, "id" | "customer" | "car" | "status">;

export type SearchResults = {
  cars: SearchCar[];
  shipments: SearchShipment[];
  customers: SearchCustomer[];
  suppliers: SearchSupplier[];
  leads: SearchLead[];
};

export type Settings = {
  stage_limits: Record<StageKey, number | null>;
  last_usd_rate: string | null;
  last_backup_at: string | null;
  bam_per_eur: string;
  bam_rate: string;
  has_sample_data: boolean;
};
