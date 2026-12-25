import type { Sidebar } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { RoomGroups } from "../app-views/room-groups.tsx";
import { useNewAgent } from "../birth/new-agent.tsx";
import { AgentLink } from "../dms/agent-link.tsx";
import type { DmEntry } from "../dms/dm-list.ts";
import { UnreadDot } from "../dms/unread-dot.tsx";
import { useSpaceAgents } from "../dms/use-space-agents.ts";
import { IconButton, Pix } from "../kit/bits.tsx";
import { SearchField } from "../kit/controls.tsx";
import { PageHead } from "../kit/page.tsx";
import { StatusAlert } from "../status/status-alert.tsx";
import { NightlyMark } from "../updates/nightly.tsx";
import { UpdateButton } from "../updates/update-button.tsx";
import { AgentsSheet } from "./agents-sheet.tsx";
import { AllSessions } from "./all-sessions.tsx";
import { Face } from "./faces.tsx";
import { SpacePage } from "./space-page.tsx";
import { facesFirst } from "./top-faces.tsx";

function Pin({ entry }: { entry: DmEntry }) {
  const { t } = useTranslation("shell");
  const { agent, dm } = entry;
  const under = agent.busy
    ? t("agents.working")
    : agent.personal
      ? t("agents.yours")
      : agent.title;
  return (
    <AgentLink
      entry={entry}
      className="m-pin"
      tour={agent.personal ? "dm" : undefined}
    >
      <Face who={agent} size={68} />
      <UnreadDot count={dm?.muted ? 0 : (dm?.unread ?? 0)} />
      {agent.busy ? <Pix /> : null}
      <span>
        {agent.name}
        <small>{under}</small>
      </span>
    </AgentLink>
  );
}

const has = (text: string, wanted: string) =>
  text.toLowerCase().includes(wanted);

/** The sidebar with only the rooms whose name or description matches. */
function searched(
  sidebar: Sidebar | undefined,
  wanted: string,
): Sidebar | undefined {
  if (sidebar === undefined || wanted === "") return sidebar;
  const rooms = sidebar.rooms.filter(({ name, description }) =>
    has(`${name ?? ""} ${description}`, wanted),
  );
  const kept = new Set(rooms.map(({ categoryId }) => categoryId));
  const categories = sidebar.categories.filter(({ id }) => kept.has(id));
  return { ...sidebar, rooms, categories };
}

/** A phone's first screen in a shared space: the faces, then the rooms. */
export function MessagesHome({
  workspaceId,
  sidebar,
}: {
  workspaceId: string;
  sidebar: Sidebar | undefined;
}) {
  const { t } = useTranslation(["shell", "rooms"]);
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const newAgent = useNewAgent();
  const { mine, others } = useSpaceAgents(workspaceId);
  const wanted = query.trim().toLowerCase();
  const entries = facesFirst(mine, others);
  const faces = entries.filter(({ agent }) =>
    has(`${agent.name} ${agent.title}`, wanted),
  );
  return (
    <SpacePage
      workspaceId={workspaceId}
      action={
        <IconButton
          name="pen"
          className="m-round"
          label={t("rooms:createMenu.agent")}
          onClick={() => newAgent(workspaceId)}
        />
      }
    >
      <PageHead title={t("dock.messages")} action={<NightlyMark />} />
      <SearchField
        placeholder={t("messages.search")}
        value={query}
        onChange={setQuery}
      />
      <div className="m-strip">
        {faces.map((entry) => (
          <Pin key={entry.agent.id} entry={entry} />
        ))}
      </div>
      <button
        type="button"
        className="m-cat m-seeall"
        onClick={() => setAll(true)}
      >
        {t("agents.see", { count: entries.length })}
      </button>
      <AllSessions workspaceId={workspaceId} />
      <RoomGroups
        workspaceId={workspaceId}
        sidebar={searched(sidebar, wanted)}
      />
      <StatusAlert workspaceId={workspaceId} />
      <UpdateButton />
      {all ? (
        <AgentsSheet workspaceId={workspaceId} onClose={() => setAll(false)} />
      ) : null}
    </SpacePage>
  );
}
