import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { LANGUAGES, currentLanguage, isLanguage, setLanguage } from "../i18n";
import { api } from "../lib/api";
import { useDashboard } from "../lib/queries";
import { APP_NAME } from "../lib/stages";
import { applyTheme, initialTheme, type Theme } from "../lib/theme";
import type { Car, Page } from "../lib/types";
import { AddCarDialog } from "./AddCarDialog";
import { StageBadge } from "./Badge";
import { Icon } from "./Icon";

const NAV: [string, string, string][] = [
  ["/", "dashboard", "nav.dashboard"],
  ["/inventory", "inventory", "nav.inventory"],
  ["/pipeline", "pipeline", "nav.pipeline"],
  ["/shipments", "ship", "nav.shipments"],
  ["/customers", "customers", "nav.customers"],
  ["/leads", "leads", "nav.leads"],
  ["/suppliers", "suppliers", "nav.suppliers"],
];

const SEARCH_RESULTS_ID = "search-results";
const searchOptionId = (carId: number) => `search-option-${carId}`;

const AddCarCtx = createContext<() => void>(() => {});
export const useAddCar = () => useContext(AddCarCtx);

export function Layout() {
  const [addOpen, setAddOpen] = useState(false);
  const { pathname } = useLocation();
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const menuOpen = menuPath === pathname;
  const toggleMenu = () => setMenuPath(menuOpen ? null : pathname);
  return (
    <AddCarCtx.Provider value={() => setAddOpen(true)}>
      <div className="min-h-screen md:flex">
        <Sidebar open={menuOpen} onToggle={toggleMenu} />
        <main className="flex-1 min-w-0 flex flex-col gap-6 px-4 py-5 md:px-8 md:py-7 lg:px-9">
          <Outlet />
        </main>
      </div>
      <AddCarDialog open={addOpen} onOpenChange={setAddOpen} />
    </AddCarCtx.Provider>
  );
}

function Logo() {
  return (
    <div className="flex items-center gap-[10px] font-bold text-[17px] text-white">
      <span
        className="w-8 h-8 rounded-[9px] grid place-items-center"
        style={{ background: "var(--sea-green)", color: "var(--midnight)" }}
      >
        <Icon name="car" className="!w-[22px] !h-[22px] [stroke-width:2]" />
      </span>
      {APP_NAME}
    </div>
  );
}

function Sidebar({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  const dash = useDashboard();
  const stuck = dash.data?.stuck_total ?? 0;
  const links = (
    <>
      {NAV.map(([to, icon, label]) => (
        <NavLink
          key={to}
          to={to}
          end={to === "/"}
          className={({ isActive }) => `side-nav ${isActive ? "active" : ""}`}
        >
          <Icon name={icon} />
          {t(label)}
          {to === "/" && stuck > 0 && (
            <span className="cnt" aria-label={t("nav.stuckCars", { count: stuck })}>
              {stuck}
            </span>
          )}
        </NavLink>
      ))}
    </>
  );
  const settings = (
    <NavLink to="/settings" className={({ isActive }) => `side-nav ${isActive ? "active" : ""}`}>
      <Icon name="settings" />
      {t("nav.settings")}
    </NavLink>
  );
  return (
    <>
      {/* Laptop: a fixed sidebar. */}
      <aside
        className="hidden md:flex w-[220px] flex-none flex-col gap-[2px] px-[14px] py-[22px] sticky top-0 h-screen"
        style={{ background: "var(--side)" }}
      >
        <div className="px-[10px] pb-[26px]">
          <Logo />
        </div>
        <nav className="flex flex-col gap-[2px]" aria-label={t("nav.main")}>
          {links}
        </nav>
        <div className="flex-1" />
        {settings}
      </aside>
      {/* Phone: a top bar with a menu button. */}
      <div className="md:hidden sticky top-0 z-30" style={{ background: "var(--side)" }}>
        <div className="flex items-center justify-between px-4 py-3">
          <Logo />
          <button
            className="btn small"
            style={{ background: "rgb(205 216 219 / 10%)", color: "#fff" }}
            onClick={onToggle}
            aria-expanded={open}
            aria-label={t("nav.menu")}
          >
            <Icon name={open ? "x" : "menu"} />
            {stuck > 0 && !open && <span className="badge stuck !px-2 !py-0">{stuck}</span>}
          </button>
        </div>
        {open && (
          <nav className="flex flex-col gap-[2px] px-3 pb-3" aria-label={t("nav.main")}>
            {links}
            {settings}
          </nav>
        )}
      </div>
    </>
  );
}

export function PageHeader({
  title,
  sub,
  actions,
}: {
  title: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  const addCar = useAddCar();
  return (
    <header className="flex flex-wrap items-center gap-3 md:gap-[14px]">
      <div className="page-title">
        <h1 className="text-[24px] font-semibold text-strong leading-tight">{title}</h1>
        {sub && <div className="text-muted mt-[2px]">{sub}</div>}
      </div>
      {actions}
      <GlobalSearch />
      <LanguagePicker />
      <ThemeToggle />
      <button className="btn primary" onClick={addCar}>
        <Icon name="plus" />
        {t("header.addCar")}
      </button>
    </header>
  );
}

export function LanguagePicker() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const change = async (value: string) => {
    if (!isLanguage(value)) return;
    await setLanguage(value);
    await queryClient.invalidateQueries();
  };
  return (
    <div className="language-picker">
      <select
        className="input"
        value={currentLanguage()}
        onChange={(e) => void change(e.target.value)}
        aria-label={t("language.label")}
        title={t("language.label")}
        data-testid="language-picker"
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} lang={l.code}>
            {l.name}
          </option>
        ))}
      </select>
      <Icon name="chevron" className="language-picker-arrow" />
    </div>
  );
}

