import { useNavigate, useParams } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { useSpace } from "../space/queries.ts";
import { AgentSetup } from "./agent-setup.tsx";
import { OnboardingLayout } from "./onboarding-layout.tsx";

/** A new agent on a page of its own: the first one, and small screens. */
export function AgentPage() {
  const { t } = useTranslation("onboarding");
  const params = useParams({ strict: false });
  const workspaceId = params.workspaceId ?? "";
  const navigate = useNavigate();
  const space = useSpace();
  const first = !useAgents().data?.agents.some(
    (entry) => entry.workspaceId === workspaceId,
  );
  // Whose the agent may be depends on knowing where we are.
  if (space === undefined) return null;
  return (
    <OnboardingLayout
      step={first ? 4 : undefined}
      title={t("agent.title")}
      wide
    >
      <AgentSetup
        workspaceId={workspaceId}
        personalOnly={space.id === workspaceId}
        onBorn={(threadId) =>
          navigate({
            to: "/welcome/$workspaceId/birth/$threadId",
            params: { workspaceId, threadId },
          })
        }
        onCancel={
          first
            ? undefined
            : () =>
                void navigate({
                  to: "/w/$workspaceId",
                  params: { workspaceId },
                })
        }
      />
    </OnboardingLayout>
  );
}
