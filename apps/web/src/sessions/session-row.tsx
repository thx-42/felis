import type {
  Session,
  SessionOrigin as SessionOriginInfo,
} from "@felis/shared";
import { Command } from "cmdk";
import { useTranslation } from "react-i18next";
import type { RoomDialogRequest } from "../app-views/room-dialog.tsx";
import { NetworkBadge } from "../settings/gateway/network-badge.tsx";
import { whenSaid } from "./session-list.tsx";

const actions = {
  rename: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
  delete: "M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12",
};

/** Where a conversation came from: its network's icon and connection name. */
export function SessionOrigin({ origin }: { origin: SessionOriginInfo }) {
  const { t } = useTranslation(["chat", "gateway"]);
  const label = t("sessions.origin", {
    network: t(`gateway:networks.${origin.network}.name`),
    name: origin.connectionName,
  });
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="flex min-w-0 max-w-48 items-center gap-1 text-xs text-ink-3"
    >
      <NetworkBadge network={origin.network} size={16} />
      <span className="truncate" aria-hidden="true">
        {origin.connectionName}
      </span>
    </span>
  );
}

/** One session of the window: its name, what it came to, and its two actions. */
export function SessionRow({
  session,
  current,
  onOpen,
  ask,
}: {
  session: Session;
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
      className="group flex cursor-pointer items-center gap-3 rounded-md px-3 py-2.5 data-[selected=true]:bg-hover"
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-semibold text-ink">
            {session.title}
          </span>
          {session.origin ? <SessionOrigin origin={session.origin} /> : null}
          {current ? (
            <span className="chip flex-none">{t("sessions.current")}</span>
          ) : null}
        </span>
        <span className="t3 block truncate text-xs">
          {session.summary ?? session.excerpt}
        </span>
      </span>
      <span className="t3 flex-none text-xs group-data-[selected=true]:hidden">
        {whenSaid(session.lastAt)}
      </span>
      <span className="hidden flex-none gap-0.5 group-data-[selected=true]:flex">
        {/* The conversation of the room or chat itself cannot go. */}
        {(session.isMain ? [] : (["rename", "delete"] as const)).map((kind) => (
          <button
            key={kind}
            type="button"
            aria-label={t(
              kind === "rename"
                ? "rooms:entries.rename"
                : "rooms:entries.remove",
            )}
            // The row opens the session; these act on it instead.
            onClick={(event) => {
              event.stopPropagation();
              ask({ kind, target });
            }}
            className="icon-btn size-7"
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.7}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={actions[kind]} />
            </svg>
          </button>
        ))}
      </span>
    </Command.Item>
  );
}
