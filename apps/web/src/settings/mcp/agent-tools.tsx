import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Card } from "../../ui/card.tsx";
import { errorText } from "../errors.ts";
import { type AccessAgent, withServer } from "./access-grants.ts";
import { useMcpAccess, useMcpServers, useSetMcpAccess } from "./queries.ts";
import { ToolList } from "./tool-list.tsx";

function ServerAccess({
  workspaceId,
  agent,
}: {
  workspaceId: string;
  agent: AccessAgent;
}) {
  const { t } = useTranslation("mcp");
  const servers = useMcpServers(workspaceId);
  const save = useSetMcpAccess(workspaceId);
  const [open, setOpen] = useState<string>();
  const error = servers.error ?? save.error;
  const shown = servers.data?.find((server) => server.name === open);
  const given = (name: string) =>
    agent.mcp.some((grant) => grant.server === name);
  return (
    <div className="flex flex-col gap-3">
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(error)}
        </p>
      ) : null}
      {servers.data?.length === 0 ? (
        <p className="text-sm text-ink-3">{t("servers.empty")}</p>
      ) : null}
      <ul className="grid gap-2 sm:grid-cols-2">
        {servers.data?.map((server) => (
          <li key={server.id} className="row justify-between gap-2 text-sm">
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={given(server.name)}
                disabled={
                  save.isPending ||
                  (server.config.kind === "local" &&
                    !agent.computer &&
                    !given(server.name))
                }
                onChange={() =>
                  save.mutate({
                    memberId: agent.memberId,
                    mcp: withServer(
                      agent.mcp,
                      server.name,
                      !given(server.name),
                    ),
                  })
                }
              />
              {server.title}
            </label>
            {given(server.name) ? (
              <button
                type="button"
                aria-expanded={open === server.name}
                onClick={() =>
                  setOpen(open === server.name ? undefined : server.name)
                }
                className="min-h-[var(--touch)] px-2 text-accent underline"
              >
                {t("access.tools")}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {servers.data?.some((s) => s.config.kind === "local") &&
      !agent.computer ? (
        <p className="text-sm text-ink-3">{t("access.needsComputer")}</p>
      ) : null}
      {shown && given(shown.name) ? (
        <ToolList agent={agent} server={shown} save={save} />
      ) : null}
    </div>
  );
}

/** An agent's page, "Outils": the MCP servers and tools it may use. */
export function AgentTools({
  workspaceId,
  agentId,
}: {
  workspaceId: string;
  agentId: string;
}) {
  const { t } = useTranslation(["mcp", "common"]);
  const agents = useMcpAccess(workspaceId);
  const agent = agents.data?.find((entry) => entry.agentId === agentId);
  return (
    <Card className="flex flex-col gap-3">
      <p className="text-sm text-ink-3">
        {t("agent.help")}{" "}
        <Link
          to="/w/$workspaceId/settings"
          params={{ workspaceId }}
          search={{ section: "mcp" }}
          className="text-accent underline"
        >
          {t("agent.manage")}
        </Link>
      </p>
      {agents.isError ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(agents.error)}
        </p>
      ) : null}
      {agents.isPending ? (
        <p className="text-sm text-ink-3">{t("common:loading")}</p>
      ) : null}
      {agent ? <ServerAccess workspaceId={workspaceId} agent={agent} /> : null}
    </Card>
  );
}
