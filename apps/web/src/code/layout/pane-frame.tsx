import * as Menu from "@radix-ui/react-dropdown-menu";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn.ts";
import { CloseIcon } from "../../ui/close-icon.tsx";
import type { PaneKind } from "./pane-tree.ts";

const rowClass =
  "flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-sm outline-none data-[highlighted]:bg-hover data-[state=checked]:bg-hover";

const kinds: readonly PaneKind[] = [
  "chat",
  "browser",
  "code",
  "term",
  "vm",
  "diff",
];

/** One pane's header: its kind (a menu), how to cut it, how to close it. */
export function PaneFrame({
  paneId,
  kind,
  focused,
  last,
  onFocus,
  onKind,
  onSplit,
  onClose,
  children,
}: {
  paneId: string;
  kind: PaneKind;
  focused: boolean;
  /** The last pane cannot be closed. */
  last: boolean;
  onFocus: () => void;
  onKind: (kind: PaneKind) => void;
  onSplit: (direction: "row" | "col") => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation("projects");
  return (
    <section
      data-pane={paneId}
      onPointerDownCapture={onFocus}
      className={cn(
        "flex h-full min-h-0 min-w-0 flex-col bg-bg",
        focused && "bg-bg",
      )}
    >
      <header className="flex h-9 flex-none items-center gap-1 border-b border-line bg-panel px-1.5">
        <Menu.Root modal={false}>
          <Menu.Trigger
            aria-label={t("code.layout.kindOf", {
              kind: t(`code.layout.kind.${kind}`),
            })}
            className="flex h-7 items-center gap-1.5 rounded-sm px-2 text-sm text-ink hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {t(`code.layout.kind.${kind}`)}
            <span aria-hidden="true" className="text-ink-3">
              ▾
            </span>
          </Menu.Trigger>
          <Menu.Content
            align="start"
            sideOffset={4}
            className="pop z-30 min-w-44 p-1 text-ink"
          >
            <Menu.RadioGroup
              value={kind}
              onValueChange={(next) => onKind(next as PaneKind)}
            >
              {kinds.map((one) => (
                <Menu.RadioItem key={one} value={one} className={rowClass}>
                  <span className="flex-1">{t(`code.layout.kind.${one}`)}</span>
                  <Menu.ItemIndicator className="text-accent">
                    ✓
                  </Menu.ItemIndicator>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Content>
        </Menu.Root>
        <span className="flex-1" />
        <button
          type="button"
          className="icon-btn size-7"
          aria-label={t("code.layout.splitRow")}
          title={t("code.layout.splitRow")}
          onClick={() => onSplit("row")}
        >
          ◨
        </button>
        <button
          type="button"
          className="icon-btn size-7"
          aria-label={t("code.layout.splitCol")}
          title={t("code.layout.splitCol")}
          onClick={() => onSplit("col")}
        >
          ⬓
        </button>
        <button
          type="button"
          className="icon-btn size-7"
          aria-label={t("code.layout.close")}
          title={t("code.layout.close")}
          disabled={last}
          onClick={onClose}
        >
          <CloseIcon size={14} />
        </button>
      </header>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  );
}
