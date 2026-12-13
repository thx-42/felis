import { type McpServerStatus, toolPermissionSchema } from "@felis/shared";
import { useTranslation } from "react-i18next";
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
    return <p className="text-sm text-ink-3">{t("access.noTools")}</p>;
  }
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <h4 className="label">{title}</h4>
      <ul className="max-h-96 overflow-auto text-sm">
        {server.tools.map((tool) => (
          <li
            key={tool.name}
            className="row justify-between gap-3 rounded-none border-t border-line py-2"
          >
            <span className="min-w-0">
              <code className="mono text-xs break-all">{tool.name}</code>
              <span className="line-clamp-1 text-xs text-ink-3">
                {tool.description}
              </span>
            </span>
            <Select
              label={t("access.permissionOf", { tool: tool.name })}
              value={permissionOf(agent, server.name, tool)}
              options={toolPermissionSchema.options.map((option) => ({
                id: option,
                label: t(`access.permissions.${option}`),
              }))}
              onChange={(id) => set(tool.name, id)}
              disabled={save.isPending}
              className="h-9 w-auto flex-none"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
