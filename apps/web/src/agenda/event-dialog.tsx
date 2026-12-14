import type { PlannedEvent } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { draftOf, type EventDraft, inputOf, newDraft } from "./event-draft.ts";
import { EventFields } from "./event-fields.tsx";
import { useEventChange } from "./queries.ts";

/** What the dialog opens on: a day to fill, or an event to read or change. */
export type EventTarget =
  | { day: Date; hour?: number }
  | { event: PlannedEvent };

export function EventDialog({
  workspaceId,
  target,
  onClose,
}: {
  workspaceId: string;
  target: EventTarget;
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const [confirming, setConfirming] = useState(false);
  const event = "event" in target ? target.event : undefined;
  const [draft, setDraft] = useState<EventDraft>(() =>
    "event" in target
      ? draftOf(target.event)
      : newDraft(target.day, new Date(), target.hour),
  );
  const members = useSidebar(workspaceId).data?.members ?? [];
  const change = useEventChange(workspaceId);
  const input = inputOf(draft);
  const mine = event?.mine ?? true;
  const id = event && { id: event.id };
  return (
    <FormDialog
      wide
      title={t(event ? "agenda.event.edit" : "agenda.event.new")}
      submitLabel={t(event ? "agenda.event.save" : "agenda.event.create")}
      canSubmit={mine && input !== undefined}
      state={{
        isPending: change.isPending,
        error: change.error ? new Error(errorText(change.error)) : null,
      }}
      extra={
        event && mine ? (
          <Button
            variant="danger"
            disabled={change.isPending}
            // A second click confirms: a series goes with all its occurrences.
            onClick={() => {
              if (!confirming) return setConfirming(true);
              change.mutate({ ...id }, { onSuccess: onClose });
            }}
          >
            {t(
              confirming
                ? event.repeat === "none"
                  ? "agenda.event.deleteConfirm"
                  : "agenda.event.deleteSeries"
                : "agenda.event.delete",
            )}
          </Button>
        ) : null
      }
      onSubmit={() => {
        if (input) change.mutate({ ...id, input }, { onSuccess: onClose });
      }}
      onClose={onClose}
    >
      <fieldset disabled={!mine} className="flex flex-col gap-3">
        <EventFields
          draft={draft}
          agents={stillHere(members).filter(
            (member) => member.kind === "agent" && !member.theirs,
          )}
          onChange={setDraft}
        />
      </fieldset>
      <p className="t3 text-xs">
        {t(mine ? "agenda.event.hint" : "agenda.event.notMine")}
      </p>
    </FormDialog>
  );
}
