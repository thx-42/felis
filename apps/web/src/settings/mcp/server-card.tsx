import type { McpServerStatus } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Pill } from "../../kit/bits.tsx";
import { Fold } from "../../kit/fold.tsx";
import { Button } from "../../ui/button.tsx";
import { ServiceLogo } from "../../ui/service-logo.tsx";
import { errorText } from "../errors.ts";
import { type AccessAgent, withServer } from "./access-grants.ts";
import { AgentChips } from "./agent-chips.tsx";
import {
  useCheckServer,
  useConnectServer,
  useRemoveServer,
  useSetMcpAccess,
} from "./queries.ts";
import { ServerTools } from "./server-tools.tsx";

export const stateTones: Record<McpServerStatus["state"], string> = {
  connected: "text-ok",
  connect: "text-warn",
  error: "text-danger",
  unchecked: "text-ink-3",
};

const pillTones = {
  connected: "good",
  connect: "ask",
  error: "ask",
  unchecked: "plain",
} as const;

type Props = {
  workspaceId: string;
  server: McpServerStatus;
  agents: AccessAgent[];
};

function useServerActions(workspaceId: string, server: McpServerStatus) {
  const connect = useConnectServer(workspaceId);
  const check = useCheckServer(workspaceId);
  const remove = useRemoveServer(workspaceId);
  return {
    connect,
    check,
    remove,
    error: connect.error ?? check.error ?? remove.error,
    oauth: server.config.kind === "remote" && server.config.oauth !== undefined,
  };
}

function Actions({ workspaceId, server }: Omit<Props, "agents">) {
  const { t } = useTranslation("mcp");
  const { connect, check, remove, error, oauth } = useServerActions(
    workspaceId,
    server,
  );
  const question = t("servers.removeConfirm", { server: server.title });
  const waiting = server.state === "connect";
  return (
    <>
      <div className="m-flx mt-[13px] flex-wrap justify-end">
        {oauth ? (
          <Button
            variant={waiting ? "accent" : "ghost"}
            size="sm"
            disabled={connect.isPending}
            onClick={() => connect.mutate(server.name)}
          >
            {waiting ? t("servers.connect") : t("servers.reconnect")}
          </Button>
        ) : null}
        {waiting ? null : (
          <Button
            variant="ghost"
            size="sm"
            disabled={check.isPending}
            onClick={() => check.mutate(server.name)}
          >
            {check.isPending ? t("servers.reading") : t("servers.refresh")}
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          className="text-danger"
          disabled={remove.isPending}
          onClick={() => window.confirm(question) && remove.mutate(server.name)}
        >
          {t("servers.remove")}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="m-err">
          {errorText(error)}
        </p>
      ) : null}
    </>
  );
}

/** One connected server: its state, who may use it, and its tools. */
export function ServerCard({ workspaceId, server, agents }: Props) {
  const { t } = useTranslation("mcp");
  const save = useSetMcpAccess(workspaceId);
  const given = (agent: AccessAgent) =>
    agent.mcp.some((grant) => grant.server === server.name);
  return (
    <Fold
      lead={<ServiceLogo name={server.name} title={server.title} />}
      title={server.title}
      text={
        server.tools.length > 0
          ? t("servers.toolCount", { count: server.tools.length })
          : t(
              server.config.kind === "local"
                ? "servers.local"
                : "servers.remote",
            )
      }
      aside={
        <Pill tone={pillTones[server.state]}>
          {t(`servers.states.${server.state}`)}
        </Pill>
      }
      startOpen={server.state === "connect" || server.state === "error"}
    >
      <fieldset aria-label={server.title} className="contents">
        <AgentChips
          server={server.title}
          agents={agents}
          local={server.config.kind === "local"}
          given={given}
          disabled={save.isPending}
          onToggle={(agent) =>
            save.mutate({
              memberId: agent.memberId,
              mcp: withServer(agent.mcp, server.name, !given(agent)),
            })
          }
        />
        {save.error ? (
          <p role="alert" className="m-err">
            {errorText(save.error)}
          </p>
        ) : null}
        {server.tools.length > 0 ? (
          <Fold title={t("servers.toolCount", { count: server.tools.length })}>
            <ServerTools
              server={server}
              holders={agents.filter(given)}
              save={save}
            />
          </Fold>
        ) : null}
        <Actions workspaceId={workspaceId} server={server} />
      </fieldset>
    </Fold>
  );
}
