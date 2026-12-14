import type { AgendaItem } from "@felis/shared";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";

/** The dot in front of an item says what kind it is. */
const tone: Record<AgendaItem["kind"], string> = {
  event: "bg-accent",
  planned: "bg-accent",
  routine: "bg-ok",
  heartbeat: "bg-ink-2",
  reminder: "bg-warn",
  run: "bg-ink-3",
};

/** One item as a small card; a planned event opens on click. */
export function ItemChip({
  item,
  onOpen,
  compact = false,
  className,
  style,
}: {
  item: AgendaItem;
  onOpen: (eventId: string) => void;
  /** One line: the time and the title only. */
  compact?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const { t, i18n } = useTranslation("rooms");
  const clock = (iso: string) =>
    new Date(iso).toLocaleTimeString(i18n.language, {
      hour: "2-digit",
      minute: "2-digit",
    });
  // A series folds a day's repeats (D-134): its count, then from when to when.
  const series = item.count > 1;
  const time = series
    ? t("agenda.series.times", { count: item.count })
    : clock(item.start);
  const kind = series
    ? t("agenda.series.span", {
        kind: t(`agenda.kinds.${item.kind}`),
        count: item.count,
        from: clock(item.start),
        to: clock(item.end ?? item.start),
      })
    : t(`agenda.kinds.${item.kind}`);
  const status = item.status
    ? ` · ${t(`agenda.status.${item.status}`, { defaultValue: item.status })}`
    : "";
  const frame = cn(
    "block overflow-hidden rounded-sm bg-raised px-2 py-1 text-left text-xs leading-tight",
    compact && "truncate whitespace-nowrap",
    className,
  );
  const body = (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "mr-1.5 inline-block size-1.5 rounded-full align-middle",
          tone[item.kind],
        )}
      />
      <span className="t3">{time}</span>{" "}
      <strong className="font-medium">{item.title || kind}</strong>
      {compact ? null : (
        <small className="t3 block truncate">
          {kind}
          {status}
        </small>
      )}
    </>
  );
  const title = series
    ? `${item.title || kind} · ${kind}${status}`
    : `${time} · ${item.title || kind}${status}`;
  const { ref } = item;
  if (item.kind === "planned" && ref !== null) {
    return (
      <button
        type="button"
        title={title}
        style={style}
        className={cn(frame, "w-full hover:bg-hover")}
        onClick={() => onOpen(ref)}
      >
        {body}
      </button>
    );
  }
  return (
    <div title={title} style={style} className={frame}>
      {body}
    </div>
  );
}
