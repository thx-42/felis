import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { useAskPersonal, usePersonalAgent } from "../status/queries.ts";
import { entryTitle, problemText } from "./trace-export.ts";
import type { TracePoint } from "./trace-model.ts";

/** Asks the reader's personal agent why this step went wrong. */
export function AskWhy({ point }: { point: TracePoint }) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const agent = usePersonalAgent();
  const ask = useAskPersonal();
  if (point.issues.length === 0) return null;
  const problem = point.issues
    .map((issue) => problemText(issue, locale))
    .join(" ");
  const title = entryTitle(point.entry, locale);
  function askWhy(): void {
    if (agent === undefined) return;
    ask.mutate({
      agent,
      bodyMd: t("detail.askQuestion", { title, problem }),
    });
  }
  return (
    <>
      <button
        type="button"
        className="m-bt m-sm"
        disabled={agent === undefined || ask.isPending}
        onClick={askWhy}
      >
        {t("detail.askWhy")}
      </button>
      {ask.error === null ? null : (
        <span role="alert" className="m-err-text">
          {ask.error.message || t("detail.askFailed")}
        </span>
      )}
    </>
  );
}
