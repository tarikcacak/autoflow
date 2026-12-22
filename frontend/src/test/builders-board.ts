import { PHASES, STAGES, nextStage, phaseLabel, prevStage, stageLabel } from "../lib/stages";
import type { Board, BoardPhase, BoardStage, Card, StageKey, StuckCard } from "../lib/types";
import { buildActions, buildCard } from "./builders";

const STAGE_LIMIT_DAYS = 7;

export const buildCardIn = (stage: StageKey, over: Partial<Card> = {}): Card =>
  buildCard({
    stage,
    actions: buildActions({ next: nextStage(stage), back: prevStage(stage) }),
    ...over,
  });

const buildStage = (key: StageKey, cars: Card[]): BoardStage => {
  const info = STAGES.find((s) => s.key === key)!;
  return {
    key,
    label: stageLabel(key),
    phase: info.phase,
    limit: STAGE_LIMIT_DAYS,
    count: cars.length,
    stuck: cars.filter((c) => c.stuck).length,
    cars,
  };
};

const sumBy = (stages: BoardStage[], pick: (s: BoardStage) => number) =>
  stages.reduce((total, s) => total + pick(s), 0);

const buildPhase = (key: BoardPhase["key"], stages: BoardStage[]): BoardPhase => {
  const own = stages.filter((s) => s.phase === key);
  return {
    key,
    label: phaseLabel(key),
    count: sumBy(own, (s) => s.count),
    stuck: sumBy(own, (s) => s.stuck),
    stages: own.map((s) => s.key),
  };
};

export const buildFullBoard = (cards: Card[] = []): Board => {
  const stages = STAGES.map((s) =>
    buildStage(
      s.key,
      cards.filter((c) => c.stage === s.key),
    ),
  );
  return { stages, phases: PHASES.map((p) => buildPhase(p.key, stages)) };
};

export const buildStuckCard = (over: Partial<StuckCard> = {}): StuckCard => ({
  ...buildCard({ stuck: true, over: 3, days: 10 }),
  stage_label: "Purchased",
  phase: "buying",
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

export const buildDashboardBoard = (cards: Card[]) => {
  const board = buildFullBoard(cards);
  return { phases: board.phases, stages: board.stages.map(withoutCars), total_cars: cards.length };
};
