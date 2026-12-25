import { threadTitleSchema } from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  newThread,
  temporaryThread,
  useEnterThread,
} from "../app-views/branch-api.ts";
import { Icon } from "../kit/icon.tsx";
import { ApiError, apiVoid } from "../lib/api.ts";
import { openFinder } from "../sessions/side-view.ts";
import { useSummaryAction } from "../sessions/summary-action.ts";
import type { SessionCommand } from "./mention-trigger.ts";

export function TemporaryNote({ onLeave }: { onLeave: () => void }) {
  const { t } = useTranslation("chat");
  return (
    <div role="note" className="m-tb8">
      <Icon name="lock" />
      <span className="m-gr">
        <b>{t("temporaryNote.title")}</b> {t("temporaryNote.body")}
      </span>
      <button type="button" className="m-bt m-sm" onClick={onLeave}>
        {t("temporaryNote.leave")}
      </button>
    </div>
  );
}

export const noOpening = {
  onNewThread: undefined,
  onTemporary: undefined,
  onSession: undefined,
};

/** `/sessions`, `/summary` and `/rename`, from this conversation. */
function useSessionCommands(workspaceId: string, threadId: string) {
  const { t } = useTranslation("chat");
  const summarize = useSummaryAction(workspaceId, threadId);
  const queryClient = useQueryClient();
  return async ({ name, arg }: SessionCommand) => {
    if (name === "summary") {
      await summarize.command();
      return;
    }
    if (name === "rename") {
      if (arg === "") {
        throw new ApiError("nameNeeded", t("sessions.nameNeeded"), 400);
      }
      await apiVoid(`/api/threads/${encodeURIComponent(threadId)}`, {
        method: "PATCH",
        body: threadTitleSchema.parse({ title: arg }),
      });
      await queryClient.invalidateQueries();
      return;
    }
    openFinder(arg);
  };
}

/** What `/new` and `/temp` do from this conversation. */
export function useOpening(workspaceId: string, threadId: string) {
  const enter = useEnterThread(workspaceId);
  return {
    onNewThread: async (name: string | undefined) =>
      enter((await newThread(threadId, name)).id),
    onTemporary: async () => enter((await temporaryThread(threadId)).id),
    onSession: useSessionCommands(workspaceId, threadId),
  };
}

/**
 * What `/new` and `/temp` do here: a code session replaces `/new` with its
 * own (another session, same settings) and has no temporary thread (D-184).
 */
export function useOpeningFor(
  workspaceId: string,
  threadId: string,
  override: {
    skippable: boolean;
    onNewSession: (() => Promise<void>) | undefined;
  },
) {
  const opening = useOpening(workspaceId, threadId);
  if (override.onNewSession !== undefined) {
    return { ...noOpening, onNewThread: override.onNewSession };
  }
  return override.skippable ? opening : noOpening;
}
