import { useTranslation } from "react-i18next";
import type { MenuEntry } from "../app-views/menu.tsx";
import { IconTile } from "../kit/bits.tsx";
import { Sheet } from "../kit/sheet.tsx";

/** What can be done with a message, opened by a tap on a phone. */
export function MessageSheet({
  text,
  entries,
  onClose,
}: {
  text: string;
  entries: readonly MenuEntry[];
  onClose: () => void;
}) {
  const { t } = useTranslation("chat");
  return (
    <Sheet title={t("messageActions.sheet")} onClose={onClose}>
      {text === "" ? null : <div className="m-pan m-said">{text}</div>}
      <div className="m-box">
        {entries.map((entry) =>
          "onSelect" in entry ? (
            <button
              key={entry.label}
              type="button"
              className="m-row"
              onClick={() => {
                onClose();
                entry.onSelect();
              }}
            >
              {"icon" in entry && entry.icon ? (
                <IconTile name={entry.icon} />
              ) : null}
              <span className="m-tx">{entry.label}</span>
            </button>
          ) : null,
        )}
      </div>
    </Sheet>
  );
}
