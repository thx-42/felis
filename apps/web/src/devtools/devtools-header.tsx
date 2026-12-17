import type { DevtoolsTrace } from "@felis/shared";
import * as Dialog from "@radix-ui/react-dialog";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { NightlyMark } from "../updates/nightly.tsx";
import { formatNumber } from "./use-trace.ts";

export type DevtoolsTab = "history" | "live";

const bugIcon =
  "M8 10a4 4 0 0 1 8 0v6a4 4 0 0 1-8 0zM12 6V3M4 13h4M16 13h4M5 8l3 2M19 8l-3 2M5 19l3-2M19 19l-3-2";
const txtIcon =
  "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6";
const fieldClass =
  "h-7 w-[92px] rounded-xs border border-line-2 bg-raised px-2 text-right font-mono text-xs text-ink outline-none focus:border-accent";

export type WindowControl = {
  input: string;
  onInput: (text: string) => void;
  onCommit: () => void;
};

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      className={cn(
        "flex h-11 items-center gap-1.5 border-b-2 px-3 text-[13px] font-medium",
        active
          ? "border-ink text-ink"
          : "border-transparent text-ink-3 hover:text-ink-2",
      )}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function LiveDot({ active }: { active: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "size-[7px] flex-none rounded-full",
        active
          ? "animate-pulse bg-danger ring-[3px] ring-danger/20"
          : "bg-ink-3",
      )}
    />
  );
}

function TraceMeta({
  trace,
  models,
}: {
  trace: DevtoolsTrace;
  models: string[];
}) {
  return (
    <span className="min-w-0 truncate text-[13px] text-ink-2">
      <span className="font-medium text-ink">{trace.title}</span>
      {trace.channel === null ? null : (
        <span className="text-ink-3"> · #{trace.channel}</span>
      )}
      {models.length === 0 ? null : (
        <span className="text-ink-3">
          {" · "}
          <span className="font-mono text-[12.5px]">{models.join(", ")}</span>
        </span>
      )}
    </span>
  );
}

function HeaderTabs({
  tab,
  onTabChange,
  liveCount,
}: {
  tab: DevtoolsTab;
  onTabChange: (tab: DevtoolsTab) => void;
  liveCount: number;
}) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const busy = liveCount > 0;
  return (
    <div
      role="tablist"
      aria-label={t("title")}
      className="flex gap-0.5 self-stretch"
    >
      <TabButton
        active={tab === "history"}
        onClick={() => onTabChange("history")}
      >
        {t("tabs.history")}
      </TabButton>
      <TabButton active={tab === "live"} onClick={() => onTabChange("live")}>
        <LiveDot active={busy} />
        {busy
          ? t("tabs.liveCount", { count: formatNumber(liveCount, locale) })
          : t("tabs.live")}
      </TabButton>
    </div>
  );
}

function HistoryControls({
  trace,
  windowControl,
  onExport,
}: {
  trace: DevtoolsTrace | undefined;
  windowControl: WindowControl;
  onExport: () => void;
}) {
  const { t } = useTranslation("devtools");
  return (
    <>
      <label className="flex items-center gap-1.5 text-xs text-ink-3">
        {t("window")}
        <input
          type="number"
          min={1}
          value={windowControl.input}
          aria-label={t("window")}
          onChange={(event) => windowControl.onInput(event.target.value)}
          onBlur={windowControl.onCommit}
          onKeyDown={(event) => {
            if (event.key === "Enter") windowControl.onCommit();
          }}
          className={fieldClass}
        />
      </label>
      <Button
        variant="secondary"
        size="sm"
        disabled={trace === undefined}
        onClick={onExport}
      >
        <LineIcon d={txtIcon} className="size-4 flex-none" />
        {t("exportButton")}
      </Button>
    </>
  );
}

export function DevtoolsHeader({
  tab,
  onTabChange,
  liveCount,
  trace,
  models,
  windowControl,
  onExport,
  onClose,
}: {
  tab: DevtoolsTab;
  onTabChange: (tab: DevtoolsTab) => void;
  liveCount: number;
  trace: DevtoolsTrace | undefined;
  models: string[];
  windowControl: WindowControl;
  onExport: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("devtools");
  return (
    <header className="flex flex-none items-center gap-2.5 border-b border-line pr-3 pl-4">
      <LineIcon d={bugIcon} className="size-4 flex-none text-ink-2" />
      <Dialog.Title className="font-semibold tracking-tight">
        {t("title")}
      </Dialog.Title>
      <NightlyMark />
      <span className="h-[18px] w-px flex-none bg-line-2" />
      <HeaderTabs tab={tab} onTabChange={onTabChange} liveCount={liveCount} />
      <span className="flex-1" />
      {tab === "history" && trace !== undefined ? (
        <TraceMeta trace={trace} models={models} />
      ) : null}
      {tab === "history" ? (
        <HistoryControls
          trace={trace}
          windowControl={windowControl}
          onExport={onExport}
        />
      ) : null}
      <button
        type="button"
        className="icon-btn"
        aria-label={t("close")}
        title={t("close")}
        onClick={onClose}
      >
        <CloseIcon />
      </button>
    </header>
  );
}
