import type { Project } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../../app-views/queries.ts";
import { useProjectSessions } from "../../code/sessions-queries.ts";
import { errorText } from "../../settings/errors.ts";
import { DitherDefs } from "../../ui/dither.tsx";
import { useProjectActivity } from "../queries.ts";
import { CrewCard, FortnightCards } from "./bars-cards.tsx";
import { CalendarCard } from "./calendar-card.tsx";

function ClockIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="flex-none"
    >
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}

/** The project's figures, day by day: who worked, and how much. */
export function ActivitySection({
  workspaceId,
  project,
}: {
  workspaceId: string;
  project: Project;
}) {
  const { t } = useTranslation("projects");
  const sessions = useProjectSessions(workspaceId, project.id).data ?? [];
  const members = useSidebar(workspaceId).data?.members ?? [];
  const names = (memberId: string) =>
    members.find((member) => member.id === memberId)?.displayName ?? "?";
  const activity = useProjectActivity(workspaceId, project.id);
  if (activity.isError) {
    return (
      <p role="alert" className="text-sm text-danger">
        {errorText(activity.error)}
      </p>
    );
  }
  if (activity.data === undefined) return null;
  const hasActivity = activity.data.days.some(
    (day) => day.messages > 0 || day.turns > 0 || day.tokens > 0,
  );
  if (!hasActivity) {
    return (
      <p className="flex items-center gap-2.5 rounded-xl border border-line px-4 py-3.5 text-[13px] text-ink-3">
        <ClockIcon />
        {t("activity.emptyLine")}
      </p>
    );
  }
  return (
    <section className="flex min-w-0 flex-col gap-3.5">
      <DitherDefs />
      <CalendarCard activity={activity.data} names={names} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] gap-3.5">
        <FortnightCards activity={activity.data} />
        <CrewCard activity={activity.data} sessions={sessions} names={names} />
      </div>
    </section>
  );
}
