import { z } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { IconTile } from "../kit/bits.tsx";
import { useDesktop } from "../kit/device.ts";
import { Icon, type IconName } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";

export const agentTabs = [
  "profile",
  "appearance",
  "model",
  "instructions",
  "memory",
  "library",
  "tools",
  "answers",
  "represent",
  "computer",
  "initiative",
] as const;

export const agentTabSchema = z.enum(agentTabs);
export type AgentTab = z.infer<typeof agentTabSchema>;

/** The page's search: which tab is open. */
export const agentSearchSchema = z.object({
  tab: agentTabSchema.optional().catch(undefined),
  note: z.string().optional().catch(undefined),
});

/** A personal agent alone has notes of its own, and an owner to represent. */
export function visibleAgentTabs(personal: boolean): readonly AgentTab[] {
  if (personal) return agentTabs;
  return agentTabs.filter((tab) => tab !== "library" && tab !== "represent");
}

const icons: Record<AgentTab, IconName> = {
  profile: "ppl",
  appearance: "art",
  model: "bolt",
  instructions: "pen",
  memory: "tack",
  library: "note",
  tools: "all",
  answers: "msg",
  represent: "ppl",
  computer: "screen",
  initiative: "sun",
};

/** An agent's settings, one line each: beside the page, or the page itself on a phone. */
export function AgentTabList({
  agentId,
  personal,
  current,
}: {
  agentId: string;
  personal: boolean;
  current: AgentTab | undefined;
}) {
  const { t } = useTranslation("agents");
  const desktop = useDesktop();
  return (
    <div className={desktop ? "m-snv" : "m-box"}>
      {visibleAgentTabs(personal).map((tab) => (
        <Link
          key={tab}
          to="/agents/$agentId"
          params={{ agentId }}
          search={{ tab }}
          replace
          aria-current={tab === current ? "page" : undefined}
          className={cn(
            "m-row no-underline",
            desktop && tab === current && "m-on",
          )}
        >
          <IconTile name={icons[tab]} />
          <span className="m-tx">{t(`tabs.${tab}.label`)}</span>
          {desktop ? null : <Icon name="go" />}
        </Link>
      ))}
    </div>
  );
}