export function ThemeToggle() {
  const { t } = useTranslation();
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.classList.contains("dark") ? "dark" : initialTheme(),
  );
  const next: Theme = theme === "dark" ? "light" : "dark";
  const label = next === "dark" ? t("header.switchToDark") : t("header.switchToLight");
  return (
    <button
      className="w-10 h-10 rounded-[10px] grid place-items-center text-ink"
      style={{ background: "var(--panel)", boxShadow: "var(--shadow)" }}
      onClick={() => {
        applyTheme(next);
        setTheme(next);
      }}
      aria-label={label}
      title={label}
      data-theme={theme}
    >
      <Icon name={theme === "dark" ? "sun" : "moon"} />
    </button>
  );
}

/** Search by VIN, make or model. Enter opens the first match: two interactions from any page. */
function GlobalSearch() {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const nav = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  const term = q.trim();
  const results = useQuery({
    queryKey: ["search", term],
    queryFn: () => api.get<Page<Car>>("/cars", { q: term, status: "all", page_size: 8 }),
    enabled: term.length >= 2,
    staleTime: 5000,
  });
  const items = term.length >= 2 ? (results.data?.items ?? []) : [];

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const go = (car: Car) => {
    setOpen(false);
    setQ("");
    nav(`/cars/${car.id}`);
  };

  return (
    <div ref={ref} className="relative w-full sm:w-[300px] lg:w-[340px] order-last sm:order-none">
      <div
        className="flex items-center gap-[10px] rounded-[10px] px-[14px] py-[10px] text-muted"
        style={{ background: "var(--panel)", boxShadow: "var(--shadow)" }}
      >
        <Icon name="search" />
        <input
          className="bg-transparent border-0 outline-none flex-1 min-w-0 text-ink placeholder:text-muted"
          placeholder={t("header.searchPlaceholder")}
          aria-label={t("header.searchLabel")}
          role="combobox"
          aria-expanded={open && items.length > 0}
          aria-controls={SEARCH_RESULTS_ID}
          aria-activedescendant={items[active] ? searchOptionId(items[active].id) : undefined}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, items.length - 1));
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            }
            if (e.key === "Enter" && items[active]) go(items[active]);
            if (e.key === "Escape") setOpen(false);
          }}
        />
      </div>
      {open && term.length >= 2 && (
        <div
          id={SEARCH_RESULTS_ID}
          role="listbox"
          className="menu absolute left-0 right-0 top-[calc(100%+6px)]"
        >
          {items.length === 0 && !results.isFetching && (
            <div className="px-3 py-2 text-muted text-[13px]">{t("header.noMatch", { term })}</div>
          )}
          {items.map((c, i) => (
            <div
              key={c.id}
              id={searchOptionId(c.id)}
              role="option"
              tabIndex={-1}
              aria-selected={i === active}
              className="menu-item"
              data-highlighted={i === active ? "" : undefined}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                go(c);
              }}
            >
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-strong truncate">
                  {c.make} {c.model} <span className="text-muted font-normal">{c.year}</span>
                </div>
                <div className="mono text-[12px] text-muted">{c.vin ?? t("common.noVinYet")}</div>
              </div>
              {c.status === "dropped" ? (
                <span className="badge neutral">{t("common.dropped")}</span>
              ) : (
                <StageBadge stage={c.stage} short />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
