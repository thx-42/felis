import { useTranslation } from "react-i18next";
import { ButtonMenu } from "../../app-views/menu.tsx";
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
    <ButtonMenu
      label={t("open")}
      className="btn btn-sm"
      entries={toolKinds.map((kind) => ({
        label: t(`code.layout.kind.${kind}`),
        current: open.has(kind),
        onSelect: () => onTool(kind),
      }))}
    >
      <GlobeIcon />
      <span>{t("open")}</span>
      <span aria-hidden="true" className="text-ink-3">
        ▾
      </span>
    </ButtonMenu>
  );
}
