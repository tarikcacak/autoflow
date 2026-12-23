import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { translate } from "../i18n";
import { api } from "../lib/api";
import type {
  SearchCar,
  SearchCustomer,
  SearchLead,
  SearchResults,
  SearchShipment,
  SearchSupplier,
} from "../lib/types";
import { StageBadge } from "./Badge";
import { Icon } from "./Icon";

const SHORTEST_SEARCH = 2;
const LONGEST_SEARCH = 200;
const SEARCH_DELAY_MS = 250;
const PRIMARY_MOUSE_BUTTON = 0;

type SearchOption = { path: string; content: ReactNode };
type SearchGroup = { heading: string; options: SearchOption[] };

const optionsOf = <T extends { id: number }>(
  records: T[],
  pathOf: (id: number) => string,
  show: (record: T) => ReactNode,
): SearchOption[] => records.map((r) => ({ path: pathOf(r.id), content: show(r) }));

const groupsOf = (results: SearchResults): SearchGroup[] =>
  [
    {
      heading: "common.cars",
      options: optionsOf(
        results.cars,
        (id) => `/cars/${id}`,
        (car) => <CarResult car={car} />,
      ),
    },
    {
      heading: "nav.shipments",
      options: optionsOf(
        results.shipments,
        (id) => `/shipments/${id}`,
        (shipment) => <ShipmentResult shipment={shipment} />,
      ),
    },
    {
      heading: "nav.customers",
      options: optionsOf(
        results.customers,
        (id) => `/customers/${id}`,
        (customer) => <ContactResult contact={customer} />,
      ),
    },
    {
      heading: "nav.suppliers",
      options: optionsOf(
        results.suppliers,
        (id) => `/suppliers/${id}`,
        (supplier) => <ContactResult contact={supplier} />,
      ),
    },
    {
      heading: "nav.leads",
      options: optionsOf(
        results.leads,
        (id) => `/leads?lead=${id}`,
        (lead) => <LeadResult lead={lead} />,
      ),
    },
  ].filter((group) => group.options.length > 0);

function useSettledText(text: string): string {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(text), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [text]);
  return settled;
}

function useSearch(term: string) {
  const settledTerm = useSettledText(term);
  const isSearchable = term.length >= SHORTEST_SEARCH;
  const isCurrent = isSearchable && term === settledTerm;
  const query = useQuery({
    queryKey: ["search", settledTerm],
    queryFn: () => api.get<SearchResults>("/search", { q: settledTerm }),
    enabled: isCurrent,
  });
  return {
    isSearchable,
    groups: isCurrent && query.data ? groupsOf(query.data) : null,
    error: isCurrent && !query.data && !query.isFetching ? query.error : null,
    retry: query.refetch,
  };
}

function useHighlight(options: SearchOption[]) {
  const [path, setPath] = useState<string | null>(null);
  const highlighted = options.find((option) => option.path === path) ?? options.at(0);
  const neighbour = (step: number) => {
    const index = options.findIndex((option) => option === highlighted);
    return options[index + step] ?? highlighted;
  };
  return { highlighted, highlight: setPath, neighbour };
}

