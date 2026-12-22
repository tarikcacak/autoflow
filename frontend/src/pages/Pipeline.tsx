import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { PageHeader } from "../components/Layout";
import { Icon } from "../components/Icon";
import { useMoves } from "../components/MoveController";
import { ErrorBox, Loading } from "../components/States";
import { api } from "../lib/api";
import { useAction, useBoard } from "../lib/queries";
import {
  PHASES,
  canDropOn,
  cardMoves,
  daysLabel,
  defaultPhase,
  nextPhase,
  nextStage,
  phaseLabel,
  stageLabel,
} from "../lib/stages";
import type { Board, BoardStage, Card, PhaseKey, StageKey } from "../lib/types";

export function Pipeline() {
  const { t } = useTranslation();
  const { data, error, isLoading, refetch } = useBoard();
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get("phase") as PhaseKey | null;
  const phase: PhaseKey | null =
    fromUrl && PHASES.some((p) => p.key === fromUrl)
      ? fromUrl
      : data
        ? defaultPhase(data.phases)
        : null;
  const setPhase = (p: PhaseKey) => setParams({ phase: p }, { replace: false });

  return (
    <>
      <PageHeader title={t("pipeline.title")} sub={t("pipeline.sub")} />
      {isLoading && <Loading />}
      {error && <ErrorBox error={error} retry={refetch} />}
      {data && phase && <BoardView board={data} phase={phase} setPhase={setPhase} />}
    </>
  );
}

function BoardView({
  board,
  phase,
  setPhase,
}: {
  board: Board;
  phase: PhaseKey;
  setPhase: (p: PhaseKey) => void;
}) {
  const { t } = useTranslation();
  const { move } = useMoves();
  const [dragging, setDragging] = useState<Card | null>(null);
  const [mobileStage, setMobileStage] = useState<StageKey | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const lanes = board.stages.filter((s) => s.phase === phase);
  const lastLane = lanes[lanes.length - 1];
  const np = nextPhase(phase);
  const npInfo = np ? board.phases.find((p) => p.key === np)! : null;
  const npFirstStage = np ? board.stages.find((s) => s.phase === np)! : null;
  const shownMobile = lanes.find((l) => l.key === mobileStage) ?? lanes[0];

  const onDragStart = (e: DragStartEvent) =>
    setDragging((e.active.data.current?.card as Card) ?? null);
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const card = e.active.data.current?.card as Card | undefined;
    const over = e.over?.id ? String(e.over.id) : null;
    if (!card || !over) return;
    if (over.startsWith("lane:")) {
      const target = over.slice(5) as StageKey;
      if (canDropOn(card, target)) move(card, target);
    } else if (over.startsWith("tab:")) {
      const target = nextStage(card.stage);
      if (target && over === `tab:${np}` && card.stage === lastLane.key && canDropOn(card, target))
        move(card, target);
    }
  };

  return (
    <DndContext
      sensors={sensors}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(null)}
    >
      <div className="tabs-row" role="tablist" aria-label={t("pipeline.phases")}>
        {board.phases.map((p) => (
          <PhaseTab
            key={p.key}
            phase={p}
            selected={p.key === phase}
            onSelect={() => {
              setPhase(p.key);
              setMobileStage(null);
            }}
            dropActive={
              !!dragging &&
              p.key === np &&
              dragging.stage === lastLane.key &&
              canDropOn(dragging, npFirstStage!.key)
            }
          />
        ))}
      </div>

      {lanes.length > 1 && (
        <label className="md:hidden field">
          <span className="field-label">{t("common.stage")}</span>
          <select
            className="input"
            value={shownMobile.key}
            onChange={(e) => setMobileStage(e.target.value as StageKey)}
          >
            {lanes.map((l) => (
              <option key={l.key} value={l.key}>
                {stageLabel(l.key)} ({l.count})
              </option>
            ))}
          </select>
        </label>
      )}

      <div
        className="grid gap-5 flex-1 items-start md:items-stretch grid-cols-1 md:[grid-template-columns:var(--lanes)]"
        style={{ ["--lanes" as string]: `repeat(${lanes.length}, minmax(0, 1fr))` }}
        data-lanes={lanes.length}
      >
        {lanes.map((lane) => (
          <div
            key={lane.key}
            className={lane.key === shownMobile.key ? "contents" : "hidden md:contents"}
          >
            <Lane
              lane={lane}
              dragging={dragging}
              isLast={lane.key === lastLane.key}
              nextHint={
                lane.key === lastLane.key && npInfo && npFirstStage
                  ? t("pipeline.nextHint", {
                      phase: phaseLabel(npInfo.key),
                      stage: stageLabel(npFirstStage.key),
                      count: npFirstStage.count,
                    })
                  : null
              }
            />
          </div>
        ))}
      </div>
      <DragOverlay>{dragging ? <CardView card={dragging} overlay /> : null}</DragOverlay>
    </DndContext>
  );
}

