import { activitySchema, type Panel, type z } from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { api } from "../lib/api.ts";
import { useMe } from "../onboarding/queries.ts";
import { Face } from "../panel/face.tsx";
import { usePanel } from "../panel/queries.ts";

type News = z.infer<typeof activitySchema>;
const row =
  "flex min-h-12 items-start gap-3 rounded-md px-2 py-3 hover:bg-hover";
const heading = "mt-6 mb-1 px-2 text-sm font-medium text-ink-2";

export function TodayLink() {
  const { t } = useTranslation("dms");
  return (
    <Link
      to="/messages"
      hash="today"
      className="flex min-h-11 items-center rounded-sm px-2 text-sm font-semibold hover:bg-hover"
    >
      {t("today")}
    </Link>
  );
}

function Updates({ entries }: { entries: News }) {
  const { t } = useTranslation("dms");
  const spaces = useMe().data?.workspaces;
  return entries.map((item) => (
    <Link
      className={row}
      key={item.id}
      to="/w/$workspaceId/t/$threadId"
      params={{ workspaceId: item.workspaceId, threadId: item.threadId }}
    >
      <MemberAvatar member={item.author} size={34} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs text-ink-3">
          <strong className="text-sm text-ink">
            {item.author.displayName}
          </strong>{" "}
          ·{" "}
          {spaces?.find((s) => s.id === item.workspaceId)?.name ??
            t("page.title")}{" "}
          / {item.title}
        </div>
        <p className="line-clamp-2 text-sm text-ink-2 wrap-anywhere">
          {item.excerpt}
        </p>
      </div>
      <time className="num text-xs text-ink-3" dateTime={item.at}>
        {new Date(item.at).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })}
      </time>
    </Link>
  ));
}

function Pending({ panel }: { panel: Panel }) {
  const { t } = useTranslation(["panel", "dms"]);
  const spaces = useMe().data?.workspaces;
  return (
    <>
      {panel.needs.length > 0 && (
        <h2 className={heading}>
          {t("forYou")} · {panel.needs.length}
        </h2>
      )}
      {panel.needs.map((need) => (
        <Link
          key={need.kind === "approval" ? need.call.id : need.runId}
          className={row}
          to="/w/$workspaceId/t/$threadId"
          params={{ workspaceId: need.workspaceId, threadId: need.threadId }}
        >
          <Face agent={need.agent} />
          <div className="min-w-0 flex-1 text-sm">
            <b>{need.agent.name}</b> ·{" "}
            {spaces?.find((s) => s.id === need.workspaceId)?.name ??
              t("dms:page.title")}
            <p className="line-clamp-2 wrap-anywhere text-ink-2">
              {need.kind === "question"
                ? need.question
                : t("approval", { name: need.agent.name })}
            </p>
          </div>
          <span className="self-center text-sm font-medium text-warn">
            {need.kind === "question" ? t("answer") : t("see")}
          </span>
        </Link>
      ))}
      {panel.working.length > 0 && <h2 className={heading}>{t("working")}</h2>}
      {panel.working.map((item) => (
        <Link
          key={item.runId}
          className={row}
          to="/w/$workspaceId/t/$threadId"
          params={{ workspaceId: item.workspaceId, threadId: item.threadId }}
        >
          <Face agent={item.agent} />
          <span className="truncate text-sm">
            {item.agent.name} ·{" "}
            {spaces?.find((s) => s.id === item.workspaceId)?.name ??
              t("dms:page.title")}{" "}
            / {item.title}
          </span>
        </Link>
      ))}
    </>
  );
}

export function Today() {
  const { t } = useTranslation(["dms", "panel", "common", "shell"]);
  const [history, setHistory] = useState(false);
  const panel = usePanel();
  const news = useQuery({
    queryKey: ["panel", "activity"],
    queryFn: () => api("/api/panel/activity", activitySchema),
    refetchInterval: 30000,
  });
  const day = new Date().setHours(0, 0, 0, 0);
  const entries = news.data?.filter((item) => Date.parse(item.at) >= day) ?? [];
  const replies = entries.filter((item) => item.direct);
  const agents = entries.filter((item) => item.author.kind === "agent");
  const latest = [
    ...new Map(
      agents
        .reverse()
        .map((item) => [item.author.agentId ?? item.author.id, item]),
    ).values(),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <section className="mx-auto w-full max-w-3xl px-3 py-5 md:px-8 md:py-10">
      <div className="flex items-center justify-between px-2">
        <h1 className="text-2xl font-semibold tracking-tight">{t("today")}</h1>
        <Link to="/agents" className="btn btn-ghost">
          {t("shell:side.agents")}
        </Link>
      </div>
      <div className="mt-4 flex gap-5 border-b border-line px-2">
        {[false, true].map((past) => (
          <button
            type="button"
            className="min-h-11 border-b-2 border-transparent text-sm text-ink-2 aria-pressed:border-ink aria-pressed:text-ink"
            key={String(past)}
            aria-pressed={history === past}
            onClick={() => setHistory(past)}
          >
            {past ? t("history") : t("now")}
          </button>
        ))}
      </div>
      {news.isError || panel.isError ? (
        <p role="alert" className={heading}>
          {t("page.loadError")}
        </p>
      ) : news.isPending || panel.isPending ? (
        <p className={heading}>{t("common:loading")}</p>
      ) : history ? (
        news.data.length ? (
          <Updates entries={news.data} />
        ) : (
          <p className={heading}>{t("panel:calm")}</p>
        )
      ) : (
        <>
          <Pending panel={panel.data} />
          {replies.length > 0 && (
            <>
              <h2 className={heading}>{t("replies")}</h2>
              <Updates entries={replies} />
            </>
          )}
          {latest.length > 0 && (
            <>
              <h2 className={heading}>{t("work")}</h2>
              <Updates entries={latest} />
            </>
          )}
          {!entries.length &&
            !panel.data.needs.length &&
            !panel.data.working.length && (
              <p className={heading}>{t("panel:calm")}</p>
            )}
        </>
      )}
    </section>
  );
}
