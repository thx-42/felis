import type { GatewayNetwork, Session } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { useEnterThread } from "../app-views/branch-api.ts";
import {
  RoomDialog,
  type RoomDialogRequest,
} from "../app-views/room-dialog.tsx";
import { Chips, SearchField } from "../kit/controls.tsx";
import { Icon } from "../kit/icon.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { useSessions } from "./queries.ts";
import { ByAge } from "./session-list.tsx";
import { SessionLine } from "./session-row.tsx";

type Filter = "all" | "here" | GatewayNetwork;

/** The messaging apps among these conversations, each once. */
const networksOf = (sessions: readonly Session[]): GatewayNetwork[] => [
  ...new Set(sessions.flatMap(({ origin }) => origin?.network ?? [])),
];

const passes = (filter: Filter, { origin }: Session) =>
  filter === "all" ||
  (filter === "here" ? !origin : origin?.network === filter);

function Filters({
  sessions,
  value,
  onChange,
}: {
  sessions: readonly Session[];
  value: Filter;
  onChange: (filter: Filter) => void;
}) {
  const { t } = useTranslation(["chat", "gateway"]);
  const networks = networksOf(sessions);
  if (networks.length === 0) return null;
  return (
    <Chips<Filter>
      label={t("chat:sessions.from")}
      className="m-sfl"
      value={value}
      options={[
        { id: "all", label: t("chat:sessions.kinds.all") },
        { id: "here", label: t("chat:sessions.here") },
        ...networks.map((id) => ({
          id,
          label: t(`gateway:networks.${id}.name`),
        })),
      ]}
      onChange={onChange}
    />
  );
}

/** The conversations with one agent or in one room, or all of the space's. */
export function SessionsSheet({
  workspaceId,
  channelId,
  threadId,
  title,
  from = "",
  onNew,
  onAll,
  onClose,
}: {
  workspaceId: string;
  /** Without it, every conversation one may read. */
  channelId?: string | undefined;
  /** The one on screen. */
  threadId?: string | undefined;
  title: string;
  from?: string;
  onNew?: (() => void) | undefined;
  onAll?: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("chat");
  const [query, setQuery] = useState(from);
  const [filter, setFilter] = useState<Filter>("all");
  const [request, setRequest] = useState<RoomDialogRequest>();
  const enter = useEnterThread(workspaceId);
  const agents = useAgents().data?.agents ?? [];
  const found = useSessions(workspaceId, { channelId, query, at: threadId });
  const all = found.data?.sessions ?? [];
  const sessions = all.filter((session) => passes(filter, session));
  const open = (id: string) => {
    onClose();
    if (id !== threadId) void enter(id);
  };
  return (
    <Sheet title={title} onClose={onClose}>
      <SearchField
        placeholder={t("sessions.search")}
        value={query}
        onChange={setQuery}
      />
      <Filters sessions={all} value={filter} onChange={setFilter} />
      {onNew === undefined ? null : (
        <button type="button" className="m-row m-snw" onClick={onNew}>
          <Icon name="plus" />
          <span className="m-tx">
            <b>{t("sessions.new")}</b>
          </span>
        </button>
      )}
      <ByAge
        sessions={sessions}
        row={(session) => (
          <SessionLine
            key={session.threadId}
            session={session}
            agent={
              channelId === undefined
                ? agents.find(({ id }) => id === session.agentId)
                : undefined
            }
            current={session.threadId === threadId}
            onOpen={() => open(session.threadId)}
            ask={setRequest}
          />
        )}
      />
      {found.isSuccess && sessions.length === 0 ? (
        <p className="m-emp">{t("sessions.none")}</p>
      ) : null}
      {found.isError ? (
        <p role="alert" className="text-sm text-danger">
          {found.error.message}
        </p>
      ) : null}
      {onAll === undefined ? null : (
        <button type="button" className="m-cat m-seeall" onClick={onAll}>
          {t("sessions.everyone")}
        </button>
      )}
      <RoomDialog
        workspaceId={workspaceId}
        request={request}
        onClose={() => setRequest(undefined)}
      />
    </Sheet>
  );
}