function PhaseTab({
  phase,
  selected,
  onSelect,
  dropActive,
}: {
  phase: Board["phases"][number];
  selected: boolean;
  onSelect: () => void;
  dropActive: boolean;
}) {
  const { t } = useTranslation();
  const { setNodeRef, isOver } = useDroppable({ id: `tab:${phase.key}` });
  return (
    <button
      ref={setNodeRef}
      role="tab"
      aria-selected={selected}
      onClick={onSelect}
      className="tab-btn flex-1 min-w-[150px]"
      style={{
        ...(selected ? { background: `var(--${phase.key}-tint)` } : {}),
        ...(dropActive
          ? { boxShadow: `inset 0 0 0 2px ${isOver ? "var(--sea-green)" : "var(--input-ring)"}` }
          : {}),
      }}
      data-testid={`tab-${phase.key}`}
    >
      <i className={`dot ${phase.key}`} />
      {phaseLabel(phase.key)}
      {phase.stuck > 0 && (
        <span
          className="badge stuck !px-[7px] !py-[1px] mono !text-[11px] !font-medium"
          aria-label={t("common.stuck", { count: phase.stuck })}
        >
          {phase.stuck}
        </span>
      )}
      <span className="ml-auto mono text-[12px] font-medium">{phase.count}</span>
    </button>
  );
}

function Lane({
  lane,
  dragging,
  nextHint,
}: {
  lane: BoardStage;
  dragging: Card | null;
  isLast: boolean;
  nextHint: string | null;
}) {
  const { t } = useTranslation();
  const { setNodeRef, isOver } = useDroppable({ id: `lane:${lane.key}` });
  const canDrop = !!dragging && canDropOn(dragging, lane.key);
  const groups: { ref: string | null; shipmentId: number | null; cars: Card[] }[] = [];
  for (const c of lane.cars) {
    const ref = c.shipment?.reference ?? null;
    const g = ref ? groups.find((x) => x.ref === ref) : null;
    if (g) g.cars.push(c);
    else groups.push({ ref, shipmentId: c.shipment?.id ?? null, cars: [c] });
  }
  groups.sort((a, b) => (a.ref ? 0 : 1) - (b.ref ? 0 : 1));
  const free = groups.filter((g) => !g.ref).flatMap((g) => g.cars);
  const shipments = groups.filter((g) => g.ref);

  return (
    <section
      ref={setNodeRef}
      className={`lane ${canDrop ? "drop-ok" : ""}`}
      style={canDrop && isOver ? { background: "var(--selling-tint)" } : undefined}
      aria-label={t("pipeline.laneAria", { stage: stageLabel(lane.key), count: lane.count })}
      data-testid={`lane-${lane.key}`}
    >
      <div className="flex items-center gap-[10px]">
        <i className={`dot ${lane.phase}`} />
        <b className="text-[16px] text-strong">{stageLabel(lane.key)}</b>
        <span className="mono text-muted">{lane.count}</span>
        <span className="ml-auto text-[12px] text-muted inline-flex gap-[6px] items-center whitespace-nowrap">
          <Icon name="clock" className="!w-[14px] !h-[14px]" />
          {lane.limit === null ? t("pipeline.noLimit") : t("pipeline.limit", { count: lane.limit })}
        </span>
      </div>
      {shipments.map((g) => (
        <ShipmentGroup
          key={g.ref}
          reference={g.ref!}
          shipmentId={g.shipmentId!}
          stage={lane.key}
          cars={g.cars}
        />
      ))}
      {free.map((c) => (
        <DraggableCard key={c.id} card={c} />
      ))}
      {lane.count === 0 && (
        <p className="text-muted text-[13px] text-center py-4 font-serif text-[17px]">
          {t("pipeline.noCars")}
        </p>
      )}
      {nextHint && (
        <div
          className="mt-auto rounded-xl p-3 text-muted text-[12px] text-center"
          style={{ background: "var(--lane)" }}
        >
          {nextHint}
        </div>
      )}
    </section>
  );
}