export function GlobalSearch() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const term = text.trim();
  const { isSearchable, groups, error, retry } = useSearch(term);

  const isShown = isOpen && isSearchable;
  const shownGroups = isShown && groups ? groups : [];
  const options = shownGroups.flatMap((group) => group.options);
  const { highlighted, highlight, neighbour } = useHighlight(options);
  const hasOptions = options.length > 0;
  const optionId = (path: string) => `${listId}${path}`;

  const openList = () => setIsOpen(true);
  const changeText = (typed: string) => {
    setText(typed);
    highlight(null);
    openList();
  };
  const openResult = (path: string) => {
    setIsOpen(false);
    setText("");
    highlight(null);
    navigate(path);
  };
  const moveHighlight = (step: number) => {
    openList();
    const target = neighbour(step);
    if (!target) return;
    highlight(target.path);
    document.getElementById(optionId(target.path))?.scrollIntoView({ block: "nearest" });
  };
  const searchAgain = () => {
    inputRef.current?.focus();
    void retry();
  };

  const keyActions: Record<string, () => void> = {
    ArrowDown: () => moveHighlight(1),
    ArrowUp: () => moveHighlight(-1),
    Enter: () => highlighted && openResult(highlighted.path),
    Escape: () => setIsOpen(false),
  };
  const handleKey = (event: KeyboardEvent) => {
    const act = keyActions[event.key];
    if (!act) return;
    event.preventDefault();
    act();
  };

  return (
    <div
      className="relative w-full sm:w-[300px] lg:w-[340px] order-last sm:order-none"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
      }}
    >
      <div
        className="flex items-center gap-[10px] rounded-[10px] px-[14px] py-[10px] text-muted"
        style={{ background: "var(--panel)", boxShadow: "var(--shadow)" }}
      >
        <Icon name="search" />
        <input
          ref={inputRef}
          className="bg-transparent border-0 outline-none flex-1 min-w-0 text-ink placeholder:text-muted"
          placeholder={t("search.placeholder")}
          aria-label={t("search.placeholder")}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={hasOptions}
          aria-controls={listId}
          aria-activedescendant={highlighted && optionId(highlighted.path)}
          autoComplete="off"
          maxLength={LONGEST_SEARCH}
          value={text}
          onChange={(event) => changeText(event.target.value)}
          onFocus={openList}
          onClick={openList}
          onKeyDown={handleKey}
        />
      </div>
      <div
        tabIndex={-1}
        className={
          isShown
            ? "menu absolute left-0 right-0 top-[calc(100%+6px)] max-h-[60vh] overflow-y-auto overscroll-contain"
            : undefined
        }
      >
        <div aria-live="polite">
          {isShown && !error && !hasOptions && (
            <div className="px-3 py-2 text-muted text-[13px] wrap-anywhere">
              {groups ? t("search.noMatch", { term }) : `${t("common.loading")}…`}
            </div>
          )}
        </div>
        {isShown && error && <SearchError message={error.message} onRetry={searchAgain} />}
        {hasOptions && (
          <div
            id={listId}
            role="listbox"
            tabIndex={-1}
            aria-label={t("search.results")}
            onMouseDown={(event) => event.preventDefault()}
          >
            {shownGroups.map((group) => (
              <ResultGroup key={group.heading} heading={t(group.heading)}>
                {group.options.map((option) => (
                  <div
                    key={option.path}
                    id={optionId(option.path)}
                    role="option"
                    tabIndex={-1}
                    aria-selected={option === highlighted}
                    className="menu-item scroll-mt-8"
                    data-highlighted={option === highlighted ? "" : undefined}
                    onMouseMove={() => highlight(option.path)}
                    onMouseDown={(event) => {
                      if (event.button === PRIMARY_MOUSE_BUTTON) openResult(option.path);
                    }}
                  >
                    {option.content}
                  </div>
                ))}
              </ResultGroup>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function SearchError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-start gap-2 px-3 py-2 text-[13px]" role="alert">
      <span className="text-over">{message}</span>
      <button className="btn ghost small" onClick={onRetry}>
        {t("common.tryAgain")}
      </button>
    </div>
  );
}

function ResultGroup({ heading, children }: { heading: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <div role="group" aria-labelledby={headingId}>
      <div id={headingId} className="px-[10px] pt-2 pb-1 text-[12px] font-semibold text-muted">
        {heading}
      </div>
      {children}
    </div>
  );
}

function Result({
  title,
  detail,
  badge,
}: {
  title: ReactNode;
  detail?: ReactNode;
  badge?: ReactNode;
}) {
  return (
    <>
      <div className="flex-1 min-w-0 wrap-anywhere">
        <div className="font-semibold text-strong">{title}</div>
        {detail && <div className="text-[12px] text-muted">{detail}</div>}
      </div>
      {badge}
    </>
  );
}

const NeutralBadge = ({ label }: { label: string }) => (
  <span className="badge neutral">{label}</span>
);

function CarResult({ car }: { car: SearchCar }) {
  const isDropped = car.status === "dropped";
  return (
    <Result
      title={
        <>
          {car.make} {car.model} <span className="text-muted font-normal">{car.year}</span>
        </>
      }
      detail={<span className="mono">{car.vin ?? translate("common.noVinYet")}</span>}
      badge={
        isDropped ? (
          <NeutralBadge label={translate("common.dropped")} />
        ) : (
          <StageBadge stage={car.stage} short />
        )
      }
    />
  );
}

const ShipmentResult = ({ shipment }: { shipment: SearchShipment }) => (
  <Result
    title={<span className="mono">{shipment.reference}</span>}
    detail={shipment.carrier}
    badge={<StageBadge stage={shipment.stage} short />}
  />
);

const ContactResult = ({ contact }: { contact: SearchCustomer | SearchSupplier }) => (
  <Result title={contact.name} detail={contact.phone || contact.email} />
);

const LeadResult = ({ lead }: { lead: SearchLead }) => (
  <Result
    title={lead.customer.name}
    detail={lead.car?.label}
    badge={<NeutralBadge label={translate(`leadStatuses.${lead.status}`)} />}
  />
);
