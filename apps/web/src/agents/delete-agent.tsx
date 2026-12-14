import type { AgentDetail } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { useSidebar } from "../app-views/queries.ts";
import { Button } from "../ui/button.tsx";
import { useDeleteAgent } from "./queries.ts";

/** The rooms where nobody will answer by default once the agent is gone. */
function useRoomsLed(detail: AgentDetail): string[] {
  const sidebar = useSidebar(detail.workspaceId).data;
  const seat = sidebar?.members.find((one) => one.agentId === detail.id);
  return (sidebar?.rooms ?? []).flatMap((room) =>
    seat && room.principalAgentMemberId === seat.id && room.name
      ? [`#${room.name}`]
      : [],
  );
}

function DeleteAgentDialog({
  detail,
  onClose,
}: {
  detail: AgentDetail;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation("agents");
  const navigate = useNavigate();
  const remove = useDeleteAgent(detail.id);
  const rooms = useRoomsLed(detail);
  const { name } = detail.file.header;
  return (
    <FormDialog
      wide
      danger
      title={t("delete.title", { name })}
      submitLabel={t("delete.submit")}
      state={remove}
      onSubmit={() =>
        remove.mutate(undefined, {
          // What was not saved goes with the agent: nothing holds one here.
          onSuccess: () => navigate({ to: "/agents", ignoreBlocker: true }),
        })
      }
      onClose={onClose}
    >
      <ul className="t2 flex list-disc flex-col gap-1.5 pl-5 text-sm">
        <li>{t("delete.stops")}</li>
        <li>{t("delete.kept")}</li>
        {rooms.length === 0 ? null : (
          <li>
            {t("delete.rooms", {
              count: rooms.length,
              rooms: new Intl.ListFormat(i18n.language).format(rooms),
            })}
          </li>
        )}
      </ul>
      <p className="t3 text-xs">{t("delete.undo")}</p>
    </FormDialog>
  );
}

/** At the end of the profile tab: the way to delete the agent. */
export function DeleteAgent({ detail }: { detail: AgentDetail }) {
  const { t } = useTranslation("agents");
  const [open, setOpen] = useState(false);
  return (
    <section className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
      <p className="t3 text-sm">{t("delete.hint")}</p>
      <Button variant="danger" onClick={() => setOpen(true)}>
        {t("delete.open")}
      </Button>
      {open ? (
        <DeleteAgentDialog detail={detail} onClose={() => setOpen(false)} />
      ) : null}
    </section>
  );
}
