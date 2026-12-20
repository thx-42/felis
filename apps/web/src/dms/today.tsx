import { activitySchema, type Panel, type z } from "@felis/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { Composer } from "../chat/composer.tsx";
import { useThreadActions } from "../chat/use-thread.ts";
import { api } from "../lib/api.ts";
import { Face } from "../panel/face.tsx";
import { usePanel } from "../panel/queries.ts";
import { PersonQuestions } from "../people/person-questions.tsx";
import { FollowUps } from "./follow-up-card.tsx";
import { RoleApprovalCard } from "./role-approval-card.tsx";
import { topicSummary } from "./topic-summary.ts";

type News = z.infer<typeof activitySchema>;
const row =
  "flex min-h-12 items-start gap-3 rounded-md px-2 py-3 hover:bg-hover";
const heading = "mt-7 mb-2 px-2 text-sm font-semibold text-ink";

function Updates({
  entries,
  history = false,
}: {
  entries: News;
  history?: boolean;
}) {
  const { i18n } = useTranslation();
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
          · {item.title}
        </div>
        <p className="line-clamp-2 text-sm whitespace-pre-line text-ink-2 wrap-anywhere">
          {item.excerpt}
        </p>
      </div>
      <time className="num text-xs text-ink-3" dateTime={item.at}>
        {new Date(item.at).toLocaleString(i18n.language, {
          ...(history && { day: "numeric", month: "short" }),
          hour: "2-digit",
          minute: "2-digit",
        })}
      </time>
    </Link>
  ));
}

type Need = Panel["needs"][number];

function Answer({ need }: { need: Extract<Need, { kind: "question" }> }) {
  const { post } = useThreadActions(need.threadId);
  const cache = useQueryClient();
  return (
    <Composer
      embedded
      label={need.agent.name}
      choices={need.card}
      draftKey={`today:${need.runId}`}
      onSend={async (body, mentions, options) => {
        await post(body, mentions, options);
        await cache.invalidateQueries({ queryKey: ["panel"] });
      }}
    />
  );
}

function Summary({ panel }: { panel: Panel }) {
  const { t } = useTranslation(["dms", "panel"]);
  const count = new Set(panel.working.map((item) => item.agent.memberId)).size;
  const parts = [
    panel.needs.length ? t("waiting", { count: panel.needs.length }) : null,
    count ? t("panel:atWork", { count }) : null,
  ].filter(Boolean);
  return parts.length ? (
    <p className="mt-1 px-2 text-sm text-ink-2">{parts.join(" · ")}</p>
  ) : null;
}

function Pending({ panel }: { panel: Panel }) {
  const { t } = useTranslation("panel");
  const [selected, select] = useState<string>();
  const active =
    panel.needs.find((n) => n.runId === selected) ??
    panel.needs.find((n) => n.kind === "question" && n.card && !n.card.looks);
  return (
    <>
      {panel.needs.length > 0 && (
        <h2 className={heading}>
          <span className="dot warn inline-block" aria-hidden="true" />{" "}
          {t("forYou")}
        </h2>
      )}
      {panel.needs.map((need) => {
        if (need.kind === "approval" && need.call.role) {
          return (
            <RoleApprovalCard key={need.call.id} need={need} className="mb-3" />
          );
        }
        const inline =
          need.kind === "question" && need.card && !need.card.looks;
        const expanded = inline && active === need;
        return (
          <div
            key={need.kind === "approval" ? need.call.id : need.runId}
            className="mb-3 rounded-lg border border-line bg-surface/60 p-1 focus-within:border-accent/60"
          >
            <div className={row}>
              <Face agent={need.agent} />
              <Link
                className="min-w-0 flex-1 text-sm hover:underline"
                to="/w/$workspaceId/t/$threadId"
                params={{
                  workspaceId: need.workspaceId,
                  threadId: need.threadId,
                }}
              >
                <b>{need.agent.name}</b>
                {!expanded && (
                  <p className="line-clamp-2 wrap-anywhere text-ink-2">
                    {need.kind === "question"
                      ? need.question
                      : t("approval", { name: need.agent.name })}
                  </p>
                )}
              </Link>
              {inline && !expanded && (
                <button
                  type="button"
                  className="btn min-h-11"
                  onClick={() => select(need.runId)}
                >
                  {t("answer")}
                </button>
              )}
              {!inline && (
                <Link
                  className="btn min-h-11"
                  to="/w/$workspaceId/t/$threadId"
                  params={{
                    workspaceId: need.workspaceId,
                    threadId: need.threadId,
                  }}
                >
                  {t("see")}
                </Link>
              )}
            </div>
            {expanded && <Answer need={need} />}
          </div>
        );
      })}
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
            {item.agent.name} · {item.title}
          </span>
        </Link>
      ))}
    </>
  );
}

