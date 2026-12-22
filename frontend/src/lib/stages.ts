import type { Actions, Card, PhaseKey, StageKey } from "./types";

export const APP_NAME = "AutoFlow";

export const STAGES: { key: StageKey; label: string; short: string; phase: PhaseKey }[] = [
  { key: "sourcing", label: "Sourcing", short: "Sourcing", phase: "buying" },
  { key: "purchased", label: "Purchased", short: "Purchased", phase: "buying" },
  { key: "paid", label: "Paid", short: "Paid", phase: "buying" },
  { key: "awaiting_pickup", label: "Awaiting pickup", short: "Awaiting pickup", phase: "shipping" },
  { key: "in_transit", label: "In transit", short: "In transit", phase: "shipping" },
  { key: "arrived", label: "Arrived", short: "Arrived", phase: "shipping" },
  { key: "customs", label: "Customs clearance", short: "Customs clearance", phase: "clearing" },
  { key: "inspection", label: "Inspection / homologation", short: "Inspection", phase: "clearing" },
  { key: "reconditioning", label: "Reconditioning", short: "Reconditioning", phase: "preparing" },
  { key: "listed", label: "Listed for sale", short: "Listed for sale", phase: "selling" },
  { key: "reserved", label: "Reserved", short: "Reserved", phase: "selling" },
  { key: "sold", label: "Sold", short: "Sold", phase: "selling" },
  { key: "delivered", label: "Delivered", short: "Delivered", phase: "selling" },
];

export const PHASES: { key: PhaseKey; label: string }[] = [
  { key: "buying", label: "Buying" },
  { key: "shipping", label: "Shipping" },
  { key: "clearing", label: "Clearing" },
  { key: "preparing", label: "Preparing" },
  { key: "selling", label: "Selling" },
];

export const FORM_STAGES: StageKey[] = ["reserved", "sold", "delivered"];
export const SHIPMENT_STAGES: StageKey[] = ["awaiting_pickup", "in_transit", "arrived"];

const index = (s: StageKey) => STAGES.findIndex((x) => x.key === s);

export const stageLabel = (s: StageKey | null | undefined) =>
  s ? (STAGES[index(s)]?.label ?? s) : "";
export const phaseOf = (s: StageKey): PhaseKey => STAGES[index(s)].phase;
export const phaseLabel = (p: PhaseKey) => PHASES.find((x) => x.key === p)!.label;
export const stagesOf = (p: PhaseKey): StageKey[] =>
  STAGES.filter((s) => s.phase === p).map((s) => s.key);

export function nextStage(s: StageKey): StageKey | null {
  const i = index(s);
  return i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1].key : null;
}

export function prevStage(s: StageKey): StageKey | null {
  const i = index(s);
  return i > 0 ? STAGES[i - 1].key : null;
}

export function nextPhase(p: PhaseKey): PhaseKey | null {
  const i = PHASES.findIndex((x) => x.key === p);
  return i < PHASES.length - 1 ? PHASES[i + 1].key : null;
}

export type CardMoves = {
  locked: string | null;
  next: { stage: StageKey; label: string; form: boolean } | null;
  back: { stage: StageKey; label: string; cancel: boolean } | null;
};

/** What a card on the board offers. The API's `actions` say what is allowed; this shapes it for buttons. */
export function cardMoves(card: { stage: StageKey; actions: Actions }): CardMoves {
  const a = card.actions;
  if (a.locked_by) return { locked: a.locked_by, next: null, back: null };
  // Never offer anything but a single step, whatever the server sent.
  const next = a.next && a.next === nextStage(card.stage) ? a.next : null;
  const back = a.back && a.back === prevStage(card.stage) ? a.back : null;
  return {
    locked: null,
    next: next ? { stage: next, label: stageLabel(next), form: FORM_STAGES.includes(next) } : null,
    back: back ? { stage: back, label: stageLabel(back), cancel: card.stage === "reserved" } : null,
  };
}

/** A card may be dropped only on the lane right after its own. */
export function canDropOn(card: Pick<Card, "stage" | "actions">, target: StageKey): boolean {
  const m = cardMoves(card);
  return !!m.next && m.next.stage === target;
}

/** The phase to open the board on: the one with the most stuck cars, else the first with cars. */
export function defaultPhase(phases: { key: PhaseKey; stuck: number; count: number }[]): PhaseKey {
  const withStuck = [...phases].sort((a, b) => b.stuck - a.stuck)[0];
  if (withStuck && withStuck.stuck > 0) return withStuck.key;
  return phases.find((p) => p.count > 0)?.key ?? "buying";
}

/** "8 / 14 d", or "8 d" when the stage has no limit. */
export function daysLabel(days: number, limit: number | null): string {
  return limit === null ? `${days} d` : `${days} / ${limit} d`;
}

export function stuckBadge(stuck: number): string | null {
  return stuck > 0 ? `${stuck} stuck` : null;
}
