import type { ActivityItem, ActivityKind } from "@felis/shared";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { Pill } from "../kit/bits.tsx";
import { Fold } from "../kit/fold.tsx";
import { Row } from "../kit/row.tsx";
import type { People } from "./queries.ts";

type SummaryName =
  | "tool"
  | "command"
  | "denied"
  | "calendarCreated"
  | "calendarDeleted"
  | "noteWritten"
  | "noteAppended"
  | "noteDeleted"
  | "memorySaved"
  | "memoryUpdated"
  | "memoryForgotten";

export type ActivityGroup = {
  key: string;
  label: string;
  items: ActivityItem[];
};

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function dayLabel(at: string, now: Date, t: TFunction<"manage">): string {
  const date = new Date(at);
  if (dayKey(date) === dayKey(now)) return t("activity.today");
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(date) === dayKey(yesterday)) return t("activity.yesterday");
  return new Intl.DateTimeFormat(currentLocale(), {
    dateStyle: "long",
  }).format(date);
}

/** The lines of a page, gathered under the day they happened. */
export function groupByDay(
  items: ActivityItem[],
  t: TFunction<"manage">,
  now = new Date(),
): ActivityGroup[] {
  const groups: ActivityGroup[] = [];
  for (const item of items) {
    const key = dayKey(new Date(item.at));
    const last = groups.at(-1);
    if (last?.key === key) last.items.push(item);
    else groups.push({ key, label: dayLabel(item.at, now, t), items: [item] });
  }
  return groups;
}

export function timeOf(at: string): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(at));
}

function actorOf(
  item: ActivityItem,
  people: People,
  t: TFunction<"manage">,
): string {
  if (item.agentMemberId === null) return t("activity.someone");
  return people.nameOf(item.agentMemberId) || item.agentMemberId;
}

function allowedOf(
  item: ActivityItem,
  people: People,
  t: TFunction<"manage">,
): string | null {
  const { allowedBy } = item;
  if (allowedBy === null) return null;
  switch (allowedBy.type) {
    case "rule":
      return t("activity.allowed.rule");
    case "role": {
      const role =
        people.book.roles.find((one) => one.id === allowedBy.roleId)?.name ??
        allowedBy.roleId;
      return t("activity.allowed.role", { role });
    }
    case "approval": {
      const name = people.nameOf(allowedBy.memberId) || allowedBy.memberId;
      // On a refused call, the person who answered said no.
      return item.kind === "denied"
        ? t("activity.allowed.refused", { name })
        : t("activity.allowed.approval", { name });
    }
    case "confidence":
      return t("activity.allowed.confidence", { value: allowedBy.value });
  }
}

function summaryOf(t: TFunction<"manage">, item: ActivityItem): string {
  const key =
    `activity.summary.${item.summaryKey}` as `activity.summary.${SummaryName}`;
  return t(key, { ...item.summaryParams, defaultValue: item.summaryKey });
}

function hasDetail(item: ActivityItem): boolean {
  return item.before !== null || item.after !== null;
}

function pretty(value: unknown): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2) ?? String(value);
}

function detailText(item: ActivityItem, t: TFunction<"manage">): string {
  const lines: string[] = [];
  if (item.before !== null) {
    lines.push(t("activity.before", { value: pretty(item.before) }));
  }
  if (item.after !== null) {
    lines.push(t("activity.after", { value: pretty(item.after) }));
  }
  return lines.join("\n");
}

function kindLabel(kind: ActivityKind, t: TFunction<"manage">): string {
  return t(`activity.kind.${kind}`);
}

function metaOf(
  item: ActivityItem,
  people: People,
  t: TFunction<"manage">,
): string {
  const who = item.forMemberId
    ? t("activity.for", {
        name: people.nameOf(item.forMemberId) || item.forMemberId,
      })
    : t("activity.noRequest");
  const allowed = allowedOf(item, people, t);
  const parts = [who, allowed];
  return parts.filter((part): part is string => part !== null).join(" · ");
}

/** One line of the log; a click unfolds its before and after. */
export function ActivityLine({
  item,
  people,
}: {
  item: ActivityItem;
  people: People;
}) {
  const { t } = useTranslation("manage");
  const title = `${actorOf(item, people, t)} ${summaryOf(t, item)}`;
  const text = metaOf(item, people, t);
  const lead = <span className="m-gv">{timeOf(item.at)}</span>;
  const aside = (
    <Pill tone={item.kind === "denied" ? "ask" : "plain"}>
      {kindLabel(item.kind, t)}
    </Pill>
  );
  return hasDetail(item) ? (
    <Fold lead={lead} title={title} text={text} aside={aside}>
      <pre className="m-det">{detailText(item, t)}</pre>
    </Fold>
  ) : (
    <Row lead={lead} title={title} text={text} aside={aside} />
  );
}
