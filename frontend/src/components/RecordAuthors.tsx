import { useTranslation } from "react-i18next";
import { translate } from "../i18n";
import { formatDate } from "../lib/format";
import type { Authorship, Person } from "../lib/types";

export const personName = (person: Person | null): string =>
  person?.name ?? translate("common.sampleData");

export function RecordAuthors({
  record,
  className = "",
}: {
  record: Authorship;
  className?: string;
}) {
  const { t } = useTranslation();
  const added = t("authorship.added", {
    name: personName(record.created_by),
    date: formatDate(record.created_at),
  });
  const changed = t("authorship.changed", {
    name: personName(record.updated_by),
    date: formatDate(record.updated_at),
  });
  return (
    <p className={`text-[12px] text-muted ${className}`} data-testid="record-authors">
      {added} · {changed}
    </p>
  );
}
