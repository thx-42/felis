import type { ListedArtifact, MakingThread, Sidebar } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useDms } from "../dms/queries.ts";
import { currentLocale } from "../i18n/i18n.ts";
import { Dither, Pix } from "../kit/bits.tsx";
import { hueFor } from "../kit/hash-hue.ts";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import { ArtifactThumb } from "./artifact-thumb.tsx";

const visibilityTone = {
  private: "",
  room: "",
  workspace: "m-a",
  public: "m-g",
} as const;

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

function TileLink({
  artifact,
  threadId,
  making,
  title,
  children,
}: {
  artifact: ListedArtifact;
  threadId: string | undefined;
  making: boolean;
  title: string;
  children: ReactNode;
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
        title={title}
        className="m-tile"
      >
        {children}
      </Link>
    );
  }
  return threadId === undefined ? (
    <Link
      to="/a/$slug"
      params={{ slug: artifact.slug }}
      title={title}
      className="m-tile"
    >
      {children}
    </Link>
  ) : (
    <Link
      to="/w/$workspaceId/t/$threadId"
      params={{ workspaceId: artifact.workspaceId, threadId }}
      search={{ artifact: artifact.id }}
      title={title}
      className="m-tile"
    >
      {children}
    </Link>
  );
}

export function ArtifactTile({
  artifact,
  sidebar,
  making = false,
}: {
  artifact: ListedArtifact;
  sidebar: Sidebar | undefined;
  /** The reader made it on a page of its own. */
  making?: boolean;
}) {
  const { t } = useTranslation("artifacts");
  const place = usePlace(sidebar, artifact.threadId);
  const author = sidebar?.members.find(
    (member) => member.id === artifact.authorMemberId,
  );
  const date = new Intl.DateTimeFormat(currentLocale(), {
    dateStyle: "medium",
  }).format(artifact.updatedAt);
  const meta = [t(`kind.${artifact.kind}`), place?.name].filter(
    (part): part is string => part !== undefined && part !== "",
  );
  return (
    <TileLink
      artifact={artifact}
      threadId={place?.threadId}
      making={making}
      title={[author?.displayName, date].filter(Boolean).join(" · ")}
    >
      <span className="m-pv" style={skin({ h: hueFor(artifact.id) })}>
        <Dither />
        <span className="m-thumb">
          <ArtifactThumb
            key={`${artifact.id}:${artifact.version}`}
            artifact={artifact}
          />
        </span>
      </span>
      <span className="m-tt">
        {artifact.title}
        <small>{meta.join(", ")}</small>
        <span className={cn("m-pc2", visibilityTone[artifact.visibility])}>
          {t(`visibility.${artifact.visibility}`)}
        </span>
      </span>
    </TileLink>
  );
}

/** Asked for, and nothing to show yet: the way back to its page. */
export function MakingTile({
  making,
  workspaceId,
}: {
  making: MakingThread;
  workspaceId: string;
}) {
  const { t } = useTranslation("artifacts");
  const status = t(
    making.working ? "making.tile.working" : "making.tile.stopped",
  );
  return (
    <Link
      to="/w/$workspaceId/artifacts/$threadId"
      params={{ workspaceId, threadId: making.threadId }}
      className="m-tile"
    >
      <span className="m-pv" style={skin({ h: hueFor(making.threadId) })}>
        <Dither />
        {making.working ? <Pix /> : null}
        <span className="m-mktile-soon">{status}</span>
      </span>
      <span className="m-tt">
        {making.title}
        <small>{status}</small>
      </span>
    </Link>
  );
}
