import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { cn } from "../lib/cn.ts";
import { Input } from "../ui/input.tsx";
import { useSessions } from "./queries.ts";
import { whenSaid } from "./session-list.tsx";
import { SessionOrigin } from "./session-row.tsx";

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
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4 md:px-7">
      <Input
        type="search"
        aria-label={t("sessions.search")}
        placeholder={t("sessions.search")}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="flex flex-wrap gap-1.5">
        {kinds.map((entry) => (
          <button
            key={entry}
            type="button"
            aria-pressed={kind === entry}
            onClick={() => setKind(entry)}
            className={cn(
              "rounded-full border border-line-2 px-3 py-1 text-xs text-ink-2",
              kind === entry && "border-accent bg-accent-soft text-ink",
            )}
          >
            {t(`sessions.kinds.${entry}`)}
          </button>
        ))}
      </div>
      {found.isSuccess && sessions.length === 0 ? (
        <p className="t3 text-sm">{t("sessions.none")}</p>
      ) : null}
      {found.isError ? (
        <p role="alert" className="text-sm text-danger">
          {found.error.message}
        </p>
      ) : null}
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {sessions.map((session) => (
          <li key={session.threadId} className="card">
            <Link
              to="/w/$workspaceId/t/$threadId"
              params={{ workspaceId, threadId: session.threadId }}
              className="flex h-full flex-col gap-2 p-4 no-underline hover:bg-hover"
            >
              <span className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-semibold text-ink">
                    {session.title}
                  </span>
                  {session.origin ? (
                    <SessionOrigin origin={session.origin} />
                  ) : null}
                </span>
                <span className="t3 flex-none text-xs">
                  {whenSaid(session.lastAt)}
                </span>
              </span>
              <span className="line-clamp-3 flex-1 text-sm text-ink-2">
                {query ? session.excerpt : (session.summary ?? session.excerpt)}
              </span>
              <span className="self-start rounded-full border border-line-2 px-2.5 py-0.5 text-xs text-ink-3">
                {session.kind === "room"
                  ? `# ${session.place}`
                  : (agents.find((a) => a.id === session.agentId)?.name ?? "")}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
