import type { Session, SidebarMember } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { useDms } from "../dms/queries.ts";
import { SessionBar } from "../sessions/session-bar.tsx";
import { Face } from "../shell/faces.tsx";
import { roomOf } from "./present.ts";
import { useSidebar } from "./queries.ts";
import { RoomTile } from "./room-row.tsx";
import { ThreadHead } from "./thread-head.tsx";
import { AgentInfo, RoomInfo } from "./thread-info.tsx";

/** The room or the private conversation a thread belongs to. */
export function useThreadPlace(workspaceId: string, threadId: string) {
  const { data } = useSidebar(workspaceId);
  const dms = useDms();
  const agents = useAgents();
  const room = roomOf(data, threadId);
  const thread = room?.threads.find((entry) => entry.id === threadId);
  const dm = dms.data?.dms.find((entry) =>
    entry.threads.some((candidate) => candidate.id === threadId),
  );
  const dmAgent = agents.data?.agents.find(
    (candidate) => candidate.id === dm?.agentId,
  );
  const dmThread = dm?.threads.find((entry) => entry.id === threadId);
  const loaded = data !== undefined && dms.data !== undefined;
  return { data, loaded, room, thread, dm, dmAgent, dmThread };
}

type Found = ReturnType<typeof useThreadPlace>;

/** The name at the top and the line under it: an agent's role, a room's agents. */
export function useHeading({ room, dmAgent }: Found, present: SidebarMember[]) {
  const { t } = useTranslation("rooms");
  if (room === undefined) {
    return {
      name: dmAgent?.name ?? t("heading.dm"),
      subtitle: dmAgent?.title || dmAgent?.description || "",
    };
  }
  const agents = present.filter((member) => member.kind === "agent");
  return {
    name: `#${room.name ?? t("unnamed")}`,
    subtitle:
      agents.map((member) => member.displayName).join(", ") || room.description,
  };
}

/** The top of the conversation: who it is with, then its sessions. */
export function Top({
  workspaceId,
  threadId,
  found,
  present,
  title,
  sessions,
}: {
  workspaceId: string;
  threadId: string;
  found: Found;
  present: SidebarMember[];
  title: string;
  sessions: readonly Session[];
}) {
  const { room, dm, dmAgent } = found;
  const { name, subtitle } = useHeading(found, present);
  const temporary = Boolean(
    found.thread?.temporary ?? found.dmThread?.temporary,
  );
  const writes = !temporary && room?.mayWrite !== false;
  const channelId = dm?.channelId ?? room?.id;
  const count = Math.max(1, sessions.length);
  const place = { workspaceId, threadId, title, count, writes };
  const unread = new Map(
    (dm?.threads ?? room?.threads ?? []).map((one) => [one.id, one.unread]),
  );
  return (
    <>
      <ThreadHead
        workspaceId={workspaceId}
        dm={dm !== undefined}
        agentId={dm?.agentId}
        face={
          room ? (
            <RoomTile room={room} />
          ) : dmAgent ? (
            <Face who={dmAgent} size={54} />
          ) : null
        }
        name={name}
        subtitle={subtitle}
        info={(onClose) =>
          room ? (
            <RoomInfo
              {...place}
              {...{ room, name, subtitle, onClose }}
              members={present}
            />
          ) : dmAgent ? (
            <AgentInfo {...place} agent={dmAgent} dm={dm} onClose={onClose} />
          ) : null
        }
      />
      {channelId === undefined || temporary ? null : (
        <SessionBar
          {...{ workspaceId, threadId, channelId, name, title }}
          {...{ sessions, unread }}
          writes={writes}
        />
      )}
    </>
  );
}
