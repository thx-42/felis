import { useTranslation } from "react-i18next";

/** A dot: something was said here and not read yet. */
export function UnreadDot({ count }: { count: number }) {
  const { t } = useTranslation("dms");
  if (count <= 0) return null;
  return (
    <span className="m-dot" role="status" aria-label={t("unread", { count })} />
  );
}
