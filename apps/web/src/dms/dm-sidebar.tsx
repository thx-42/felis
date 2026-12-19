import type { AgentSummary, MemberStatus } from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { ButtonMenu, RightClickMenu } from "../app-views/menu.tsx";
import { setMuted } from "../app-views/room-api.ts";
import { AgentCat } from "../avatar/cat-avatar.tsx";
import { useNewAgent } from "../birth/new-agent.tsx";
import { cn } from "../lib/cn.ts";
import { useAgentStatuses } from "../presence/queries.ts";
import { useStatusLabel, WithStatus } from "../presence/status-dot.tsx";
import { latestSession } from "../sessions/latest.ts";
import { MySpace } from "../space/my-space.tsx";
import { ownSpaces } from "../space/own-spaces.ts";
import { useSpace } from "../space/queries.ts";
import { PlusIcon } from "../ui/plus-icon.tsx";
import { SpacePins } from "../workflows/space-pins.tsx";
import { type DmEntry, dmEntries } from "./dm-list.ts";
import { PreviewTime } from "./preview-time.tsx";
import { useDms } from "./queries.ts";
import { UnreadBadge } from "./unread-badge.tsx";
import { useDmSender } from "./use-dm-sender.ts";

const rowClass =
  "row min-h-14 w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

function Face({
  preview,
  previewAt,
  agent,
  status,
}: {
  agent: AgentSummary;
  preview: string | undefined;
  previewAt: string | undefined;
  status: MemberStatus | undefined;
}) {
  const label = useStatusLabel();
  return (
    <>
      <WithStatus status={status}>
        <AgentCat agent={agent} size={38} />
      </WithStatus>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-tight">
        <span className="flex items-center justify-between gap-1">
          <span className="truncate text-sm font-medium">{agent.name}</span>
          <PreviewTime at={previewAt} />
        </span>
        <span className="truncate text-xs text-ink-3">
          {preview ||
            (status === undefined ? `@${agent.handle}` : label(status))}
        </span>
      </span>
    </>
  );
}

/** One agent: its conversation, opened at the first click if never written. */
function Row({
  entry,
  status,
  threadId,
  tourAnchor,
}: {
  entry: DmEntry;
  status: MemberStatus | undefined;
  threadId: string | undefined;
  tourAnchor: boolean;
}) {
  const { agent, dm } = entry;
  const { t } = useTranslation(["dms", "rooms"]);
  const queryClient = useQueryClient();
  const { error, sendDm } = useDmSender(agent.workspaceId, () => undefined);
  const main = dm?.threads[0];
  const target = main && dm ? latestSession(dm.threads, main.id) : undefined;
  const active = dm?.threads.some((thread) => thread.id === threadId) ?? false;
  const entries = dm
    ? [
        {
          label: t(dm.muted ? "unmute" : "mute"),
          onSelect: () =>
            void setMuted(dm.channelId, !dm.muted).then(() =>
              queryClient.invalidateQueries({ queryKey: ["dms"] }),
            ),
        },
      ]
    : [];
  const face = (
    <Face
      preview={main?.preview}
      previewAt={main?.previewAt}
      agent={agent}
      status={status}
    />
  );
  return (
    <li>
      {dm === undefined || main === undefined ? (
        <button
          type="button"
          data-tour={tourAnchor ? "dm" : undefined}
          className={rowClass}
          onClick={() => void sendDm(agent.id)}
        >
          {face}
        </button>
      ) : (
        <RightClickMenu entries={entries}>
          <div className="flex items-center">
            <Link
              to="/w/$workspaceId/t/$threadId"
              params={{
                workspaceId: dm.workspaceId,
                threadId: target ?? main.id,
              }}
              data-tour={tourAnchor ? "dm" : undefined}
              aria-current={active ? "page" : undefined}
              className={cn(
                rowClass,
                "min-w-0 flex-1",
                active && "on",
                dm.muted && "opacity-60",
              )}
            >
              {face}
              {dm.muted ? (
                <span aria-hidden>🔕</span>
              ) : (
                <UnreadBadge count={dm.unread} />
              )}
            </Link>
            <ButtonMenu
              entries={entries}
              label={t("rooms:memberRow.actions", { name: agent.name })}
              className="icon-btn size-[var(--touch)] flex-none md:pointer-fine:hidden"
            >
              ⋯
            </ButtonMenu>
          </div>
        </RightClickMenu>
      )}
      {error === undefined ? null : (
        <p role="alert" className="px-2 text-xs text-danger">
          {error}
        </p>
      )}
    </li>
  );
}

/** The private messages' own column: conversations, no room nor workspace. */
export function DmSidebar({ threadId }: { threadId: string | undefined }) {
  const { t } = useTranslation(["dms", "rooms"]);
  const space = useSpace();
  const newAgent = useNewAgent();
  const agents = useAgents().data?.agents ?? [];
  const dms = useDms().data?.dms ?? [];
  const statuses = useAgentStatuses();
  const entries = dmEntries(agents, dms);
  const tourAgentId = (
    agents.find((agent) => agent.personal) ?? entries[0]?.agent
  )?.id;
  return (
    <div className="flex flex-col bg-(--sidebar)">
      <header className="flex h-14 flex-none items-center gap-1 border-b border-line pl-3.5 pr-2.5">
        <h2 className="min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-0.01em]">
          {t("rooms:spaces.mine")}
        </h2>
        <SpacePins keys={ownSpaces} />
        {space === undefined ? null : (
          <button
            type="button"
            aria-label={t("rooms:createMenu.agent")}
            title={t("rooms:createMenu.agent")}
            onClick={() => newAgent(space.id)}
            className="grid size-8 flex-none place-items-center rounded-sm text-ink-2 hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <PlusIcon className="size-4" />
          </button>
        )}
      </header>
      <nav aria-label={t("dms:page.title")} className="flex flex-col gap-3 p-2">
        <MySpace withHeading={false} />
        <h3 className="eyebrow px-2.5 pt-1">{t("conversations")}</h3>
        <ul className="flex flex-col gap-0.5">
          {entries.map((entry) => (
            <Row
              key={entry.agent.id}
              entry={entry}
              status={statuses?.[entry.agent.id]}
              threadId={threadId}
              tourAnchor={entry.agent.id === tourAgentId}
            />
          ))}
        </ul>
      </nav>
    </div>
  );
}
