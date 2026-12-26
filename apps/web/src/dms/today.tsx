import { activitySchema, type Panel } from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { PageHead } from "../kit/page.tsx";
import { api } from "../lib/api.ts";
import { useMe } from "../onboarding/queries.ts";
import { usePanel } from "../panel/queries.ts";
import { usePersonQuestions } from "../people/people-queries.ts";
import { PersonQuestions } from "../people/person-questions.tsx";
import { ReportCard, useReportsIn } from "../representative/report-card.tsx";
import { Face } from "../shell/faces.tsx";
import { SpacePage } from "../shell/space-page.tsx";
import { useMainAgent } from "../shell/use-main-agent.ts";
import { FollowUps } from "./follow-up-card.tsx";
import { useFollowUps } from "./follow-up-queries.ts";
import { ApprovalNeed, QuestionNeed } from "./need-card.tsx";
import { RoleApprovalCard } from "./role-approval-card.tsx";
import type { News } from "./today-news.ts";
import { DoneToday, Planned, Working } from "./today-side.tsx";

const inSpace = <T extends { workspaceId: string }>(
  list: readonly T[],
  workspaceId: string,
) => list.filter((entry) => entry.workspaceId === workspaceId);

function Needs({ needs }: { needs: Panel["needs"] }) {
  return needs.map((need) => {
    if (need.kind === "question") {
      return <QuestionNeed key={need.runId} need={need} />;
    }
    return need.call.role ? (
      <RoleApprovalCard key={need.call.id} need={need} />
    ) : (
      <ApprovalNeed key={need.call.id} need={need} />
    );
  });
}

function Calm() {
  const { t } = useTranslation("dms");
  const main = useMainAgent()?.agent;
  return (
    <div className="m-calm" style={skin({ h: main?.appearance.hue })}>
      <div className="m-haze" />
      {main ? <Face who={main} size={92} mood="happy" /> : null}
      <h3>{t("settled")}</h3>
      <p>{t("settledText")}</p>
    </div>
  );
}

/** « Saturday 14 March, two answers to give ». */
function useDayLine(waiting: number) {
  const { t, i18n } = useTranslation("dms");
  const day = new Date().toLocaleDateString(i18n.language, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const line =
    waiting === 0 ? day : `${day}, ${t("toAnswer", { count: waiting })}`;
  return line.charAt(0).toLocaleUpperCase(i18n.language) + line.slice(1);
}

function Side({
  workspaceId,
  working,
  past,
  asked,
}: {
  workspaceId: string;
  working: Panel["working"];
  past: News;
  /** Runs already shown as something to answer. */
  asked: ReadonlySet<string>;
}) {
  const { t } = useTranslation("dms");
  const [week, setWeek] = useState(false);
  const midnight = new Date().setHours(0, 0, 0, 0);
  const today = past.filter(
    ({ at, runId }) => Date.parse(at) >= midnight && !asked.has(runId ?? ""),
  );
  return (
    <div>
      <Planned workspaceId={workspaceId} />
      <Working working={working} />
      {past.length === 0 ? null : (
        <DoneToday
          entries={week ? past : today}
          title={t(week ? "week" : "doneToday")}
          action={
            <button
              type="button"
              className="text-sm font-medium text-ink-3 hover:text-ink"
              onClick={() => setWeek(!week)}
            >
              {t(week ? "back" : "week")}
            </button>
          }
        />
      )}
    </div>
  );
}

/** What waits, what is planned and what was done in one space, and nowhere else. */
export function Today({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["dms", "common"]);
  const name = useMe().data?.user?.displayName ?? "";
  const panel = usePanel();
  const reported = useReportsIn(workspaceId);
  const news = useQuery({
    queryKey: ["panel", "activity"],
    queryFn: () => api("/api/panel/activity", activitySchema),
    refetchInterval: 30000,
  });
  const needs = inSpace(panel.data?.needs ?? [], workspaceId);
  const followUps = useFollowUps(workspaceId);
  const questions = usePersonQuestions(workspaceId);
  const waiting =
    needs.length +
    (followUps.data?.length ?? 0) +
    (questions.data?.length ?? 0);
  // « All is settled » is only said once every list has answered.
  const ready =
    panel.data && !news.isPending && followUps.data && questions.data;
  return (
    <SpacePage
      workspaceId={workspaceId}
      action={
        <Link
          to="/w/$workspaceId/agenda"
          params={{ workspaceId }}
          className="m-round"
          aria-label={t("openAgenda")}
        >
          <Icon name="cal" />
        </Link>
      }
    >
      <PageHead
        title={t("greeting", { name: name.split(" ")[0] })}
        text={useDayLine(waiting)}
      />
      {[news, panel, followUps, questions].some((one) => one.isError) ? (
        <p role="alert">{t("page.loadError")}</p>
      ) : null}
      <div className="m-tdy">
        <div>
          <ReportCard workspaceId={workspaceId} />
          {ready && waiting === 0 && !reported ? <Calm /> : null}
          <Needs needs={needs} />
          <FollowUps workspaceId={workspaceId} />
          <PersonQuestions workspaceId={workspaceId} />
        </div>
        <Side
          workspaceId={workspaceId}
          working={inSpace(panel.data?.working ?? [], workspaceId)}
          past={inSpace(news.data ?? [], workspaceId)}
          asked={new Set(needs.map(({ runId }) => runId))}
        />
      </div>
    </SpacePage>
  );
}
