import type { DocumentDetail } from "@felis/shared";
import { useTranslation } from "react-i18next";

/** What the tab says while a file is being read or could not be read. */
export function FileStatusNotice({
  status,
}: {
  status: DocumentDetail["status"];
}) {
  const { t } = useTranslation("rooms");
  if (status === "pending") {
    return <p className="t2 text-sm">{t("library.files.pending")}</p>;
  }
  if (status === "failed") {
    return (
      <p role="alert" className="text-sm text-danger">
        {t("library.files.failed")}
      </p>
    );
  }
  return null;
}
