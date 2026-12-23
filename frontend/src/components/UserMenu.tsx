import * as Menu from "@radix-ui/react-dropdown-menu";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api";
import { signOut } from "../lib/auth";
import { THEME_CHOICES, applyTheme, isThemeChoice, savedThemeChoice } from "../lib/theme";
import type { Me } from "../lib/types";
import { Icon } from "./Icon";

const MENU_GAP_PX = 6;
const SCREEN_EDGE_GAP_PX = 8;

const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => api.get<Me>("/me") });

export function UserMenu() {
  const { t } = useTranslation();
  const { data: me, isError } = useMe();
  return (
    <Menu.Root>
      <Menu.Trigger
        className="grid h-[38px] w-[38px] flex-none cursor-pointer place-items-center rounded-full bg-[var(--cerulean-fill)] text-[13px] font-semibold text-white"
        aria-label={t("userMenu.label")}
      >
        {me?.initials}
        {isError && !me && <Icon name="customers" />}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          className="menu max-w-[280px]"
          align="end"
          sideOffset={MENU_GAP_PX}
          collisionPadding={SCREEN_EDGE_GAP_PX}
        >
          {me && <Person me={me} />}
          <ThemeChoices />
          <Menu.Item className="menu-item mt-2" onSelect={() => void signOut()}>
            {t("userMenu.signOut")}
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

function Person({ me }: { me: Me }) {
  return (
    <Menu.Label className="px-[10px] pt-2 pb-3 [overflow-wrap:anywhere]">
      <div className="font-semibold text-strong">{me.name ?? me.email}</div>
      {me.name && <div className="mt-[2px] text-[12px] text-muted">{me.email}</div>}
    </Menu.Label>
  );
}

function ThemeChoices() {
  const { t } = useTranslation();
  const [choice, setChoice] = useState(savedThemeChoice);
  const pick = (value: string) => {
    if (!isThemeChoice(value)) return;
    applyTheme(value);
    setChoice(value);
  };
  return (
    <Menu.RadioGroup value={choice} onValueChange={pick} aria-label={t("userMenu.theme")}>
      <Menu.Label className="px-[10px] py-1 text-[12px] font-semibold text-muted">
        {t("userMenu.theme")}
      </Menu.Label>
      {THEME_CHOICES.map((option) => (
        <Menu.RadioItem key={option} value={option} className="menu-item justify-between">
          {t(`userMenu.${option}`)}
          <Menu.ItemIndicator className="flex">
            <Icon name="check" className="!h-4 !w-4" />
          </Menu.ItemIndicator>
        </Menu.RadioItem>
      ))}
    </Menu.RadioGroup>
  );
}
