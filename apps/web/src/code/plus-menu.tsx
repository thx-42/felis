import type { Project } from "@felis/shared";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRecentFiles } from "./draft-queries.ts";

const rowClass =
  "flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-sm px-2 py-1 text-sm outline-none data-[highlighted]:bg-hover";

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
          className="icon-btn size-8 text-ink-2"
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.7}
            strokeLinecap="round"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            align="start"
            side="top"
            sideOffset={6}
            className="pop z-50 max-h-80 min-w-64 overflow-y-auto p-1 text-ink"
          >
            <Menu.Item
              className={rowClass}
              onSelect={() => input.current?.click()}
            >
              {t("code.plus.upload")}
            </Menu.Item>
            {recent.length === 0 ? null : (
              <>
                <Menu.Separator className="my-1 h-px bg-line" />
                <Menu.Label className="eyebrow px-2 pb-1 pt-1.5">
                  {t("code.plus.recent")}
                </Menu.Label>
                {recent.map((path) => (
                  <Menu.Item
                    key={path}
                    className={`${rowClass} mono text-[13px]`}
                    onSelect={() => onRecent(path)}
                  >
                    <span className="truncate">{path}</span>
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
