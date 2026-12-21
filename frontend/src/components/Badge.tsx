import { phaseOf, stageLabel } from "../lib/stages";
import type { StageKey } from "../lib/types";

export function StageBadge({ stage, short }: { stage: StageKey; short?: boolean }) {
  const label = stageLabel(stage);
  return <span className={`badge ${phaseOf(stage)}`}>{short ? label.split(" /")[0] : label}</span>;
}

export function StuckBadge({ count, label }: { count: number; label?: string }) {
  if (count <= 0) return null;
  return <span className="badge stuck">{label ?? `${count} stuck`}</span>;
}
