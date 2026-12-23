import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { AgentLink } from "../dms/agent-link.tsx";
import { useDms } from "../dms/queries.ts";
import { totalUnread } from "../dms/unread.ts";
import { UnreadDot } from "../dms/unread-dot.tsx";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { Face } from "../shell/faces.tsx";
import { useMainAgent } from "../shell/use-main-agent.ts";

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

/** One's main agent, always a tap away on a phone. */
function MainAgent({ here }: { here: string | undefined }) {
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

/** The top of a conversation: who it is with; a press opens their sheet. */
export function ThreadHead({
  workspaceId,
  dm,
  agentId,
  face,
  name,
  subtitle,
  info,
}: {
  workspaceId: string;
  dm: boolean;
  agentId: string | undefined;
  face: ReactNode;
  name: string;
  subtitle: string;
  info: (close: () => void) => ReactNode;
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
          <MainAgent here={agentId} />
        )}
      </header>
      {open ? info(() => setOpen(false)) : null}
    </>
  );
}
