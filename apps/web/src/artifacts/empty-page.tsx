import { useTranslation } from "react-i18next";

/** Over a page without boards: what to do with it (D-271). */
export function EmptyPage({
  agent,
  onAsk,
}: {
  agent: string;
  /** Undefined when nothing may be changed. */
  onAsk: (() => void) | undefined;
}) {
  const { t } = useTranslation("artifacts");
  return (
    <div className="m-nocap pointer-events-none absolute inset-0 z-10">
      <b>{t("design.pageEmpty")}</b>
      {onAsk ? (
        <button
          type="button"
          className="m-bt m-go pointer-events-auto"
          onClick={onAsk}
        >
          {t("design.pageAsk", { agent })}
        </button>
      ) : null}
    </div>
  );
}
