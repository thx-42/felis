import { useNavigate, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { useAgents } from "../agents/queries.ts";
import { markArrival } from "../onboarding/arrival.ts";
import { useMe } from "../onboarding/queries.ts";
import { useSpace } from "../space/queries.ts";
import { BirthRoom } from "./birth-room.tsx";

/** The birth on a page of its own: the first agent, and small screens. */
export function BirthPage() {
  const params = useParams({ strict: false });
  const workspaceId = params.workspaceId ?? "";
  const threadId = params.threadId ?? "";
  const agentsQuery = useAgents();
  const agents = agentsQuery.data?.agents ?? [];
  const me = useMe().data;
  const navigate = useNavigate();
  // One's own space has no home page: stay in the talk with the new agent.
  const own = useSpace()?.id === workspaceId;
  const firstRun =
    own &&
    agentsQuery.data !== undefined &&
    agents.length <= 1 &&
    me !== undefined &&
    me.workspaces.length === 0;
  // The workspace made from the card must not swap the room under the card.
  const [waited, setWaited] = useState(false);
  if (firstRun && !waited) setWaited(true);
  const waitForWorkspace = firstRun || waited;
  const home = own
    ? ({
        to: "/w/$workspaceId/t/$threadId",
        params: { workspaceId, threadId },
      } as const)
    : ({ to: "/w/$workspaceId", params: { workspaceId } } as const);

  function arrive() {
    if (agents.length <= 1) markArrival(localStorage);
    void navigate(home);
  }

  /** Without any agent left, back to choosing what will make one think. */
  function leave() {
    const others = agents.some((entry) => entry.workspaceId === workspaceId);
    void navigate(
      others && agents.length > 1
        ? home
        : { to: "/welcome/$workspaceId/agent", params: { workspaceId } },
    );
  }

  return (
    <main className="flex h-dvh flex-col bg-bg pt-[env(safe-area-inset-top)] text-ink">
      <BirthRoom
        workspaceId={workspaceId}
        threadId={threadId}
        onBorn={arrive}
        onDiscarded={leave}
        waitForWorkspace={waitForWorkspace}
      />
    </main>
  );
}
