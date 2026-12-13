import type { Session } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";

type Age = "today" | "week" | "older";

function ageOf(iso: string, now = new Date()): Age {
  const date = new Date(iso);
  if (date.toDateString() === now.toDateString()) return "today";
  return now.getTime() - date.getTime() < 7 * 86_400_000 ? "week" : "older";
}

export function whenSaid(iso: string): string {
  const today = ageOf(iso) === "today";
  return new Intl.DateTimeFormat(
    currentLocale(),
    today
      ? { hour: "2-digit", minute: "2-digit" }
      : { day: "numeric", month: "short" },
  ).format(new Date(iso));
}

/** The sessions under « today », « this week » and « before ». */
export function ByAge({
  sessions,
  row,
}: {
  sessions: readonly Session[];
  row: (session: Session) => ReactNode;
}) {
  const { t } = useTranslation("chat");
  return (["today", "week", "older"] as const).map((age) => {
    const found = sessions.filter((entry) => ageOf(entry.lastAt) === age);
    if (found.length === 0) return null;
    return (
      <section key={age} className="flex flex-col gap-1">
        <h3 className="eyebrow px-1 pt-1">{t(`sessions.age.${age}`)}</h3>
        {found.map(row)}
      </section>
    );
  });
}
