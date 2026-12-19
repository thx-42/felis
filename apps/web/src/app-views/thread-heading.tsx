import type { DmThread, SidebarRoom } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { i18n } from "../i18n/i18n.ts";

/** The name at the top, and what says where one is under it. */
export function heading(
  room: SidebarRoom | undefined,
  thread: { title: string } | undefined,
  dmName = i18n.t("rooms:heading.dm"),
  dmThread: DmThread | undefined,
): { title: string; subtitle: string } {
  if (room !== undefined) {
    const name = `# ${room.name ?? i18n.t("rooms:unnamed")}`;
    return thread === undefined
      ? { title: name, subtitle: room.description }
      : {
          title: thread.title,
          subtitle: i18n.t("rooms:heading.threadOf", { name }),
        };
  }
  return dmThread === undefined || dmThread.main
    ? { title: dmName, subtitle: "" }
    : {
        title: dmThread.title,
        subtitle: i18n.t("rooms:heading.threadWith", { name: dmName }),
      };
}

/** Back from a conversation, on a phone. */
export function BackLink({
  workspaceId,
  dm,
}: {
  workspaceId: string;
  dm: boolean;
}) {
  const { t } = useTranslation("rooms");
  const className = "icon-btn size-[var(--touch)] flex-none md:hidden";
  const arrow = (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M15 6l-6 6 6 6" />
    </svg>
  );
  return dm ? (
    <Link
      to="/messages"
      className={className}
      aria-label={t("thread.messages")}
    >
      {arrow}
    </Link>
  ) : (
    <Link
      to="/w/$workspaceId"
      params={{ workspaceId }}
      className={className}
      aria-label={t("thread.rooms")}
    >
      {arrow}
    </Link>
  );
}
