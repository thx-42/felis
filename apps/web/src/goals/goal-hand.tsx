import type { SidebarMember } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { RowButton } from "../kit/row.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { errorText } from "../settings/errors.ts";
import { assigneeOf, useGoalPeople } from "./goal-people.tsx";
import type { useGoalAction } from "./goal-queries.ts";

/** Gives what an agent had in hand to another agent, or to a team. */
export function HandOver({
  workspaceId,
  from,
  action,
}: {
  workspaceId: string;
  from: SidebarMember | undefined;
  action: ReturnType<typeof useGoalAction>;
}) {
  const { t } = useTranslation("goals");
  const [open, setOpen] = useState(false);
  const { options } = useGoalPeople(workspaceId);
  if (!from) return null;
  return (
    <>
      <button type="button" className="m-bt m-sm" onClick={() => setOpen(true)}>
        {t("hand")}
      </button>
      {open ? (
        <Sheet title={t("handTitle")} onClose={() => setOpen(false)}>
          {action.error ? (
            <p role="alert" className="mb-2 text-sm text-danger">
              {errorText(action.error)}
            </p>
          ) : null}
          <div className="m-box">
            {options
              .filter(({ id }) => id !== `member:${from.id}`)
              .map(({ id, icon, label, hint }) => (
                <RowButton
                  key={id}
                  strong
                  lead={icon}
                  title={label}
                  text={hint}
                  disabled={action.isPending}
                  onClick={() => {
                    const assignee = assigneeOf(id);
                    if (assignee)
                      action.mutate(
                        {
                          kind: "handOver",
                          body: { from: from.id, assignee },
                        },
                        { onSuccess: () => setOpen(false) },
                      );
                  }}
                />
              ))}
          </div>
        </Sheet>
      ) : null}
    </>
  );
}
