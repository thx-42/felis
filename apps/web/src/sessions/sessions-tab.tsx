import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { Pill } from "../kit/bits.tsx";
import { Chips, SearchField } from "../kit/controls.tsx";
import { Icon } from "../kit/icon.tsx";
import { Face } from "../shell/faces.tsx";
import { useSessions } from "./queries.ts";
import { whenSaid } from "./session-list.tsx";
import { SessionOrigin } from "./session-origin.tsx";

const kinds = ["all", "room", "dm"] as const;

/** Every conversation one may read, searched in what was said. */
export function SessionsTab({
  workspaceId,
  searched = "",
}: {
  workspaceId: string;
  /** What the search at the top asked for. */
  searched?: string | undefined;
}) {
  const { t } = useTranslation("chat");
  const [query, setQuery] = useState(searched);
  const [kind, setKind] = useState<(typeof kinds)[number]>("all");
  const agents = useAgents().data?.agents ?? [];
  const found = useSessions(workspaceId, { query });
  const sessions = (found.data?.sessions ?? []).filter(
    (entry) => kind === "all" || entry.kind === kind,
  );
  return (
    <div className="m-code-sessions">
      <SearchField
        placeholder={t("sessions.search")}
        value={query}
        onChange={setQuery}
      />
      <Chips
        label={t("sessions.allTitle")}
        value={kind}
        options={kinds.map((entry) => ({
          id: entry,
          label: t(`sessions.kinds.${entry}`),
        }))}
        onChange={setKind}
      />
      {found.isSuccess && sessions.length === 0 ? (
        <p className="m-emp">{t("sessions.none")}</p>
      ) : null}
      {found.isError ? (
        <p role="alert" className="m-err">
          {found.error.message}
        </p>
      ) : null}
      <div className="m-lst">
        {sessions.map((session) => {
          const agent = agents.find((one) => one.id === session.agentId);
          return (
            <Link
              key={session.threadId}
              to="/w/$workspaceId/t/$threadId"
              params={{ workspaceId, threadId: session.threadId }}
              className="m-row m-code-sessionrow"
            >
              {session.kind === "room" ? (
                <span className="m-ic" aria-hidden="true">
                  <Icon name="hash" />
                </span>
              ) : agent === undefined ? (
                <span className="m-ic" aria-hidden="true">
                  <Icon name="msg" />
                </span>
              ) : (
                <Face who={agent} size={36} />
              )}
              <span className="m-tx">
                <b>{session.title}</b>
                <p>
                  {session.origin ? (
                    <SessionOrigin origin={session.origin} />
                  ) : null}{" "}
                  {query
                    ? session.excerpt
                    : (session.summary ?? session.excerpt)}
                </p>
              </span>
              <span className="m-flx m-code-sessmeta">
                <span className="m-pc2">
                  {session.kind === "room"
                    ? `# ${session.place}`
                    : (agent?.name ?? "")}
                </span>
                <Pill>{whenSaid(session.lastAt)}</Pill>
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
