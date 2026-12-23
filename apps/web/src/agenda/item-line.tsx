import type { AgendaItem } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { skin } from "../kit/hue.ts";
import { Sheet } from "../kit/sheet.tsx";
import { clock, itemHue, itemKey } from "./look.ts";

/** One thing of a day: when, its colour, what it is, and how it went. */
function ItemLine({
  item,
  detailed,
  onOpen,
}: {
  item: AgendaItem;
  detailed: boolean;
  onOpen: (item: AgendaItem) => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  const at = (iso: string) => clock(iso, i18n.language);
  const kind = t(`agenda.kinds.${item.kind}`);
  const status = item.status
    ? t(`agenda.status.${item.status}`, { defaultValue: item.status })
    : null;
  // A series folds a day's repeats (D-134): its count, then from when to when.
  const what =
    item.count > 1
      ? t("agenda.series.span", {
          kind,
          count: item.count,
          from: at(item.start),
          to: at(item.end ?? item.start),
        })
      : kind;
  const details = [detailed ? what : null, detailed ? status : null].filter(
    Boolean,
  );
  const sub = [...details, ...(item.location ? [item.location] : [])];
  return (
    <button type="button" className="m-ev" onClick={() => onOpen(item)}>
      <time dateTime={item.start}>{at(item.start)}</time>
      <i style={skin({ h: itemHue(item) })} />
      <b className="min-w-0 wrap-anywhere">
        {item.title || kind}
        {sub.length > 0 ? <small>{sub.join(" · ")}</small> : null}
      </b>
    </button>
  );
}

export function DayList({
  items,
  detailed = false,
  onOpen,
}: {
  items: readonly AgendaItem[];
  detailed?: boolean;
  onOpen: (item: AgendaItem) => void;
}) {
  const { t } = useTranslation("rooms");
  if (items.length === 0) return <p className="m-emp">{t("agenda.empty")}</p>;
  return (
    <div>
      {items.map((item) => (
        <ItemLine
          key={itemKey(item)}
          item={item}
          detailed={detailed}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
}

/** What cannot be changed from here: a calendar's event, or what agents do by themselves. */
export function ItemsSheet({
  items,
  title,
  onOpen,
  onClose,
}: {
  items: readonly AgendaItem[];
  title: string;
  onOpen: (item: AgendaItem) => void;
  onClose: () => void;
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <DayList items={items} detailed onOpen={onOpen} />
    </Sheet>
  );
}
