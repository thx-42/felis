import type { McpServerStatus } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn.ts";
import { Button } from "../../ui/button.tsx";
import { ServiceLogo } from "../../ui/service-logo.tsx";
import { errorText } from "../errors.ts";
import { CardTop, SetCard } from "../kit.tsx";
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

const stateDots: Record<McpServerStatus["state"], string> = {
  connected: "",
  connect: "warn",
  error: "err",
  unchecked: "off",
};

const stateTints: Record<McpServerStatus["state"], string | undefined> = {
  connected: "var(--ok)",
  connect: "var(--warn)",
  error: "var(--danger)",
  unchecked: undefined,
};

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
      <div className="flex flex-wrap gap-2">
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
          className="btn-danger"
          disabled={remove.isPending}
          onClick={() => window.confirm(question) && remove.mutate(server.name)}
        >
          {t("servers.remove")}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(error)}
        </p>
      ) : null}
    </>
  );
}

function ServerTop({ server }: { server: McpServerStatus }) {
  const { t } = useTranslation("mcp");
  return (
    <CardTop
      face={<ServiceLogo name={server.name} title={server.title} />}
      title={server.title}
      subtitle={t(
        server.config.kind === "local" ? "servers.local" : "servers.remote",
      )}
      aside={
        <span
          className={cn(
            "flex flex-none items-center gap-2 text-[13px]",
            stateTones[server.state],
          )}
        >
          <i
            aria-hidden="true"
            className={cn("dot", stateDots[server.state])}
          />
          {t(`servers.states.${server.state}`)}
        </span>
      }
    />
  );
}

/** One connected server: its state, who may use it, and its tools. */
export function ServerCard({ workspaceId, server, agents }: Props) {
  const { t } = useTranslation("mcp");
  const [open, setOpen] = useState(false);
  const save = useSetMcpAccess(workspaceId);
  const given = (agent: AccessAgent) =>
    agent.mcp.some((grant) => grant.server === server.name);
  return (
    <fieldset
      aria-label={server.title}
      className="m-0 flex min-w-0 border-0 p-0"
    >
      <SetCard
        tint={stateTints[server.state]}
        className="min-h-0 w-full gap-3.5"
      >
        <div className="relative flex flex-col gap-3.5">
          <ServerTop server={server} />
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
            <p role="alert" className="text-sm text-danger">
              {errorText(save.error)}
            </p>
          ) : null}
          {server.tools.length > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              className="self-start"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              {t("servers.toolCount", { count: server.tools.length })}
            </Button>
          ) : null}
          {open ? (
            <ServerTools
              server={server}
              holders={agents.filter(given)}
              save={save}
            />
          ) : null}
          <Actions workspaceId={workspaceId} server={server} />
        </div>
      </SetCard>
    </fieldset>
  );
}
