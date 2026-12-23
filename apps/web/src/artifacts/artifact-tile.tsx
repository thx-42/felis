import type { ListedArtifact, MakingThread, Sidebar } from "@felis/shared";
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
  const { t } = useTranslation(["artifacts", "rooms"]);
  const dms = useDms().data?.dms ?? [];
  if (threadId === null) return undefined;
  const room = sidebar?.rooms.find(
    (entry) =>
      entry.mainThreadId === threadId ||
      entry.threads.some((thread) => thread.id === threadId),
  );
  if (room) return { threadId, name: `# ${room.name ?? t("rooms:unnamed")}` };
  const dm = dms.some((entry) =>
    entry.threads.some((thread) => thread.id === threadId),
  );
  return dm ? { threadId, name: t("list.private") } : undefined;
}

/**
 * Opens on the page it was made on (D-241), in the app beside its
 * conversation, or alone without one to go to.
 */
function TitleLink({
  artifact,
  threadId,
  making,
}: {
  artifact: ListedArtifact;
  threadId: string | undefined;
  making: boolean;
}) {
  if (making && artifact.threadId !== null) {
    return (
      <Link
        to="/w/$workspaceId/artifacts/$threadId"
        params={{
          workspaceId: artifact.workspaceId,
          threadId: artifact.threadId,
        }}
        search={{ artifact: artifact.id }}
        className={titleClass}
      >
        {artifact.title}
      </Link>
    );
  }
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
  making,
  small = false,
}: {
  artifact: ListedArtifact;
  sidebar: Sidebar | undefined;
  /** The reader made it on a page of its own. */
  making: boolean;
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
          <TitleLink
            artifact={artifact}
            threadId={place?.threadId}
            making={making}
          />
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

/** Asked for, and nothing to show yet: the way back to its page. */
export function MakingTile({
  making,
  workspaceId,
  small = false,
}: {
  making: MakingThread;
  workspaceId: string;
  small?: boolean;
}) {
  const { t } = useTranslation("artifacts");
  return (
    <article className="card relative grid grid-cols-[minmax(0,1fr)] overflow-hidden transition-colors focus-within:border-accent hover:border-line-2 hover:bg-raised">
      <div
        className={cn(
          "relative grid place-items-center overflow-hidden border-b border-line bg-panel",
          small ? "h-24" : "h-44",
        )}
      >
        <span className="fade fade-down o-15" aria-hidden="true" />
        <p
          className={cn(
            "t3 relative text-xs",
            making.working && "animate-pulse",
          )}
        >
          {t(making.working ? "making.tile.working" : "making.tile.stopped")}
        </p>
      </div>
      <div
        className={cn("grid px-3.5 text-sm", small ? "py-2.5" : "pt-3 pb-3.5")}
      >
        <Link
          to="/w/$workspaceId/artifacts/$threadId"
          params={{ workspaceId, threadId: making.threadId }}
          className={titleClass}
        >
          {making.title}
        </Link>
      </div>
    </article>
  );
}
