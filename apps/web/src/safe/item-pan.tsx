import type { SafeItemSummary, SafeView, SidebarMember } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { dayOf, dayText } from "../chat/day-mark.tsx";
import { currentLocale } from "../i18n/i18n.ts";
import { IconTile, Pill } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { ItemView } from "./item-view.tsx";
import { kindIcons } from "./safe-labels.tsx";

/** What it says under its name: its last use, else what it is. */
function useSubtitle(item: SafeItemSummary, members: SidebarMember[]): string {
  const { t } = useTranslation("safe");
  const agent = members.find(
    (member) => member.id === item.lastUse?.agentMemberId,
  );
  const day = dayOf(item.lastUse?.at);
  if (agent && day !== undefined) {
    const when = dayText(day, currentLocale());
    return t("open.lastUse", { when, agent: agent.displayName });
  }
  if (item.kind === "card") return t("open.cardAsks");
  return [item.subtitle, ...item.sites].filter(Boolean).join(", ");
}

/** One item: closed it says who used it, opened it shows what it holds. */
export function ItemPan({
  item,
  open,
  onToggle,
  ...props
}: {
  item: SafeItemSummary;
  open: boolean;
  onToggle: () => void;
  workspaceId: string;
  safes: SafeView[];
  members: SidebarMember[];
}) {
  const { t } = useTranslation("safe");
  const subtitle = useSubtitle(item, props.members);
  return (
    <article className="m-pan">
      <button
        type="button"
        className="m-flx w-full text-left"
        aria-expanded={open}
        onClick={onToggle}
      >
        <IconTile name={kindIcons[item.kind]} />
        <span className="m-gr min-w-0">
          <h3 className="truncate">{item.name}</h3>
          {subtitle === "" ? null : <p>{subtitle}</p>}
        </span>
        {item.blocked > 0 ? (
          <Pill tone="ask">
            {t("open.blockedBadge", { count: item.blocked })}
          </Pill>
        ) : null}
        <Icon name={open ? "down" : "go"} />
      </button>
      {open ? <ItemView itemId={item.id} onGone={onToggle} {...props} /> : null}
    </article>
  );
}
