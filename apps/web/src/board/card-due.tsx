import { useId } from "react";
import { useTranslation } from "react-i18next";
import { IconButton } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { useMe } from "../onboarding/queries.ts";

/** The workspace's time zone, so a due day is the same for everyone there. */
export function useWorkspaceTimezone(workspaceId: string): string | undefined {
  return useMe().data?.workspaces.find(({ id }) => id === workspaceId)
    ?.timezone;
}

/** The workspace's calendar day at `now`, as YYYY-MM-DD. */
export function todayIn(
  timezone: string | undefined,
  now = new Date(),
): string {
  return new Intl.DateTimeFormat("sv-SE", {
    ...(timezone === undefined ? {} : { timeZone: timezone }),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** A due day is past once the workspace has moved on to the next one. */
export function isOverdue(
  dueDate: string,
  timezone: string | undefined,
  now = new Date(),
): boolean {
  return dueDate < todayIn(timezone, now);
}

/** A YYYY-MM-DD due day, in the reader's language. */
export function formatDueDate(dueDate: string, locale: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dueDate);
  if (!parts) return dueDate;
  const date = new Date(
    Number(parts[1]),
    Number(parts[2]) - 1,
    Number(parts[3]),
  );
  if (Number.isNaN(date.valueOf())) return dueDate;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date);
}

/** A card's optional due day: set, changed, or cleared from its panel. */
export function CardDue({
  dueDate,
  timezone,
  disabled = false,
  onChange,
}: {
  dueDate: string | null;
  timezone: string | undefined;
  disabled?: boolean;
  onChange: (dueDate: string | null) => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  const id = useId();
  const overdue = dueDate !== null && isOverdue(dueDate, timezone);
  return (
    <section>
      <h3 className="m-sub">{t("board.card.due.title")}</h3>
      <div className="m-box">
        <div className="m-row flex-wrap">
          <Icon name="cal" className="text-ink-3" />
          <span className="m-tx">
            <label htmlFor={id}>{t("board.card.due.label")}</label>
            {dueDate === null ? null : (
              <p
                className={cn(overdue && "text-danger")}
                title={overdue ? t("board.card.due.overdue") : undefined}
              >
                {formatDueDate(dueDate, i18n.language)}
              </p>
            )}
          </span>
          <input
            id={id}
            type="date"
            className="m-fld w-auto max-w-[11rem]"
            value={dueDate ?? ""}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value || null)}
          />
          {dueDate === null ? null : (
            <IconButton
              name="x"
              label={t("board.card.due.clear")}
              disabled={disabled}
              onClick={() => onChange(null)}
            />
          )}
        </div>
      </div>
    </section>
  );
}
