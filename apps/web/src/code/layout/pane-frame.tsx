import * as Menu from "@radix-ui/react-dropdown-menu";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn.ts";
import { CloseIcon } from "../../ui/close-icon.tsx";
import type { PaneKind } from "./pane-tree.ts";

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
      className={cn("m-code-paneframe", focused && "m-on")}
    >
      <header className="m-flx m-code-panehead">
        <Menu.Root modal={false}>
          <Menu.Trigger
            aria-label={t("code.layout.kindOf", {
              kind: t(`code.layout.kind.${kind}`),
            })}
            className="m-code-paneheadbtn"
          >
            {t(`code.layout.kind.${kind}`)}
            <span aria-hidden="true" className="m-code-caret">
              ▾
            </span>
          </Menu.Trigger>
          <Menu.Content align="start" sideOffset={4} className="m-code-menu">
            <Menu.RadioGroup
              value={kind}
              onValueChange={(next) => onKind(next as PaneKind)}
            >
              {kinds.map((one) => (
                <Menu.RadioItem
                  key={one}
                  value={one}
                  className="m-row m-code-item"
                >
                  <span className="m-tx">{t(`code.layout.kind.${one}`)}</span>
                  <Menu.ItemIndicator className="m-code-check">
                    ✓
                  </Menu.ItemIndicator>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Content>
        </Menu.Root>
        <span className="m-gr" />
        <button
          type="button"
          className="m-ig m-code-mini"
          aria-label={t("code.layout.splitRow")}
          title={t("code.layout.splitRow")}
          onClick={() => onSplit("row")}
        >
          ◨
        </button>
        <button
          type="button"
          className="m-ig m-code-mini"
          aria-label={t("code.layout.splitCol")}
          title={t("code.layout.splitCol")}
          onClick={() => onSplit("col")}
        >
          ⬓
        </button>
        <button
          type="button"
          className="m-ig m-code-mini"
          aria-label={t("code.layout.close")}
          title={t("code.layout.close")}
          disabled={last}
          onClick={onClose}
        >
          <CloseIcon size={14} />
        </button>
      </header>
      <div className="m-code-panebody">{children}</div>
    </section>
  );
}
