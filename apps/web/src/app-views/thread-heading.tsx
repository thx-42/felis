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
  const className = "text-sm font-semibold text-accent";
  return dm ? (
    <Link to="/messages" className={className}>
      {t("thread.messages")}
    </Link>
  ) : (
    <Link to="/w/$workspaceId" params={{ workspaceId }} className={className}>
      {t("thread.rooms")}
    </Link>
  );
}
