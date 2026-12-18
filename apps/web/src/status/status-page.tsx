import type { AgentSummary, HealthItem, HealthReport } from "@felis/shared";
import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../lib/api.ts";
import { Button } from "../ui/button.tsx";
import { toneColor, toneOf } from "./format.ts";
import { useAskPersonal, useHealth, usePersonalAgent } from "./queries.ts";
import { GroupColumns } from "./status-groups.tsx";
import { Counts, Hero, StatusHeader } from "./status-summary.tsx";
import "./status.css";

function PageMessage({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-full flex-col">
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-4 px-4 py-4 md:px-10 md:py-10">
        {children}
      </div>
    </div>
  );
}

function StatusReport({
  report,
  workspaceId,
  openId,
  onToggle,
  agent,
  asking,
  askError,
  refreshing,
  onRefresh,
  onAsk,
  onAskItem,
}: {
  report: HealthReport;
  workspaceId: string;
  openId: string | undefined;
  onToggle: (id: string | undefined) => void;
  agent: AgentSummary | undefined;
  asking: boolean;
  askError: string | undefined;
  refreshing: boolean;
  onRefresh: () => void;
  onAsk: () => void;
  onAskItem: (item: HealthItem) => void;
}) {
  const { t } = useTranslation("status");
  const items = report.items;
  const tone = toneOf(items);
  const count = (status: HealthItem["status"]) =>
    items.filter((item) => item.status === status).length;
  const title =
    tone === "err"
      ? t("alert.summary.errors", { count: count("err") })
      : tone === "warn"
        ? t("alert.summary.warnings", { count: count("warn") })
        : t("page.allGood");
  return (
    <div className="relative flex min-h-full flex-col">
      <div
        aria-hidden="true"
        className="fade fade-down long o-25"
        style={{ "--fade": toneColor(tone) } as CSSProperties}
      />
      <div className="relative z-[1] mx-auto flex w-full max-w-[1120px] flex-col gap-5 px-4 py-4 pb-[60px] md:gap-[26px] md:px-10 md:py-10 md:pb-20">
        <StatusHeader
          workspaceId={workspaceId}
          refreshing={refreshing}
          onRefresh={onRefresh}
        />
        <Hero tone={tone} title={title} checkedAt={report.checkedAt} />
        <Counts
          items={items}
          tone={tone}
          agent={agent}
          asking={asking}
          onAsk={onAsk}
        />
        {askError === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {askError}
          </p>
        )}
        <GroupColumns
          items={items}
          workspaceId={workspaceId}
          openId={openId}
          onToggle={onToggle}
          agent={agent}
          asking={asking}
          onAsk={onAskItem}
        />
        <p className="text-[13px] text-ink-3">{t("page.footnote")}</p>
      </div>
    </div>
  );
}

function askFailure(error: Error | null, fallback: string): string | undefined {
  if (error === null) return undefined;
  return error instanceof ApiError ? error.message : fallback;
}

/** Every service of the instance and workspace, with its problem in plain words. */
export function StatusPage({
  workspaceId,
  openId,
}: {
  workspaceId: string;
  openId?: string | undefined;
}) {
  const { t } = useTranslation("status");
  const health = useHealth(workspaceId);
  const agent = usePersonalAgent();
  const ask = useAskPersonal();
  const [open, setOpen] = useState<string | undefined>(openId);
  useEffect(() => {
    if (openId !== undefined) setOpen(openId);
  }, [openId]);
  if (health.isPending) {
    return (
      <PageMessage>
        <p className="text-sm text-ink-3">{t("page.loading")}</p>
      </PageMessage>
    );
  }
  if (health.isError) {
    return (
      <PageMessage>
        <p role="alert" className="text-sm text-danger">
          {t("page.loadFailed")}
        </p>
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => void health.refetch()}
        >
          {t("page.refresh")}
        </Button>
      </PageMessage>
    );
  }
  const report = health.data;
  if (report === undefined) {
    return (
      <PageMessage>
        <p role="alert" className="text-sm text-ink-2">
          {t("page.noAccess")}
        </p>
      </PageMessage>
    );
  }
  const askFor = (bodyMd: string) => {
    if (agent !== undefined) ask.mutate({ agent, bodyMd });
  };
  return (
    <StatusReport
      report={report}
      workspaceId={workspaceId}
      openId={open}
      onToggle={setOpen}
      agent={agent}
      asking={ask.isPending}
      askError={askFailure(ask.error, t("ask.failed"))}
      refreshing={health.isFetching}
      onRefresh={() => void health.refetch()}
      onAsk={() => askFor(t("ask.all"))}
      onAskItem={(item) => askFor(t("ask.row", { name: item.name }))}
    />
  );
}
