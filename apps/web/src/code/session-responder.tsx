import type { ProjectSession } from "@felis/shared";
import { useState } from "react";
import { errorText } from "../settings/errors.ts";
import {
  draftOf,
  type ResponderDraft,
  ResponderPicker,
  responderOf,
} from "./responder-picker.tsx";
import { useSetResponder } from "./sessions-queries.ts";

/** Who answers a session, changed from its input as soon as a choice is whole (D-175, D-222). */
export function SessionResponder({
  workspaceId,
  session,
  agentName,
}: {
  workspaceId: string;
  session: ProjectSession;
  agentName: string;
}) {
  const set = useSetResponder(workspaceId, session);
  const { responder: current } = session;
  const [draft, setDraft] = useState(() => draftOf(current));
  // Changed by someone else, or on another device: the picker follows.
  const [shown, setShown] = useState(current);
  if (JSON.stringify(shown) !== JSON.stringify(current)) {
    setShown(current);
    setDraft(draftOf(current));
  }
  const change = (next: ResponderDraft) => {
    setDraft(next);
    const responder = responderOf(next);
    if (responder !== undefined) {
      set.mutate(responder, { onError: () => setDraft(draftOf(current)) });
    }
  };
  return (
    <>
      <ResponderPicker
        workspaceId={workspaceId}
        agentName={agentName}
        value={draft}
        onChange={change}
        disabled={session.state !== "active"}
      />
      {set.isError ? (
        <span role="alert" className="text-danger text-xs">
          {errorText(set.error)}
        </span>
      ) : null}
    </>
  );
}
