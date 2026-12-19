import type { AgentSummary } from "@felis/shared";
import { useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { useMe } from "../onboarding/queries.ts";
import { MySpace } from "../space/my-space.tsx";
import { DmMenu } from "./dm-menu.tsx";
import { DmRow } from "./dm-row.tsx";
import { useDms } from "./queries.ts";
import { Today } from "./today.tsx";

function agentMap(agents: readonly AgentSummary[]): Map<string, AgentSummary> {
  return new Map(agents.map((agent) => [agent.id, agent]));
}

export function MessagesPage() {
  const { t } = useTranslation(["dms", "common"]);
  const dms = useDms();
  const agents = useAgents();
  const me = useMe();
  const byId = agentMap(agents.data?.agents ?? []);
  const workspaceName = new Map(
    (me.data?.workspaces ?? []).map((workspace) => [
      workspace.id,
      workspace.name,
    ]),
  );

  const today = useRouterState({
    select: (state) => state.location.hash === "today",
  });
  if (today || window.matchMedia("(min-width: 768px)").matches)
    return <Today />;
  return (
    <section className="flex flex-1 flex-col gap-4 px-3 py-4">
      <MySpace />
      <h1 className="h1 px-2">{t("page.title")}</h1>
      {dms.isPending ? (
        <p className="t3 px-2 text-sm">{t("common:loading")}</p>
      ) : dms.isError ? (
        <p role="alert" className="px-2 text-sm text-danger">
          {t("page.loadError")}
        </p>
      ) : dms.data.dms.length === 0 ? (
        <p className="t3 px-2 text-sm">{t("page.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {dms.data.dms.map((dm) => {
            const agent = byId.get(dm.agentId);
            const workspaceLabel = workspaceName.get(dm.workspaceId);
            return (
              <li key={dm.channelId}>
                <DmMenu dm={dm} name={agent?.name ?? t("agentFallback")}>
                  <DmRow
                    dm={dm}
                    agent={agent}
                    {...(workspaceLabel === undefined
                      ? {}
                      : { workspaceName: workspaceLabel })}
                  />
                </DmMenu>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
