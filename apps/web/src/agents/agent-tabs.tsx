import { z } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { AgentCat } from "../avatar/cat-avatar.tsx";
import { cn } from "../lib/cn.ts";
import { useAgent } from "./queries.ts";

export const agentTabs = [
  "profile",
  "model",
  "instructions",
  "memory",
  "library",
  "appearance",
  "computer",
  "tools",
] as const;

export const agentTabSchema = z.enum(agentTabs);
export type AgentTab = z.infer<typeof agentTabSchema>;

/** The page's search: which tab is open. */
export const agentSearchSchema = z.object({
  tab: agentTabSchema.optional().catch(undefined),
  note: z.string().optional().catch(undefined),
});

/** Personal agents alone have a memory and a library of their own. */
export function visibleAgentTabs(personal: boolean): readonly AgentTab[] {
  if (personal) return agentTabs;
  return agentTabs.filter((tab) => tab !== "memory" && tab !== "library");
}

function TabLink({
  agentId,
  tab,
  active,
  compact = false,
}: {
  agentId: string;
  tab: AgentTab;
  active: boolean;
  compact?: boolean;
}) {
  const { t } = useTranslation("agents");
  return (
    <Link
      to="/agents/$agentId"
      params={{ agentId }}
      search={{ tab }}
      aria-current={active ? "page" : undefined}
      className={cn(
        "nav-item no-underline",
        compact && "shrink-0",
        active && "on",
      )}
    >
      {t(`tabs.${tab}.label`)}
    </Link>
  );
}

/** The settings' tabs, in the column that usually lists rooms. */
export function AgentSettingsSidebar({
  agentId,
  tab,
}: {
  agentId: string;
  tab: AgentTab;
}) {
  const { t } = useTranslation("agents");
  const detail = useAgent(agentId).data;
  const header = detail?.file.header;
  const tabs = visibleAgentTabs(detail?.personal !== undefined);
  return (
    <nav
      aria-label={t("tabs.settingsLabel")}
      className="flex flex-col bg-panel"
    >
      <header className="flex items-center gap-2 border-b border-line p-4">
        {header === undefined ? null : <AgentCat agent={header} size={32} />}
        <div className="min-w-0">
          <h2 className="h2 truncate">
            {header?.name ?? t("tabs.agentFallback")}
          </h2>
          <p className="eyebrow">{t("tabs.settings")}</p>
        </div>
      </header>
      <div className="flex flex-col gap-1 p-2">
        {tabs.map((entry) => (
          <TabLink
            key={entry}
            agentId={agentId}
            tab={entry}
            active={entry === tab}
          />
        ))}
      </div>
    </nav>
  );
}

/** The same tabs across the top, where the column is hidden (phone). */
export function AgentTabStrip({
  agentId,
  tab,
}: {
  agentId: string;
  tab: AgentTab;
}) {
  const { t } = useTranslation("agents");
  const personal = useAgent(agentId).data?.personal !== undefined;
  const tabs = visibleAgentTabs(personal);
  return (
    <nav
      aria-label={t("tabs.label")}
      className="flex gap-1 overflow-x-auto border-b border-line pb-2 md:hidden"
    >
      {tabs.map((entry) => (
        <TabLink
          key={entry}
          agentId={agentId}
          tab={entry}
          active={entry === tab}
          compact
        />
      ))}
    </nav>
  );
}
