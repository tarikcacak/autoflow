import { createContext, useContext, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useDashboard } from "../lib/queries";
import { APP_NAME } from "../lib/stages";
import { AddCarDialog } from "./AddCarDialog";
import { Copilot } from "./Copilot";
import { GlobalSearch } from "./GlobalSearch";
import { Icon } from "./Icon";
import { LanguagePicker } from "./LanguagePicker";
import { UserMenu } from "./UserMenu";

const NAV: [string, string, string][] = [
  ["/", "dashboard", "nav.dashboard"],
  ["/inventory", "inventory", "nav.inventory"],
  ["/pipeline", "pipeline", "nav.pipeline"],
  ["/shipments", "ship", "nav.shipments"],
  ["/customers", "customers", "nav.customers"],
  ["/leads", "leads", "nav.leads"],
  ["/suppliers", "suppliers", "nav.suppliers"],
];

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

export function Logo({ className = "text-white" }: { className?: string }) {
  return (
    <span className={`flex items-center gap-[10px] font-bold text-[17px] ${className}`}>
      <span
        className="w-8 h-8 rounded-[9px] grid place-items-center"
        style={{ background: "var(--sea-green)", color: "var(--midnight)" }}
      >
        <Icon name="car" className="!w-[22px] !h-[22px] [stroke-width:2]" />
      </span>
      {APP_NAME}
    </span>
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
    <header className="page-header">
      <div className="page-title">
        <h1 className="text-[24px] font-semibold text-strong leading-tight">{title}</h1>
        {sub && <div className="text-muted mt-[2px]">{sub}</div>}
      </div>
      {actions}
      <GlobalSearch />
      <div className="flex flex-none items-center gap-3 md:gap-[14px]">
        <LanguagePicker />
        <UserMenu />
        <Copilot />
      </div>
      <button className="btn primary" onClick={addCar}>
        <Icon name="plus" />
        {t("header.addCar")}
      </button>
    </header>
  );
}
