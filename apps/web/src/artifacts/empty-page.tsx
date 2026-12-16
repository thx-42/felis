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
    <div className="pointer-events-none absolute inset-0 grid place-content-center justify-items-center gap-3 p-4 text-center">
      <p className="t3 text-sm">{t("design.pageEmpty")}</p>
      {onAsk ? (
        <button
          type="button"
          className="btn btn-sm pointer-events-auto"
          onClick={onAsk}
        >
          {t("design.pageAsk", { agent })}
        </button>
      ) : null}
    </div>
  );
}
