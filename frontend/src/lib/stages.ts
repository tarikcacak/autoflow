import { translate } from "../i18n";
import type { Actions, Card, PhaseKey, StageKey } from "./types";

export const APP_NAME = "AutoFlow";

export const STAGES: { key: StageKey; phase: PhaseKey }[] = [
  { key: "sourcing", phase: "buying" },
  { key: "purchased", phase: "buying" },
  { key: "paid", phase: "buying" },
  { key: "awaiting_pickup", phase: "shipping" },
  { key: "in_transit", phase: "shipping" },
  { key: "arrived", phase: "shipping" },
  { key: "customs", phase: "clearing" },
  { key: "inspection", phase: "clearing" },
  { key: "reconditioning", phase: "preparing" },
  { key: "listed", phase: "selling" },
  { key: "reserved", phase: "selling" },
  { key: "sold", phase: "selling" },
  { key: "delivered", phase: "selling" },
];

export const PHASES: { key: PhaseKey }[] = [
  { key: "buying" },
  { key: "shipping" },
  { key: "clearing" },
  { key: "preparing" },
  { key: "selling" },
];

export const FORM_STAGES: StageKey[] = ["reserved", "sold", "delivered"];
export const SHIPMENT_STAGES: StageKey[] = ["awaiting_pickup", "in_transit", "arrived"];

const index = (s: StageKey) => STAGES.findIndex((x) => x.key === s);

const isStage = (s: string): s is StageKey => STAGES.some((x) => x.key === s);

export const stageLabel = (s: StageKey | null | undefined) =>
  s ? (isStage(s) ? translate(`stages.${s}`) : s) : "";
export const stageShort = (s: StageKey) => translate(`stagesShort.${s}`);
export const phaseOf = (s: StageKey): PhaseKey => STAGES[index(s)].phase;
export const phaseLabel = (p: PhaseKey) => translate(`phases.${p}`);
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

export function daysLabel(days: number, limit: number | null): string {
  return limit === null
    ? translate("daysLimit.noLimit", { days })
    : translate("daysLimit.withLimit", { days, limit });
}

export function stuckBadge(stuck: number): string | null {
  return stuck > 0 ? translate("common.stuck", { count: stuck }) : null;
}
