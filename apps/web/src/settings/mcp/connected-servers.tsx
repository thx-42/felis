import { useTranslation } from "react-i18next";
import { icons } from "../../manage/icons.ts";
import { errorText } from "../errors.ts";
import { cardGrid, EmptyState, GroupHead } from "../kit.tsx";
import { useMcpAccess, useMcpServers } from "./queries.ts";
import { ServerCard } from "./server-card.tsx";

/** "Serveurs connectés": each server with its agents, side by side. */
export function ConnectedServers({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["mcp", "common"]);
  const servers = useMcpServers(workspaceId);
  const access = useMcpAccess(workspaceId);
  const error = servers.error ?? access.error;
  const list = servers.data;
  return (
    <section className="flex flex-col">
      <GroupHead
        title={t("servers.title")}
        meta={list === undefined ? undefined : list.length}
      />
      <div className="mb-3 flex flex-col gap-1">
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {errorText(error)}
          </p>
        ) : null}
        {servers.isPending ? (
          <p className="text-sm text-ink-3">{t("common:loading")}</p>
        ) : null}
        {list?.length === 0 ? (
          <EmptyState icon={icons.mcp} text={t("servers.empty")} />
        ) : null}
      </div>
      {list === undefined || list.length === 0 ? null : (
        <div className={cardGrid}>
          {list.map((server) => (
            <ServerCard
              key={server.id}
              workspaceId={workspaceId}
              server={server}
              agents={access.data ?? []}
            />
          ))}
        </div>
      )}
    </section>
  );
}
