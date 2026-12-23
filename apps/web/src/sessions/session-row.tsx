import type {
  AgentSummary,
  Session,
  SessionOrigin as SessionOriginInfo,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { RoomDialogRequest } from "../app-views/room-dialog.tsx";
import { Pill } from "../kit/bits.tsx";
import { hueOf, skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { networkColor } from "../settings/gateway/network-badge.tsx";
import { Face } from "../shell/faces.tsx";
import { whenSaid } from "./session-list.tsx";

/** The messaging app a conversation came from, and whose. */
export function SessionOrigin({ origin }: { origin: SessionOriginInfo }) {
  const { t } = useTranslation(["chat", "gateway"]);
  const network = t(`gateway:networks.${origin.network}.name`);
  const label = t("sessions.origin", { network, name: origin.connectionName });
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="m-orn"
      style={skin({ h: hueOf(networkColor(origin.network)) })}
    >
      <Icon name="msg" />
      {network}
    </span>
  );
}

/** Rename or delete, under the line whose « … » was pressed. */
function LineActions({
  session,
  ask,
}: {
  session: Session;
  ask: (request: RoomDialogRequest) => void;
}) {
  const { t } = useTranslation("rooms");
  const target = {
    type: "thread" as const,
    id: session.threadId,
    name: session.title,
  };
  return (
    <div className="m-flx m-sac">
      {(["rename", "delete"] as const).map((kind) => (
        <button
          key={kind}
          type="button"
          className="m-bt m-sm"
          onClick={() => ask({ kind, target })}
        >
          {t(kind === "rename" ? "entries.rename" : "entries.remove")}
        </button>
      ))}
    </div>
  );
}

/** One conversation of the list: its name, what it came to, and its actions. */
export function SessionLine({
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
  const { t } = useTranslation("chat");
  const [acting, setActing] = useState(false);
  return (
    <>
      <div className="m-srw">
        <button type="button" className="m-row" onClick={onOpen}>
          {agent === undefined ? null : <Face who={agent} size={36} />}
          <span className="m-tx">
            <b className="block truncate">{session.title}</b>
            <p>
              {session.origin ? (
                <>
                  <SessionOrigin origin={session.origin} />{" "}
                </>
              ) : null}
              {session.summary ?? session.excerpt}
            </p>
          </span>
          {current ? (
            <span className="m-tag">{t("sessions.current")}</span>
          ) : (
            <Pill>{whenSaid(session.lastAt)}</Pill>
          )}
        </button>
        {/* The conversation of the room or chat itself cannot go. */}
        {session.isMain ? null : (
          <button
            type="button"
            className="m-ig"
            aria-label={t("sessions.more")}
            aria-expanded={acting}
            onClick={() => setActing(!acting)}
          >
            <Icon name="dots" />
          </button>
        )}
      </div>
      {acting ? <LineActions session={session} ask={ask} /> : null}
    </>
  );
}