function ShipmentGroup({
  reference,
  shipmentId,
  stage,
  cars,
}: {
  reference: string;
  shipmentId: number;
  stage: StageKey;
  cars: Card[];
}) {
  const { t } = useTranslation();
  const to = nextStage(stage)!;
  const action = useAction(() => api.post(`/shipments/${shipmentId}/move`, { to_stage: to }), {
    success: t("pipeline.shipmentMoved", {
      reference,
      stage: stageLabel(to),
      count: cars.length,
    }),
  });
  return (
    <div className="group" data-testid={`shipment-${reference}`}>
      <div className="flex items-center gap-2 text-[12px] font-semibold px-1 py-[2px] text-shipping">
        <Icon name="ship" className="!w-[14px] !h-[14px]" />
        <Link to={`/shipments/${shipmentId}`} className="plain hover:underline">
          {t("pipeline.shipmentGroup", { reference, count: cars.length })}
        </Link>
        {(stage === "awaiting_pickup" || stage === "in_transit") && (
          <button
            className="btn info small ml-auto"
            onClick={() => action.mutate(undefined)}
            disabled={action.isPending}
          >
            {t(`markStage.${to}`)} <Icon name="arrow" />
          </button>
        )}
      </div>
      {cars.map((c) => (
        <DraggableCard key={c.id} card={c} />
      ))}
    </div>
  );
}

function DraggableCard({ card }: { card: Card }) {
  const { t } = useTranslation();
  const m = cardMoves(card);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `car:${card.id}`,
    data: { card },
    disabled: !m.next,
  });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      role="group"
      aria-roledescription={t("pipeline.cardRole")}
      className={m.next ? "cursor-grab active:cursor-grabbing touch-none" : ""}
      style={{ opacity: isDragging ? 0.4 : 1 }}
    >
      <CardView card={card} />
    </div>
  );
}

function CardView({ card, overlay }: { card: Card; overlay?: boolean }) {
  const { t } = useTranslation();
  const { move, busy } = useMoves();
  const nav = useNavigate();
  const m = cardMoves(card);
  return (
    <article
      className={`card ${card.stuck ? "stuck" : ""}`}
      style={overlay ? { boxShadow: "0 10px 30px rgb(7 59 76 / 25%)" } : undefined}
      data-testid={`card-${card.id}`}
      data-stuck={card.stuck ? "true" : "false"}
    >
      <button
        className="text-left font-semibold text-strong bg-transparent border-0 p-0 cursor-pointer font-[inherit] hover:underline"
        onClick={() => nav(`/cars/${card.id}`)}
      >
        {card.make} {card.model} <small className="text-muted font-normal">{card.year}</small>
      </button>
      <span
        className={`mono text-[12px] text-right ${card.stuck ? "text-over" : "text-muted"}`}
        title={card.stuck ? t("pipeline.overLimit", { count: card.over }) : undefined}
      >
        {daysLabel(card.days, card.limit)}
      </span>
      <span className="col-span-2 flex gap-3 text-[12px] text-muted items-center flex-wrap">
        <span className="mono text-ink">
          {card.vin_tail ? `…${card.vin_tail}` : t("common.noVin")}
        </span>
        {card.location && (
          <span className="inline-flex gap-1 items-center">
            <Icon name="pin" className="!w-[13px] !h-[13px]" />
            {card.location}
          </span>
        )}
      </span>
      <div
        className="col-span-2 flex justify-between items-center mt-1 gap-2"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {m.locked ? (
          <span className="text-[12px] text-muted inline-flex gap-[6px] items-center">
            <Icon name="lock" className="!w-[13px] !h-[13px]" />
            {t("pipeline.movesWithShipment")}
          </span>
        ) : (
          <>
            {m.back ? (
              <button className="link" disabled={busy} onClick={() => move(card, m.back!.stage)}>
                {m.back.cancel
                  ? t("pipeline.cancelReservation")
                  : t("pipeline.backTo", { stage: m.back.label })}
              </button>
            ) : (
              <span />
            )}
            {m.next && (
              <button
                className="btn primary small"
                disabled={busy}
                onClick={() => move(card, m.next!.stage)}
              >
                {m.next.label} <Icon name="arrow" />
              </button>
            )}
          </>
        )}
      </div>
    </article>
  );
}
