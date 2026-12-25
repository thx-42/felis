import { useTranslation } from "react-i18next";
import { AgentLink } from "../dms/agent-link.tsx";
import { UnreadDot } from "../dms/unread-dot.tsx";
import { Face } from "./faces.tsx";
import { useMainAgent } from "./use-main-agent.ts";

/** One's main agent, always a tap away on a phone. */
export function MainAgentFace({ here }: { here?: string | undefined }) {
  const { t } = useTranslation("shell");
  const main = useMainAgent();
  if (main === undefined || main.agent.id === here) return null;
  return (
    <AgentLink
      entry={main}
      className="m-mnb"
      label={t("dock.main", { name: main.agent.name })}
    >
      <Face who={main.agent} size={36} />
      <UnreadDot count={main.dm?.unread ?? 0} />
    </AgentLink>
  );
}
