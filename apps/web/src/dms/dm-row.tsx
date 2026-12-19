import type { AgentSummary, Dm } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { PreviewTime } from "./preview-time.tsx";
import { UnreadBadge } from "./unread-badge.tsx";

export function DmRow({
  dm,
  agent,
  workspaceName,
}: {
  dm: Dm;
  agent: AgentSummary | undefined;
  workspaceName?: string;
}) {
  const { t } = useTranslation(["dms", "rooms"]);
  const thread = dm.threads[0];
  if (thread === undefined) return null;
  const name = agent?.name ?? t("agentFallback");
  return (
    <Link
      to="/w/$workspaceId/t/$threadId"
      params={{ workspaceId: dm.workspaceId, threadId: thread.id }}
      className="row min-w-0 flex-1 min-h-[var(--touch)] gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent max-md:min-h-[60px]"
    >
      <CatAvatar
        seed={agent?.handle ?? name}
        kind="agent"
        appearance={agent?.appearance}
        size={38}
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-1">
          <span className="truncate text-sm font-semibold">{name}</span>
          <PreviewTime at={thread.previewAt} />
        </span>
        {thread.preview ? (
          <span aria-hidden="true" className="t3 block truncate text-xs">
            {thread.preview}
          </span>
        ) : (
          <span className="t3 mono block truncate text-xs">
            {workspaceName === undefined
              ? `@${agent?.handle ?? "agent"}`
              : `${workspaceName} · @${agent?.handle ?? "agent"}`}
          </span>
        )}
      </span>
      {dm.muted ? (
        <span aria-label={t("rooms:muted")} role="img">
          🔕
        </span>
      ) : (
        <UnreadBadge count={dm.unread} />
      )}
    </Link>
  );
}
