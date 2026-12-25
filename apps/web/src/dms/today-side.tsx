import type { Panel } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAgenda } from "../agenda/queries.ts";
import { toolView } from "../chat/tool-view.ts";
import { Pix } from "../kit/bits.tsx";
import { Face } from "../shell/faces.tsx";
import { latestByThread, type News, summarize } from "./today-news.ts";

function ThreadRow({
  workspaceId,
  threadId,
  children,
}: {
  workspaceId: string;
  threadId: string;
  children: ReactNode;
}) {
  return (
    <Link
      className="m-row no-underline"
      to="/w/$workspaceId/t/$threadId"
      params={{ workspaceId, threadId }}
    >
      {children}
    </Link>
  );
}

const hidden = new Set(["run", "heartbeat"]);

/** What the day holds: appointments, reminders, routines. */
export function Planned({ workspaceId }: { workspaceId: string }) {
  const { t, i18n } = useTranslation("dms");
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  const items = (useAgenda(workspaceId, from, to).data?.items ?? [])
    .filter(({ kind }) => !hidden.has(kind))
    .slice(0, 6);
  if (items.length === 0) return null;
  return (
    <>
      <h2 className="m-sec">{t("planned")}</h2>
      <div>
        {items.map((item) => (
          <div key={`${item.start}-${item.title}`} className="m-ev">
            <time dateTime={item.start}>
              {new Date(item.start).toLocaleTimeString(i18n.language, {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </time>
            <b>{item.title}</b>
          </div>
        ))}
      </div>
    </>
  );
}

/** Who is at work, and on what. */
export function Working({ working }: { working: Panel["working"] }) {
  const { t } = useTranslation(["dms", "panel"]);
  if (working.length === 0) return null;
  const doing = (tool: string | null) => {
    if (tool === null) return t("panel:thinking");
    if (tool === "writing") return t("panel:writing");
    return toolView({ toolName: tool, summary: "", input: {} }).name;
  };
  return (
    <>
      <h2 className="m-sec">{t("working")}</h2>
      {working.map((run) => (
        <ThreadRow key={run.runId} {...run}>
          <Face who={{ ...run.agent, handle: run.agent.name }} />
          <span className="m-tx">
            <b>
              {run.title}
              <Pix />
            </b>
            <p>
              {run.agent.name} · {doing(run.doing)}
            </p>
          </span>
        </ThreadRow>
      ))}
    </>
  );
}

/** What was done or said, one line per conversation. */
export function DoneToday({
  entries,
  title,
  action,
}: {
  entries: News;
  title: string;
  action?: ReactNode;
}) {
  const { t, i18n } = useTranslation("dms");
  const sentences = new Intl.Segmenter(i18n.language, {
    granularity: "sentence",
  });
  return (
    <>
      <h2 className="m-sec flex items-baseline justify-between gap-[13px]">
        {title}
        {action}
      </h2>
      <div>
        {latestByThread(entries).map((item) => (
          <ThreadRow key={item.id} {...item}>
            <Face
              size={36}
              human={item.author.kind === "human"}
              who={{ ...item.author, name: item.author.displayName }}
            />
            <span className="m-tx" title={item.title}>
              <span className="line-clamp-2 wrap-anywhere">
                {summarize(entries, item, sentences, t)}
              </span>
            </span>
          </ThreadRow>
        ))}
      </div>
    </>
  );
}
