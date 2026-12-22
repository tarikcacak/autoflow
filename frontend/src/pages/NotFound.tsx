import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { PageHeader } from "../components/Layout";
import { Empty } from "../components/States";

export function NotFound() {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={t("notFound.title")} />
      <div className="panel">
        <Empty>{t("notFound.text")}</Empty>
        <div className="text-center">
          <Link className="btn ghost" to="/">
            {t("notFound.home")}
          </Link>
        </div>
      </div>
    </>
  );
}
