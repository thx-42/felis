import { type McpServerStatus, toolPermissionSchema } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Row } from "../../kit/row.tsx";
import { Select } from "../../ui/select.tsx";
import {
  type AccessAgent,
  permissionOf,
  withPermission,
} from "./access-grants.ts";
import type { useSetMcpAccess } from "./queries.ts";

/** One server's tools for one agent, each with what happens when it is used. */
export function ToolList({
  agent,
  server,
  save,
}: {
  agent: AccessAgent;
  server: McpServerStatus;
  save: ReturnType<typeof useSetMcpAccess>;
}) {
  const { t } = useTranslation("mcp");
  const title = t("access.toolsTitle", {
    server: server.title,
    agent: agent.name,
  });
  const set = (tool: string, value: string) =>
    save.mutate({
      memberId: agent.memberId,
      mcp: withPermission(
        agent.mcp,
        server.name,
        tool,
        toolPermissionSchema.parse(value),
      ),
    });
  if (server.tools.length === 0) {
    return <p className="m-none">{t("access.noTools")}</p>;
  }
  return (
    <section aria-label={title}>
      {server.tools.map((tool) => (
        <Row
          key={tool.name}
          title={
            <code className="mono text-[13px] break-all">{tool.name}</code>
          }
          text={<span className="line-clamp-1">{tool.description}</span>}
          aside={
            <Select
              className="m-stsel"
              label={t("access.permissionOf", { tool: tool.name })}
              value={permissionOf(agent, server.name, tool)}
              options={toolPermissionSchema.options.map((option) => ({
                id: option,
                label: t(`access.permissions.${option}`),
              }))}
              onChange={(id) => set(tool.name, id)}
              disabled={save.isPending}
            />
          }
        />
      ))}
    </section>
  );
}
