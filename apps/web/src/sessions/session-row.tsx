import type { AgentSummary, Session } from "@felis/shared";
import { Command } from "cmdk";
import { useTranslation } from "react-i18next";
import type { RoomDialogRequest } from "../app-views/room-dialog.tsx";
import { Icon } from "../kit/icon.tsx";
import { Face } from "../shell/faces.tsx";
import { whenSaid } from "./session-list.tsx";
import { SessionOrigin } from "./session-origin.tsx";

const actions = [
  { kind: "rename", icon: "pen", label: "rooms:entries.rename" },
  { kind: "delete", icon: "trash", label: "rooms:entries.remove" },
] as const;

/** One session of the window: its name, what it came to, and its two actions. */
export function SessionRow({
  session,
  agent,
  current,
  onOpen,
  ask,
}: {
  session: Session;
  /** Whom it is with, where several agents are listed together. */
  agent?: AgentSummary | undefined;
  current: boolean;
  onOpen: () => void;
  ask: (request: RoomDialogRequest) => void;
}) {
  const { t } = useTranslation(["chat", "rooms"]);
  const target = {
    type: "thread" as const,
    id: session.threadId,
    name: session.title,
  };
  return (
    <Command.Item
      value={session.threadId}
      onSelect={onOpen}
      className="m-row m-ssrow"
    >
      {agent === undefined ? null : <Face who={agent} size={30} />}
      <span className="m-tx">
        <span className="m-sst">
          <b>{session.title}</b>
          {session.origin ? <SessionOrigin origin={session.origin} /> : null}
          {current ? (
            <span className="m-tag">{t("sessions.current")}</span>
          ) : null}
        </span>
        <p>{session.summary ?? session.excerpt}</p>
      </span>
      <time>{whenSaid(session.lastAt)}</time>
      {/* The conversation of the room or chat itself cannot go. */}
      {session.isMain ? null : (
        <span className="m-ssdo">
          {actions.map(({ kind, icon, label }) => (
            <button
              key={kind}
              type="button"
              className="m-ig"
              aria-label={t(label)}
              title={t(label)}
              // The row opens the session; these act on it instead.
              onClick={(event) => {
                event.stopPropagation();
                ask({ kind, target });
              }}
            >
              <Icon name={icon} />
            </button>
          ))}
        </span>
      )}
    </Command.Item>
  );
}
