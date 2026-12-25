import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { Row } from "../kit/row.tsx";
import { useConnectServer, useMcpServers } from "../settings/mcp/queries.ts";
import { stateTones } from "../settings/mcp/server-card.tsx";
import { Button } from "../ui/button.tsx";
import { CardError } from "./card-pan.tsx";

/** Where each server of an accepted card stands, and its sign-in if due. */
export function McpCardServers({
  workspaceId,
  messageId,
  names,
}: {
  workspaceId: string;
  messageId: string;
  names: string[];
}) {
  const { t } = useTranslation("mcp");
  const servers = useMcpServers(workspaceId);
  const connect = useConnectServer(workspaceId, messageId);
  const shown = servers.data?.filter((server) => names.includes(server.name));
  return (
    <>
      <p role="status" className="text-ok!">
        {t("card.added")}
      </p>
      {shown?.length === 0 ? <p>{t("card.removed")}</p> : null}
      {shown?.length ? (
        <Box>
          {shown.map((server) => (
            <Row
              key={server.id}
              title={server.title}
              text={
                <>
                  <span className={stateTones[server.state]}>
                    {t(`servers.states.${server.state}`)}
                  </span>
                  {server.tools.length > 0
                    ? ` · ${t("servers.toolCount", { count: server.tools.length })}`
                    : null}
                </>
              }
              aside={
                server.state === "connect" ? (
                  <Button
                    variant="accent"
                    size="sm"
                    disabled={connect.isPending}
                    onClick={() => connect.mutate(server.name)}
                  >
                    {t("servers.connect")}
                  </Button>
                ) : null
              }
            />
          ))}
        </Box>
      ) : null}
      <CardError error={servers.error ?? connect.error} />
    </>
  );
}
