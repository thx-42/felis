import type { DocumentDetail } from "@felis/shared";
import { useTranslation } from "react-i18next";

/** The file itself can be shown, classified or not. */
export function isReadable(status: DocumentDetail["status"]): boolean {
  return status !== "pending" && status !== "failed";
}

/** What the tab says of a file not read and classified yet, or that could not be. */
export function FileStatusNotice({
  status,
}: {
  status: DocumentDetail["status"];
}) {
  const { t } = useTranslation("rooms");
  if (status === "pending") {
    return <p className="t2 text-sm">{t("library.files.pending")}</p>;
  }
  if (status === "waiting" || status === "unclassified") {
    return <p className="t2 text-sm">{t(`library.files.${status}`)}</p>;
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
