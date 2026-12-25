import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNewAgent } from "../birth/new-agent.tsx";
import { Tabs } from "../kit/controls.tsx";
import { ToolPage } from "../shell/tool-page.tsx";

const tabs = ["agents", "roles", "talks"] as const;
export type TeamTab = (typeof tabs)[number];

/** The team's page: its groups, its roles, and what the agents tell each other. */
export function TeamFrame({
  workspaceId,
  tab,
  children,
}: {
  workspaceId: string;
  tab: TeamTab;
  children: ReactNode;
}) {
  const { t } = useTranslation("rooms");
  const navigate = useNavigate();
  const newAgent = useNewAgent();
  const go = (next: TeamTab) =>
    void navigate({
      to:
        next === "talks"
          ? "/w/$workspaceId/agent-talks"
          : "/w/$workspaceId/org",
      params: { workspaceId },
      search: next === "roles" ? { tab: "roles" } : {},
    });
  return (
    <ToolPage
      workspaceId={workspaceId}
      title={t("spaces.org")}
      text={t("team.text")}
      action={
        <button
          type="button"
          className="m-bt"
          onClick={() => newAgent(workspaceId)}
        >
          {t("team.agent")}
        </button>
      }
    >
      <Tabs
        label={t("spaces.org")}
        value={tab}
        options={tabs.map((id) => ({ id, label: t(`team.tabs.${id}`) }))}
        onChange={go}
      />
      {children}
    </ToolPage>
  );
}
