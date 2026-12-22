import type { AgentSummary, HealthItem } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { formatClock, type Tone, toneColor } from "./format.ts";

const backIcon = "M15 6l-6 6 6 6";
const refreshIcon = "M20 11a8 8 0 1 0-2 6M20 5v6h-6";
const warnIcon = "M12 4l9 16H3zM12 10v4M12 17h.01";
const checkIcon = "M5 12.5l4.5 4.5L19 7.5";
const chatIcon = "M4 5h16v11H9l-5 4z";

export function StatusHeader({
  workspaceId,
  refreshing,
  onRefresh,
}: {
  workspaceId: string;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const { t } = useTranslation("status");
  return (
    <header className="flex flex-wrap items-center gap-3">
      <Link
        to="/w/$workspaceId"
        params={{ workspaceId }}
        aria-label={t("page.back")}
        title={t("page.back")}
        className="icon-btn -ml-2"
      >
        <LineIcon d={backIcon} className="size-4" />
      </Link>
      <h1 className="h1">{t("page.title")}</h1>
      <span className="flex-1" />
      <Button
        variant="secondary"
        size="sm"
        disabled={refreshing}
        aria-label={t("page.refresh")}
        onClick={onRefresh}
      >
        <LineIcon d={refreshIcon} className="size-4" />
        <span className="hidden sm:inline">{t("page.refresh")}</span>
      </Button>
    </header>
  );
}

export function Hero({
  tone,
  title,
  checkedAt,
}: {
  tone: Tone;
  title: string;
  checkedAt: number;
}) {
  const { t, i18n } = useTranslation("status");
  const color = toneColor(tone);
  return (
    <div className="flex items-center gap-4">
      <span
        className="grid size-11 flex-none place-items-center rounded-[13px] md:size-[52px] md:rounded-2xl"
        style={{
          color,
          background: `color-mix(in oklab, ${color} 16%, var(--raised))`,
        }}
      >
        <LineIcon d={tone === "ok" ? checkIcon : warnIcon} className="size-6" />
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <span className="text-[23px] leading-[1.1] font-semibold tracking-[-0.03em] md:text-[30px]">
          {title}
        </span>
        <span className="text-sm text-ink-2">
          {t("page.verifiedAt", {
            time: formatClock(checkedAt, i18n.language),
          })}
        </span>
      </span>
    </div>
  );
}

export function Counts({
  items,
  tone,
  agent,
  asking,
  onAsk,
}: {
  items: readonly HealthItem[];
  tone: Tone;
  agent: AgentSummary | undefined;
  asking: boolean;
  onAsk: () => void;
}) {
  const { t } = useTranslation("status");
  const count = (status: HealthItem["status"]) =>
    items.filter((item) => item.status === status).length;
  const errors = count("err");
  const warnings = count("warn");
  return (
    <div className="flex flex-wrap items-center gap-2">
      {errors === 0 ? null : (
        <span className="chip h-[30px] px-3">
          <span aria-hidden="true" className="dot err" />
          {t("counts.down", { count: errors })}
        </span>
      )}
      {warnings === 0 ? null : (
        <span className="chip h-[30px] px-3">
          <span aria-hidden="true" className="dot warn" />
          {t("counts.watch", { count: warnings })}
        </span>
      )}
      <span className="chip h-[30px] px-3">
        <span aria-hidden="true" className="dot" />
        {t("counts.ok", { count: count("ok") })}
      </span>
      {tone === "ok" || agent === undefined ? null : (
        <Button
          variant="accent"
          className="w-full justify-center sm:ml-auto sm:w-auto"
          disabled={asking}
          onClick={onAsk}
        >
          <LineIcon d={chatIcon} className="size-4" />
          {t("page.askWhy", { name: agent.name })}
        </Button>
      )}
    </div>
  );
}
