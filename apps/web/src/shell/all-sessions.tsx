import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { RowButton } from "../kit/row.tsx";
import { SessionsWindow } from "../sessions/sessions-window.tsx";

/** Leads to every conversation one may read here, those from messaging apps too. */
export function AllSessions({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("chat");
  const [open, setOpen] = useState(false);
  return (
    <>
      <RowButton
        strong
        className="m-sjn"
        lead={
          <span className="m-icx">
            <Icon name="msg" />
          </span>
        }
        title={t("sessions.allTitle")}
        text={t("sessions.allText")}
        onClick={() => setOpen(true)}
      />
      {open ? (
        <SessionsWindow
          workspaceId={workspaceId}
          title={t("sessions.allTitle")}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
