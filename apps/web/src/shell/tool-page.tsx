import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { PageHead } from "../kit/page.tsx";
import { SpacePage } from "./space-page.tsx";

/** On a phone, the way back to the other tools. */
export function ToolsBack({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("shell");
  if (useDesktop()) return null;
  return (
    <Link
      to="/w/$workspaceId/tools"
      params={{ workspaceId }}
      className="m-ws m-backto no-underline"
    >
      <Icon name="back" />
      {t("dock.tools")}
    </Link>
  );
}

/** One tool of a space: its name, its main button, and on a phone the way back to the others. */
export function ToolPage({
  workspaceId,
  title,
  text,
  action,
  children,
}: {
  workspaceId: string;
  title: ReactNode;
  text?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  // On a computer the name is enough: the room is for what the tool shows.
  const under = useDesktop() ? undefined : text;
  return (
    <SpacePage workspaceId={workspaceId}>
      <ToolsBack workspaceId={workspaceId} />
      <PageHead title={title} text={under} action={action} />
      {children}
    </SpacePage>
  );
}
