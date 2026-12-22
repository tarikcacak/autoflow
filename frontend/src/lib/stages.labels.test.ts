import { describe, expect, it } from "vitest";
import type { StageKey } from "./types";
import { defaultPhase, stageLabel, stagesOf } from "./stages";

describe("stage labels", () => {
  it("is empty without a stage and echoes unknown stages", () => {
    expect(stageLabel(null)).toBe("");
    expect(stageLabel("mystery" as StageKey)).toBe("mystery");
  });

  it("lists the stages of a phase in order", () => {
    expect(stagesOf("clearing")).toEqual(["customs", "inspection"]);
  });
});

describe("defaultPhase with an empty board", () => {
  it("opens on buying", () => {
    expect(defaultPhase([{ key: "selling", stuck: 0, count: 0 }])).toBe("buying");
    expect(defaultPhase([])).toBe("buying");
  });
});
