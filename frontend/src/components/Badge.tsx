import { translate } from "../i18n";
import { phaseOf, stageLabel, stageShort } from "../lib/stages";
import type { StageKey } from "../lib/types";

export function StageBadge({ stage, short }: { stage: StageKey; short?: boolean }) {
  return (
    <span className={`badge ${phaseOf(stage)}`}>
      {short ? stageShort(stage) : stageLabel(stage)}
    </span>
  );
}

export function StuckBadge({ count, label }: { count: number; label?: string }) {
  if (count <= 0) return null;
  return <span className="badge stuck">{label ?? translate("common.stuck", { count })}</span>;
}
