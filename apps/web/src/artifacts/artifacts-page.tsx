import type { ArtifactSummary, Sidebar } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { useArtifacts } from "./queries.ts";

const filters = ["all", "apps", "designs"] as const;
type Filter = (typeof filters)[number];

const visibilityTone = {
  private: "text-ink-3",
  room: "text-ink-3",
  workspace: "text-human",
  public: "text-ok",
} as const;

function placeOf(sidebar: Sidebar | undefined, threadId: string | null) {
  if (threadId === null) return undefined;
  const room = sidebar?.rooms.find(
    (entry) =>
      entry.mainThreadId === threadId ||
      entry.threads.some((thread) => thread.id === threadId),
  );
  return room ? `# ${room.name}` : undefined;
}

/** A drawing of a page, or of boards for a design: no live page in a list. */
function Thumb({ kind }: { kind: ArtifactSummary["kind"] }) {
  const sheet = "absolute rounded-sm border border-line-2 bg-raised";
  return (
    <div className="relative h-36 overflow-hidden border-b border-line bg-bg">
      {kind === "design" ? (
        <>
          <b className={cn(sheet, "inset-y-4 right-1/2 left-3")} />
          <b className={cn(sheet, "inset-y-7 right-3 left-[58%]")} />
        </>
      ) : (
        <b className={cn(sheet, "inset-x-4 inset-y-3")} />
      )}
    </div>
  );
}

function Tile({
  artifact,
  sidebar,
}: {
  artifact: ArtifactSummary;
  sidebar: Sidebar | undefined;
}) {
  const { t } = useTranslation("artifacts");
  const author = sidebar?.members.find(
    (member) => member.id === artifact.authorMemberId,
  );
  const date = new Intl.DateTimeFormat(currentLocale(), {
    dateStyle: "medium",
  }).format(artifact.updatedAt);
  return (
    <article className="card relative grid overflow-hidden transition-colors hover:border-line-2 hover:bg-raised">
      <Thumb kind={artifact.kind} />
      <div className="grid gap-1.5 px-3.5 pt-3 pb-3.5 text-sm">
        <Link
          to="/a/$slug"
          params={{ slug: artifact.slug }}
          className="truncate font-medium text-ink no-underline after:absolute after:inset-0"
        >
          {artifact.title}
        </Link>
        <small className="t3 truncate text-xs">
          {t("list.meta", {
            author: author?.displayName ?? "—",
            place: placeOf(sidebar, artifact.threadId) ?? t("list.private"),
            version: artifact.version,
            date,
          })}
        </small>
        <span className="mt-1 flex items-center justify-between gap-2 text-xs">
          <span className="flex items-center gap-2">
            <span className="chip">{t(`kind.${artifact.kind}`)}</span>
            <span className={visibilityTone[artifact.visibility]}>
              ● {t(`visibility.${artifact.visibility}`)}
            </span>
          </span>
          {artifact.threadId ? (
            <Link
              to="/w/$workspaceId/t/$threadId"
              params={{
                workspaceId: artifact.workspaceId,
                threadId: artifact.threadId,
              }}
              search={{ artifact: artifact.id }}
              className="t3 relative z-10"
            >
              {t("panel.conversation")}
            </Link>
          ) : null}
        </span>
      </div>
    </article>
  );
}

/** Every artifact one can manage in the workspace, newest first (D-121). */
export function ArtifactsPage({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("artifacts");
  const [filter, setFilter] = useState<Filter>("all");
  const artifacts = useArtifacts(workspaceId).data?.artifacts;
  const sidebar = useSidebar(workspaceId).data;
  const shown = (artifacts ?? []).filter(
    (artifact) =>
      filter === "all" || (filter === "apps") === (artifact.kind === "app"),
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-bg px-7 py-5">
      <h1 className="sr-only">{t("list.title")}</h1>
      <div className="mb-5 flex items-center gap-3">
        <div className="seg">
          {filters.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={filter === name}
              onClick={() => setFilter(name)}
              className={cn(filter === name && "on")}
            >
              {t(`list.${name}`)}
            </button>
          ))}
        </div>
      </div>
      {artifacts !== undefined && shown.length === 0 ? (
        <p className="t3 text-sm">{t("list.empty")}</p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] content-start items-start gap-5">
          {shown.map((artifact) => (
            <Tile key={artifact.id} artifact={artifact} sidebar={sidebar} />
          ))}
        </div>
      )}
    </div>
  );
}
