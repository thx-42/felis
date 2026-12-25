import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDms } from "../dms/queries.ts";
import { totalUnread } from "../dms/unread.ts";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { MainAgentFace } from "../shell/main-agent-face.tsx";

/** Back to the list, on a phone, with what waits there. */
export function BackLink({
  workspaceId,
  dm,
}: {
  workspaceId: string;
  dm: boolean;
}) {
  const { t } = useTranslation("rooms");
  const unread = totalUnread(useDms().data?.dms ?? []);
  const inside = (
    <>
      <Icon name="back" />
      {unread > 0 ? <span className="m-n">{unread}</span> : null}
    </>
  );
  return dm ? (
    <Link to="/messages" aria-label={t("thread.messages")}>
      {inside}
    </Link>
  ) : (
    <Link
      to="/w/$workspaceId"
      params={{ workspaceId }}
      aria-label={t("thread.rooms")}
    >
      {inside}
    </Link>
  );
}

/** The top of a conversation: who it is with; a press opens their sheet. */
export function ThreadHead({
  workspaceId,
  dm,
  agentId,
  face,
  name,
  subtitle,
  info,
  onCall,
  sessions,
}: {
  workspaceId: string;
  dm: boolean;
  agentId: string | undefined;
  face: ReactNode;
  name: string;
  subtitle: ReactNode;
  info: (close: () => void) => ReactNode;
  /** Absent where one may not write. */
  onCall: (() => void) | undefined;
  /** The way to the other conversations held here. */
  sessions?: ReactNode;
}) {
  const { t } = useTranslation("chat");
  const desktop = useDesktop();
  const [open, setOpen] = useState(false);
  const label = t("conversation.info", { name });
  return (
    <>
      <header className="m-hd">
        {desktop ? null : <BackLink workspaceId={workspaceId} dm={dm} />}
        <h1 className="contents">
          <button
            type="button"
            className="m-who"
            aria-haspopup="dialog"
            title={label}
            onClick={() => setOpen(true)}
          >
            {face}
            {desktop ? (
              <span>
                {name}
                <small>{subtitle}</small>
              </span>
            ) : (
              <>
                <span>
                  {name}
                  <Icon name="go" />
                </span>
                <small>{subtitle}</small>
              </>
            )}
          </button>
        </h1>
        {sessions}
        {onCall === undefined ? null : (
          <button
            type="button"
            className="m-round"
            aria-haspopup="dialog"
            aria-label={t("call.with", { name })}
            title={t("call.with", { name })}
            onClick={onCall}
          >
            <Icon name="phone" />
          </button>
        )}
        {desktop ? (
          <button
            type="button"
            className="m-round"
            aria-haspopup="dialog"
            aria-label={label}
            title={label}
            onClick={() => setOpen(true)}
          >
            <Icon name="info" />
          </button>
        ) : (
          <MainAgentFace here={agentId} />
        )}
      </header>
      {open ? info(() => setOpen(false)) : null}
    </>
  );
}
