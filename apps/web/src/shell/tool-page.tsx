import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { PageHead } from "../kit/page.tsx";
import { SpacePage } from "./space-page.tsx";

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
  const { t } = useTranslation("shell");
  const desktop = useDesktop();
  return (
    <SpacePage workspaceId={workspaceId}>
      {desktop ? null : (
        <Link
          to="/w/$workspaceId/tools"
          params={{ workspaceId }}
          className="m-ws m-backto no-underline"
        >
          <Icon name="back" />
          {t("dock.tools")}
        </Link>
      )}
      <PageHead title={title} text={text} action={action} />
      {children}
    </SpacePage>
  );
}
