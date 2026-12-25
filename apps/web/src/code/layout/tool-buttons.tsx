import * as Menu from "@radix-ui/react-dropdown-menu";
import { useTranslation } from "react-i18next";
import { Icon } from "../../kit/icon.tsx";
import {
  leaves,
  type PaneKind,
  type PaneNode,
  toolKinds,
} from "./pane-tree.ts";

function GlobeIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.6 2.4 4 5.2 4 8.5s-1.4 6.1-4 8.5c-2.6-2.4-4-5.2-4-8.5s1.4-6.1 4-8.5z" />
    </svg>
  );
}

/** « Ouvrir »: the tools of the project, each shown or hidden in one click. */
export function ToolButtons({
  tree,
  onTool,
}: {
  tree: PaneNode;
  onTool: (kind: PaneKind) => void;
}) {
  const { t } = useTranslation("projects");
  const open = new Set(leaves(tree).map((leaf) => leaf.kind));
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className="m-bt m-sm m-code-tools" aria-label={t("open")}>
        <GlobeIcon />
        <span>{t("open")}</span>
        <Icon name="down" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="start" sideOffset={6} className="m-code-menu">
          {toolKinds.map((kind) => (
            <Menu.CheckboxItem
              key={kind}
              className="m-row m-code-item"
              checked={open.has(kind)}
              onCheckedChange={() => onTool(kind)}
            >
              <span className="m-tx">{t(`code.layout.kind.${kind}`)}</span>
              <Menu.ItemIndicator className="m-code-check">
                <Icon name="ok" />
              </Menu.ItemIndicator>
            </Menu.CheckboxItem>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
