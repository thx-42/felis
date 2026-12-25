import type { McpServerStatus } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../ui/button.tsx";
import type { AccessAgent } from "./access-grants.ts";
import type { useSetMcpAccess } from "./queries.ts";
import { ToolList } from "./tool-list.tsx";

/** A server's tools; with holders, what each one may do with them. */
export function ServerTools({
  server,
  holders,
  save,
}: {
  server: McpServerStatus;
  holders: AccessAgent[];
  save: ReturnType<typeof useSetMcpAccess>;
}) {
  const { t } = useTranslation("mcp");
  const [chosen, setChosen] = useState<string>();
  const agent =
    holders.find((entry) => entry.memberId === chosen) ?? holders[0];
  if (!agent) {
    return (
      <p className="mono text-xs break-words">
        {server.tools.map((tool) => tool.name).join(" · ")}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {holders.length > 1 ? (
        <div className="flex flex-wrap gap-[5px]">
          {holders.map((holder) => (
            <Button
              key={holder.memberId}
              variant={holder === agent ? "secondary" : "ghost"}
              aria-pressed={holder === agent}
              onClick={() => setChosen(holder.memberId)}
            >
              {t("access.toolsTitle", {
                server: server.title,
                agent: holder.name,
              })}
            </Button>
          ))}
        </div>
      ) : null}
      <ToolList agent={agent} server={server} save={save} />
    </div>
  );
}
