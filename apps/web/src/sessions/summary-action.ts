import { newSummaryCharacters, summaryMinimum } from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { threadQuery } from "../chat/thread-query.ts";
import { currentLocale } from "../i18n/i18n.ts";
import { ApiError } from "../lib/api.ts";
import { useSummarize } from "./queries.ts";

export function useSummaryAction(workspaceId: string, threadId: string) {
  const { t } = useTranslation("chat");
  const summarize = useSummarize(workspaceId, threadId);
  const { data } = useQuery({ ...threadQuery(threadId), enabled: false });
  const current = newSummaryCharacters(
    data?.messages ?? [],
    data?.summarizedThrough,
  );
  const last =
    data?.summarizedAt &&
    t("sessions.lastSummary", {
      date: new Intl.DateTimeFormat(currentLocale(), {
        dateStyle: "short",
        timeStyle: "short",
      }).format(new Date(data.summarizedAt)),
    });
  const progress = t("sessions.summaryProgress", {
    current,
    minimum: summaryMinimum,
  });
  const disabled = summarize.isPending || current < summaryMinimum;
  const label = summarize.isPending
    ? t("sessions.summarizing")
    : t("sessions.summarize");
  const info = [last, current < summaryMinimum && progress]
    .filter(Boolean)
    .join(" · ");
  const confirm = () =>
    window.confirm(
      [info, t("sessions.confirmSummary")].filter(Boolean).join("\n"),
    );
  const run = () => {
    if (!disabled && confirm()) summarize.mutate();
  };
  const command = async () => {
    if (disabled)
      throw new ApiError(
        "SUMMARY_UNAVAILABLE",
        summarize.isPending ? label : info,
        409,
      );
    if (confirm()) await summarize.mutateAsync();
  };
  return { label, info, disabled, run, command, error: summarize.error };
}
