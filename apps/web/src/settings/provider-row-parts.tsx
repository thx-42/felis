import { useTranslation } from "react-i18next";
import { ButtonMenu, type MenuEntry } from "../app-views/menu.tsx";
import { i18n } from "../i18n/i18n.ts";

/** "Connected · ChatGPT Plus", as in the mockup. */
export function planLabel(preset: string, plan: string | null): string {
  if (preset === "opencode-free") return i18n.t("settings:freeModels.plan");
  if (!plan) return i18n.t("settings:providerCard.connected");
  const name = plan.charAt(0).toUpperCase() + plan.slice(1);
  return i18n.t("settings:providerCard.connectedWithPlan", {
    plan: preset === "chatgpt" ? `ChatGPT ${name}` : name,
  });
}

export function MoreMenu({
  name,
  entries,
}: {
  name: string;
  entries: MenuEntry[];
}) {
  const { t } = useTranslation("settings");
  return (
    <ButtonMenu
      label={t("providerCard.actions", { name })}
      entries={entries}
      className="icon-btn size-7"
    >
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
        <path d="M5 12h.01M12 12h.01M19 12h.01" />
      </svg>
    </ButtonMenu>
  );
}
