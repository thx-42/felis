import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { Row } from "../kit/row.tsx";
import { shortcutLabel } from "../shell/shortcut.ts";

/** The shortcuts that work, each with what it does. */
export function CodeShortcuts() {
  const { t } = useTranslation("settings");
  const rows = [
    {
      label: t("code.shortcuts.search"),
      hint: t("code.shortcuts.searchHint"),
      keys: shortcutLabel("K"),
    },
    {
      label: t("code.shortcuts.changes"),
      hint: t("code.shortcuts.changesHint"),
      keys: shortcutLabel("D"),
    },
    {
      label: t("code.shortcuts.terminal"),
      hint: t("code.shortcuts.terminalHint"),
      keys: shortcutLabel("J"),
    },
    {
      label: t("code.shortcuts.authorize"),
      hint: t("code.shortcuts.authorizeHint"),
      keys: shortcutLabel("↵"),
    },
    {
      label: t("code.shortcuts.escape"),
      hint: t("code.shortcuts.escapeHint"),
      keys: t("code.shortcuts.escapeKey"),
    },
  ];
  return (
    <Box title={t("code.shortcuts.title")}>
      {rows.map((row) => (
        <Row
          key={row.label}
          title={row.label}
          text={row.hint}
          aside={<kbd className="kbd">{row.keys}</kbd>}
        />
      ))}
    </Box>
  );
}
