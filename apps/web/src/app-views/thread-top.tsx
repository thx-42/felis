import type { Session, SidebarMember } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { CallSheet } from "../call/call-sheet.tsx";
import { useDms } from "../dms/queries.ts";
import { SessionName, SessionTools } from "../sessions/session-tools.tsx";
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

/** The top of the conversation: who it is with, which session, and the others. */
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
  const [calling, setCalling] = useState(false);
  const onCall = writes ? () => setCalling(true) : undefined;
  const place = { workspaceId, threadId, title, count, writes, onCall };
  const face = (size: number) =>
    room ? (
      <RoomTile room={room} />
    ) : dmAgent ? (
      <Face who={dmAgent} size={size} />
    ) : null;
  const waiting = (dm?.threads ?? room?.threads ?? []).some(
    (one) => one.id !== threadId && one.unread > 0,
  );
  return (
    <>
      <ThreadHead
        workspaceId={workspaceId}
        dm={dm !== undefined}
        agentId={dm?.agentId}
        face={face(54)}
        onCall={onCall}
        name={name}
        subtitle={
          <SessionName
            current={sessions.find((entry) => entry.threadId === threadId)}
            otherwise={subtitle}
          />
        }
        sessions={
          channelId === undefined || temporary ? null : (
            <SessionTools
              {...{ workspaceId, threadId, channelId, name, writes }}
              waiting={waiting}
            />
          )
        }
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
      {calling ? (
        <CallSheet
          threadId={threadId}
          name={name}
          face={face(104)}
          onClose={() => setCalling(false)}
        />
      ) : null}
    </>
  );
}
