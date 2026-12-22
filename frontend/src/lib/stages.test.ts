import { describe, expect, it } from "vitest";
import type { Actions, StageKey } from "./types";
import {
  canDropOn,
  cardMoves,
  daysLabel,
  defaultPhase,
  nextPhase,
  nextStage,
  phaseOf,
  prevStage,
  stagesOf,
  stuckBadge,
} from "./stages";

const actions = (over: Partial<Actions> = {}): Actions => ({
  next: null,
  back: null,
  next_needs_form: false,
  back_is_cancel: false,
  cancel: false,
  drop: false,
  restore: false,
  locked_by: null,
  ...over,
});

describe("next and previous stages", () => {
  it("steps one stage at a time", () => {
    expect(nextStage("sourcing")).toBe("purchased");
    expect(nextStage("arrived")).toBe("customs");
    expect(nextStage("delivered")).toBeNull();
    expect(prevStage("sourcing")).toBeNull();
    expect(prevStage("listed")).toBe("reconditioning");
  });
});

describe("cardMoves", () => {
  it("offers next and back for a free card", () => {
    const m = cardMoves({
      stage: "in_transit",
      actions: actions({ next: "arrived", back: "awaiting_pickup" }),
    });
    expect(m.next).toEqual({ stage: "arrived", label: "Arrived", form: false });
    expect(m.back).toEqual({ stage: "awaiting_pickup", label: "Awaiting pickup", cancel: false });
    expect(m.locked).toBeNull();
  });
  it("opens a form for Reserved, Sold and Delivered", () => {
    expect(cardMoves({ stage: "listed", actions: actions({ next: "reserved" }) }).next?.form).toBe(
      true,
    );
    expect(cardMoves({ stage: "reserved", actions: actions({ next: "sold" }) }).next?.form).toBe(
      true,
    );
    expect(cardMoves({ stage: "sold", actions: actions({ next: "delivered" }) }).next?.form).toBe(
      true,
    );
  });
  it("treats Reserved back to Listed as a cancel", () => {
    expect(
      cardMoves({ stage: "reserved", actions: actions({ next: "sold", back: "listed" }) }).back
        ?.cancel,
    ).toBe(true);
  });
  it("offers nothing for a card locked in a shipment", () => {
    const m = cardMoves({
      stage: "in_transit",
      actions: actions({ next: "arrived", back: "awaiting_pickup", locked_by: "TR-0142" }),
    });
    expect(m).toEqual({ locked: "TR-0142", next: null, back: null });
  });
  it("never offers a skip, even if asked to", () => {
    const m = cardMoves({ stage: "sourcing", actions: actions({ next: "paid" as StageKey }) });
    expect(m.next).toBeNull();
  });
});

describe("canDropOn", () => {
  const card = {
    stage: "customs" as StageKey,
    actions: actions({ next: "inspection", back: "arrived" }),
  };
  it("allows only the next lane", () => {
    expect(canDropOn(card, "inspection")).toBe(true);
    expect(canDropOn(card, "reconditioning")).toBe(false);
    expect(canDropOn(card, "arrived")).toBe(false);
    expect(canDropOn({ ...card, actions: actions({ locked_by: "X" }) }, "inspection")).toBe(false);
  });
});

describe("phases", () => {
  it("groups stages by phase", () => {
    expect(stagesOf("shipping")).toEqual(["awaiting_pickup", "in_transit", "arrived"]);
    expect(stagesOf("preparing")).toEqual(["reconditioning"]);
    expect(phaseOf("inspection")).toBe("clearing");
    expect(nextPhase("clearing")).toBe("preparing");
    expect(nextPhase("selling")).toBeNull();
  });
  it("opens the board on the phase with the most stuck cars", () => {
    expect(
      defaultPhase([
        { key: "buying", stuck: 1, count: 7 },
        { key: "shipping", stuck: 2, count: 8 },
        { key: "clearing", stuck: 0, count: 5 },
      ]),
    ).toBe("shipping");
    expect(
      defaultPhase([
        { key: "buying", stuck: 0, count: 0 },
        { key: "shipping", stuck: 0, count: 3 },
      ]),
    ).toBe("shipping");
  });
});

describe("stuck badges and day labels", () => {
  it("formats them", () => {
    expect(stuckBadge(0)).toBeNull();
    expect(stuckBadge(2)).toBe("2 stuck");
    expect(daysLabel(8, 14)).toBe("8 / 14 d");
    expect(daysLabel(8, null)).toBe("8 d");
  });
});