// Activity arrives newest first. Keep the full sequence in History.
function newest(entries: News, key: (entry: News[number]) => string) {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    const id = key(entry);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function summarizeTopic(
  messages: News,
  item: News[number],
  sentences: Intl.Segmenter,
  t: ReturnType<typeof useTranslation<"dms">>["t"],
) {
  const topic = messages.filter((m) => m.threadId === item.threadId);
  const actions = [...new Set(topic.flatMap((m) => m.actions ?? []))]
    .slice(0, 2)
    .map((action) => t(`actions.${action}`));
  const result = topicSummary(item.excerpt, sentences);
  return [...actions, result].join(" · ");
}

function AgentWork({ groups }: { groups: Map<string, News> }) {
  const { t, i18n } = useTranslation("dms");
  const sentences = new Intl.Segmenter(i18n.language, {
    granularity: "sentence",
  });
  return Array.from(groups, ([id, messages]) => {
    const first = messages[0];
    if (!first) return null;
    return (
      <section key={id} className="flex items-start gap-3 px-2 py-3">
        <MemberAvatar member={first.author} size={34} />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">{first.author.displayName}</h3>
          {newest(messages, (m) => m.threadId)
            .slice(0, 2)
            .map((item) => (
              <Link
                key={item.id}
                className="flex min-h-11 items-center gap-2 rounded-md text-sm no-underline hover:bg-hover md:min-h-9"
                to="/w/$workspaceId/t/$threadId"
                params={{
                  workspaceId: item.workspaceId,
                  threadId: item.threadId,
                }}
              >
                <span className="min-w-0 flex-1 py-1 text-ink-2 wrap-anywhere">
                  <span className="text-xs text-ink-3">{item.title}</span>
                  <span className="line-clamp-2">
                    {summarizeTopic(messages, item, sentences, t)}
                  </span>
                </span>
                <time className="num text-xs text-ink-3" dateTime={item.at}>
                  {new Date(item.at).toLocaleTimeString(i18n.language, {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
              </Link>
            ))}
        </div>
      </section>
    );
  });
}

const inSpace = <T extends { workspaceId: string }>(
  list: readonly T[],
  workspaceId: string,
) => list.filter((entry) => entry.workspaceId === workspaceId);

/** The panel cut down to one space. */
function useSpacePanel(workspaceId: string) {
  const panel = usePanel();
  return {
    ...panel,
    data: panel.data && {
      ...panel.data,
      needs: inSpace(panel.data.needs, workspaceId),
      working: inSpace(panel.data.working, workspaceId),
    },
  };
}

/** What waits and what was done in one space, and nowhere else. */
export function Today({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["dms", "panel", "common", "shell"]);
  const [history, setHistory] = useState(false);
  const panel = useSpacePanel(workspaceId);
  const news = useQuery({
    queryKey: ["panel", "activity"],
    queryFn: () => api("/api/panel/activity", activitySchema),
    refetchInterval: 30000,
  });
  const day = new Date().setHours(0, 0, 0, 0);
  const pending = new Set(panel.data?.needs.map((need) => need.runId));
  const past = inSpace(news.data ?? [], workspaceId);
  const entries = past.filter(
    (item) => Date.parse(item.at) >= day && !pending.has(item.runId ?? ""),
  );
  const replies = newest(
    entries.filter((item) => item.direct),
    (item) => item.threadId,
  );
  const groups = Map.groupBy(
    entries.filter((item) => item.author.kind === "agent" && !item.direct),
    (item) => item.author.agentId ?? item.author.id,
  );
  return (
    <section className="mx-auto w-full max-w-3xl px-3 py-5 md:px-8 md:py-10">
      <div className="flex items-center justify-between px-2">
        <h1 className="text-2xl font-semibold tracking-tight">{t("today")}</h1>
        <Link to="/agents" className="btn btn-ghost max-md:min-h-11 text-ink-2">
          {t("shell:side.agents")}
        </Link>
      </div>
      {!history && panel.data && <Summary panel={panel.data} />}
      <div className="mt-4 flex gap-5 border-b border-line px-2">
        {[false, true].map((older) => (
          <button
            type="button"
            className="min-h-11 border-b-2 border-transparent text-sm text-ink-2 aria-pressed:border-ink aria-pressed:text-ink"
            key={String(older)}
            aria-pressed={history === older}
            onClick={() => setHistory(older)}
          >
            {older ? t("history") : t("now")}
          </button>
        ))}
      </div>
      {news.isError || panel.isError ? (
        <p role="alert" className={heading}>
          {t("page.loadError")}
        </p>
      ) : news.isPending || !panel.data ? (
        <p className={heading}>{t("common:loading")}</p>
      ) : history ? (
        past.length ? (
          <Updates entries={past} history />
        ) : (
          <p className={heading}>{t("panel:calm")}</p>
        )
      ) : (
        <>
          <Pending panel={panel.data} />
          <FollowUps workspaceId={workspaceId} />
          <PersonQuestions workspaceId={workspaceId} />
          {replies.length > 0 && (
            <>
              <h2 className={heading}>{t("replies")}</h2>
              <Updates entries={replies} />
            </>
          )}
          {groups.size > 0 && (
            <>
              <h2 className={heading}>{t("work")}</h2>
              <AgentWork groups={groups} />
            </>
          )}
          {!replies.length &&
            !groups.size &&
            !panel.data.needs.length &&
            !panel.data.working.length && (
              <p className={heading}>{t("panel:calm")}</p>
            )}
        </>
      )}
    </section>
  );
}
