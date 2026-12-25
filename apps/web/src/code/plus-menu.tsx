import type { Project } from "@felis/shared";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { useRecentFiles } from "./draft-queries.ts";

const rowClass = "m-row m-code-item";

/**
 * The « + » of a new conversation: a file or an image from the computer, or
 * one of the files lately modified in the project, named in the message.
 */
export function PlusMenu({
  workspaceId,
  project,
  onFiles,
  onRecent,
}: {
  workspaceId: string;
  project: Project;
  onFiles: (files: File[]) => void;
  onRecent: (path: string) => void;
}) {
  const { t } = useTranslation("projects");
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const recent = useRecentFiles(workspaceId, project, open).data ?? [];
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
      <Menu.Root modal={false} open={open} onOpenChange={setOpen}>
        <Menu.Trigger
          aria-label={t("code.plus.label")}
          title={t("code.plus.label")}
          className="m-ig m-pkr-plus"
        >
          <Icon name="plus" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            align="start"
            side="top"
            sideOffset={6}
            className="m-code-menu"
          >
            <Menu.Item
              className={rowClass}
              onSelect={() => input.current?.click()}
            >
              <span className="m-tx">{t("code.plus.upload")}</span>
            </Menu.Item>
            {recent.length === 0 ? null : (
              <>
                <Menu.Separator className="m-code-sep" />
                <Menu.Label className="m-lb m-code-lbl">
                  {t("code.plus.recent")}
                </Menu.Label>
                {recent.map((path) => (
                  <Menu.Item
                    key={path}
                    className={`${rowClass} m-mono`}
                    onSelect={() => onRecent(path)}
                  >
                    <span className="m-tx">
                      <span className="truncate">{path}</span>
                    </span>
                  </Menu.Item>
                ))}
              </>
            )}
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
    </>
  );
}
