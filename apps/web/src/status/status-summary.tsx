import type { AgentSummary, HealthItem } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { formatClock, type Tone } from "./format.ts";

function Count({
  className,
  children,
}: {
  className?: string;
  children: string;
}) {
  return <span className={cn("m-pc2", className)}>{children}</span>;
}

function Counts({ items }: { items: readonly HealthItem[] }) {
  const { t } = useTranslation("status");
  const count = (status: HealthItem["status"]) =>
    items.filter((item) => item.status === status).length;
  const errors = count("err");
  const warnings = count("warn");
  return (
    <>
      {errors === 0 ? null : (
        <Count className="m-r">{t("counts.down", { count: errors })}</Count>
      )}
      {warnings === 0 ? null : (
        <Count className="m-q">{t("counts.watch", { count: warnings })}</Count>
      )}
      <Count className="m-g">{t("counts.ok", { count: count("ok") })}</Count>
    </>
  );
}

function titleFor(
  t: ReturnType<typeof useTranslation<"status">>["t"],
  tone: Tone,
  items: readonly HealthItem[],
): string {
  if (tone === "err") {
    const count = items.filter((item) => item.status === "err").length;
    return t("alert.summary.errors", { count });
  }
  if (tone === "warn") {
    const count = items.filter((item) => item.status === "warn").length;
    return t("alert.summary.warnings", { count });
  }
  return t("page.allGood");
}

/** The one-line verdict, when it was checked, and the way to ask one's agent. */
export function StatusSummary({
  tone,
  checkedAt,
  items,
  agent,
  asking,
  onAsk,
}: {
  tone: Tone;
  checkedAt: number;
  items: readonly HealthItem[];
  agent: AgentSummary | undefined;
  asking: boolean;
  onAsk: () => void;
}) {
  const { t, i18n } = useTranslation("status");
  return (
    <>
      <h3 className="m-sub">{titleFor(t, tone, items)}</h3>
      <div className="m-sts-meta">
        <span className="m-hint2">
          {t("page.verifiedAt", {
            time: formatClock(checkedAt, i18n.language),
          })}
        </span>
        <Counts items={items} />
        {tone === "ok" || agent === undefined ? null : (
          <button
            type="button"
            className="m-bt m-go"
            disabled={asking}
            onClick={onAsk}
          >
            {t("page.askWhy", { name: agent.name })}
          </button>
        )}
      </div>
    </>
  );
}
