import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LANGUAGES, currentLanguage, isLanguage, setLanguage } from "../i18n";
import { Icon } from "./Icon";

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
