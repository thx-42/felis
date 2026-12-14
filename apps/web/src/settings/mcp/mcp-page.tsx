import { useSearch } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn.ts";
import { AddServer } from "./add-server.tsx";
import { ConnectedServers } from "./connected-servers.tsx";

/** What the authorization page's return said. */
function Outcome() {
  const { t } = useTranslation("mcp");
  const { result, server = "" } = useSearch({
    from: "/app/w/$workspaceId/settings",
  });
  if (!result) return null;
  return (
    <p
      role="status"
      className={cn(
        "card p-3 text-sm",
        result === "connected" ? "text-ok" : "text-danger",
      )}
    >
      {t(`page.${result}`, { server })}
    </p>
  );
}

/** "MCP": the workspace's servers and who may use them. */
export function McpPage({ workspaceId }: { workspaceId: string }) {
  return (
    <div className="flex max-w-[760px] flex-col gap-7">
      <Outcome />
      <ConnectedServers workspaceId={workspaceId} />
      <AddServer workspaceId={workspaceId} />
    </div>
  );
}
