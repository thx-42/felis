import type { ListedArtifact, Sidebar } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { useDms } from "../dms/queries.ts";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { ArtifactThumb } from "./artifact-thumb.tsx";

const visibilityTone = {
  private: "text-ink-3",
  room: "text-ink-3",
  workspace: "text-human",
  public: "text-ok",
} as const;

const titleClass =
  "truncate font-medium text-ink no-underline after:absolute after:inset-0";

/** Where it was made, when one can go there: a room, or one's own private thread. */
function usePlace(sidebar: Sidebar | undefined, threadId: string | null) {
  const { t } = useTranslation("artifacts");
  const dms = useDms().data?.dms ?? [];
  if (threadId === null) return undefined;
  const room = sidebar?.rooms.find(
    (entry) =>
      entry.mainThreadId === threadId ||
      entry.threads.some((thread) => thread.id === threadId),
  );
  if (room) return { threadId, name: `# ${room.name}` };
  const dm = dms.some((entry) =>
    entry.threads.some((thread) => thread.id === threadId),
  );
  return dm ? { threadId, name: t("list.private") } : undefined;
}

/** Opens in the app beside its conversation, or alone without one to go to. */
function TitleLink({
  artifact,
  threadId,
}: {
  artifact: ListedArtifact;
  threadId: string | undefined;
}) {
  return threadId === undefined ? (
    <Link to="/a/$slug" params={{ slug: artifact.slug }} className={titleClass}>
      {artifact.title}
    </Link>
  ) : (
    <Link
      to="/w/$workspaceId/t/$threadId"
      params={{ workspaceId: artifact.workspaceId, threadId }}
      search={{ artifact: artifact.id }}
      className={titleClass}
    >
      {artifact.title}
    </Link>
  );
}

export function ArtifactTile({
  artifact,
  sidebar,
  small = false,
}: {
  artifact: ListedArtifact;
  sidebar: Sidebar | undefined;
  /** In the row of recent ones: its picture and its title. */
  small?: boolean;
}) {
  const { t } = useTranslation("artifacts");
  const place = usePlace(sidebar, artifact.threadId);
  const author = sidebar?.members.find(
    (member) => member.id === artifact.authorMemberId,
  );
  const date = new Intl.DateTimeFormat(currentLocale(), {
    dateStyle: "medium",
  }).format(artifact.updatedAt);
  return (
    <article className="card relative grid grid-cols-[minmax(0,1fr)] overflow-hidden transition-colors focus-within:border-accent hover:border-line-2 hover:bg-raised">
      <ArtifactThumb
        key={`${artifact.id}:${artifact.version}`}
        artifact={artifact}
        small={small}
      />
      <div
        className={cn(
          "grid gap-2 px-3.5 text-sm",
          small ? "py-2.5" : "pt-3 pb-3.5",
        )}
      >
        <span className="flex items-center gap-2">
          <TitleLink artifact={artifact} threadId={place?.threadId} />
          {small ? null : (
            <span className="chip ml-auto h-5 flex-none px-2 text-[11px]">
              {t(`kind.${artifact.kind}`)}
            </span>
          )}
        </span>
        {small ? null : (
          <span className="t3 flex items-center gap-2 text-xs">
            {author ? <MemberAvatar member={author} size={18} /> : null}
            <span className="min-w-0 flex-1 truncate">
              {[author?.displayName, place?.name, date]
                .filter((part) => part !== undefined)
                .join(" · ")}
            </span>
            <span className={visibilityTone[artifact.visibility]}>
              ● {t(`visibility.${artifact.visibility}`)}
            </span>
          </span>
        )}
      </div>
    </article>
  );
}
