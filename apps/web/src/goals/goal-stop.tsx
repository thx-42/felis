import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import type { useGoalAction } from "./goal-queries.ts";

/** Stops a goal for good, once it was said what stays. */
export function StopGoal({
  action,
  className = "m-bt m-sm",
}: {
  action: ReturnType<typeof useGoalAction>;
  className?: string;
}) {
  const { t } = useTranslation("goals");
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => setAsking(true)}
      >
        {t("stop")}
      </button>
      {asking ? (
        <FormDialog
          danger
          title={t("stopTitle")}
          submitLabel={t("stop")}
          cancelLabel={t("goOn")}
          state={action}
          onSubmit={() =>
            action.mutate(
              { kind: "stop" },
              { onSuccess: () => setAsking(false) },
            )
          }
          onClose={() => setAsking(false)}
        >
          <p className="text-ink-2">{t("stopText")}</p>
        </FormDialog>
      ) : null}
    </>
  );
}
