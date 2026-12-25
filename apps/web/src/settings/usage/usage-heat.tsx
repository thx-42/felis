import type { UsageReport } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../../i18n/i18n.ts";
import { Box } from "../../kit/bits.tsx";
import { Row } from "../../kit/row.tsx";
import { moneyText, tokensText } from "./format.ts";
import { peak } from "./usage-model.ts";

/** A Monday, to name the days of the week in the reader's language. */
const monday = new Date(2024, 0, 1);

function dayName(index: number): string {
  const day = new Date(monday);
  day.setDate(monday.getDate() + index);
  return day.toLocaleDateString(currentLocale(), { weekday: "short" });
}

/** When the agents work: one cell per weekday and hour, darker when busier. */
export function UsageHeat({ report }: { report: UsageReport }) {
  const { t } = useTranslation("settings");
  const max = Math.max(1, ...report.heat.flat());
  return (
    <div className="m-pan">
      <h3>{t("usage.heat")}</h3>
      <p className="mb-[13px]">{t("usage.heatHint")}</p>
      <div className="grid grid-cols-[34px_repeat(24,minmax(0,1fr))] items-center gap-[3px]">
        {report.heat.map((hours, day) => (
          <div key={dayName(day)} className="contents">
            <span className="text-[11px] text-ink-3">{dayName(day)}</span>
            {hours.map((value, hour) => (
              <i
                // biome-ignore lint/suspicious/noArrayIndexKey: the hours of a day never move
                key={hour}
                title={t("usage.heatCell", {
                  day: dayName(day),
                  hour,
                  tokens: tokensText(value),
                })}
                className="block aspect-square rounded-[3px]"
                style={{
                  background: `color-mix(in oklab, var(--accent) ${Math.round(8 + (value / max) * 92)}%, var(--raised))`,
                }}
              />
            ))}
          </div>
        ))}
        <span />
        {[0, 6, 12, 18].map((hour) => (
          <span key={hour} className="col-span-6 text-[11px] text-ink-3">
            {t("usage.hour", { hour })}
          </span>
        ))}
      </div>
    </div>
  );
}

/** What stands out in the period, read from the figures alone. */
export function UsageNotes({
  report,
  label,
}: {
  report: UsageReport;
  label: (providerId: string) => string;
}) {
  const { t } = useTranslation("settings");
  const top = peak(report);
  const dear = [...report.models].sort(
    (a, b) => (b.cost ?? 0) - (a.cost ?? 0),
  )[0];
  const own = report.people.find((one) => one.memberId === null);
  const share =
    own && report.totals.tokens > 0
      ? Math.round((own.tokens / report.totals.tokens) * 100)
      : 0;
  const notes: { title: string; body: string }[] = [];
  if (top)
    notes.push({
      title: t("usage.notes.peak", {
        when: new Date(top.start).toLocaleDateString(
          currentLocale(),
          report.range === "year"
            ? { month: "long", timeZone: report.timezone }
            : {
                weekday: "long",
                day: "numeric",
                month: "long",
                timeZone: report.timezone,
              },
        ),
        tokens: tokensText(top.tokens),
      }),
      body: top.providerId
        ? t("usage.notes.peakBody", { provider: label(top.providerId) })
        : "",
    });
  if (dear?.cost)
    notes.push({
      title: t("usage.notes.dearest", {
        model: dear.model,
        cost: moneyText(dear.cost),
      }),
      body: t("usage.notes.dearestBody"),
    });
  if (share > 0)
    notes.push({
      title: t("usage.notes.initiatives", { share }),
      body: t("usage.notes.initiativesBody"),
    });
  if (notes.length === 0) return null;
  return (
    <Box title={t("usage.notes.title")}>
      {notes.map((note) => (
        <Row
          key={note.title}
          title={note.title}
          text={note.body || undefined}
        />
      ))}
    </Box>
  );
}
