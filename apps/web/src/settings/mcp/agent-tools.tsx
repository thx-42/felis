import type { McpServerStatus } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Box } from "../../kit/bits.tsx";
import { Switch } from "../../kit/controls.tsx";
import { Fold } from "../../kit/fold.tsx";
import { Row } from "../../kit/row.tsx";
import { errorText } from "../errors.ts";
import { type AccessAgent, withServer } from "./access-grants.ts";
import { useMcpAccess, useMcpServers, useSetMcpAccess } from "./queries.ts";
import { ToolList } from "./tool-list.tsx";

/** One application: given or not, then what each of its tools may do. */
function ServerLine({
  server,
  agent,
  save,
}: {
  server: McpServerStatus;
  agent: AccessAgent;
  save: ReturnType<typeof useSetMcpAccess>;
}) {
  const { t } = useTranslation("mcp");
  const given = agent.mcp.some((grant) => grant.server === server.name);
  const stuck = server.config.kind === "local" && !agent.computer && !given;
  const toggle = (
    <Switch
      label={server.title}
      checked={given}
      disabled={save.isPending || stuck}
      onChange={(on) =>
        save.mutate({
          memberId: agent.memberId,
          mcp: withServer(agent.mcp, server.name, on),
        })
      }
    />
  );
  return (
    <>
      <Row
        title={server.title}
        text={stuck ? t("access.needsComputer") : undefined}
        aside={toggle}
      />
      {given ? (
        <Fold
          title={t("access.tools")}
          aside={<span className="m-val">{server.tools.length}</span>}
        >
          <ToolList agent={agent} server={server} save={save} />
        </Fold>
      ) : null}
    </>
  );
}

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
  const error = servers.error ?? save.error;
  return (
    <>
      {error ? (
        <p role="alert" className="m-err">
          {errorText(error)}
        </p>
      ) : null}
      {servers.data?.length === 0 ? (
        <p className="m-none">{t("servers.empty")}</p>
      ) : null}
      {servers.data?.length ? (
        <Box>
          {servers.data.map((server) => (
            <ServerLine
              key={server.id}
              server={server}
              agent={agent}
              save={save}
            />
          ))}
        </Box>
      ) : null}
    </>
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
    <section>
      <p className="m-hint2">
        {t("agent.help")}{" "}
        <Link
          to="/w/$workspaceId/settings"
          params={{ workspaceId }}
          search={{ section: "mcp" }}
          className="text-accent"
        >
          {t("agent.manage")}
        </Link>
      </p>
      {agents.isError ? (
        <p role="alert" className="m-err">
          {errorText(agents.error)}
        </p>
      ) : null}
      {agents.isPending ? (
        <p className="m-none">{t("common:loading")}</p>
      ) : null}
      {agent ? <ServerAccess workspaceId={workspaceId} agent={agent} /> : null}
    </section>
  );
}
