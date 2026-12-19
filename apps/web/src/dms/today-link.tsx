import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { usePanel } from "../panel/queries.ts";
import { TodayIcon } from "../workflows/space-icon.tsx";

export function TodayLink({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["dms", "panel"]);
  const needs =
    usePanel().data?.needs.filter((need) => need.workspaceId === workspaceId)
      .length ?? 0;
  return (
    <Link
      to="/w/$workspaceId/today"
      params={{ workspaceId }}
      className="col-span-2 mb-1 flex min-h-12 items-center gap-2 rounded-lg bg-accent/10 px-3 text-sm font-semibold text-ink no-underline hover:bg-accent/15 aria-current:bg-accent/20 md:min-h-10"
    >
      <span className="text-accent">
        <TodayIcon />
      </span>
      <span>{t("dms:today")}</span>
      {needs > 0 ? (
        <span className="ml-auto rounded-full bg-warn/15 px-2 py-0.5 text-xs font-semibold text-warn">
          <span className="sr-only">{t("panel:forYou")} </span>
          {needs}
        </span>
      ) : null}
    </Link>
  );
}
