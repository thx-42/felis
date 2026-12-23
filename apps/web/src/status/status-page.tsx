import type { AgentSummary, HealthItem, HealthReport } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { Page, PageHead } from "../kit/page.tsx";
import { ApiError } from "../lib/api.ts";
import { SpacePage } from "../shell/space-page.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { Backups } from "./backups.tsx";
import { toneOf } from "./format.ts";
import { useAskPersonal, useHealth, usePersonalAgent } from "./queries.ts";
import { StatusGroups } from "./status-groups.tsx";
import { StatusSummary } from "./status-summary.tsx";

const refreshIcon = "M20 11a8 8 0 1 0-2 6M20 5v6h-6";

function StatePage({ children }: { children: ReactNode }) {
  return (
    <Page hue={275}>
      <div className="m-set m-stg m-sts">{children}</div>
    </Page>
  );
}

function RefreshButton({
  refreshing,
  onRefresh,
}: {
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const { t } = useTranslation("status");
  return (
    <button
      type="button"
      className="m-bt m-sm m-sts-refresh"
      disabled={refreshing}
      aria-label={t("page.refresh")}
      title={t("page.refresh")}
      onClick={onRefresh}
    >
      <LineIcon d={refreshIcon} className="size-4" />
      <span className="m-sts-refresh-text">{t("page.refresh")}</span>
    </button>
  );
}

function BackLink({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("status");
  return (
    <Link
      to="/w/$workspaceId"
      params={{ workspaceId }}
      className="m-ws m-sts-back"
      aria-label={t("page.back")}
    >
      <Icon name="back" />
      {t("page.back")}
    </Link>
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
  return (
    <SpacePage workspaceId={workspaceId}>
      <div className="m-set m-stg m-sts">
        <BackLink workspaceId={workspaceId} />
        <PageHead
          title={t("page.title")}
          action={
            <RefreshButton refreshing={refreshing} onRefresh={onRefresh} />
          }
        />
        <StatusSummary
          tone={tone}
          checkedAt={report.checkedAt}
          items={items}
          agent={agent}
          asking={asking}
          onAsk={onAsk}
        />
        {askError === undefined ? null : (
          <p role="alert" className="m-err">
            {askError}
          </p>
        )}
        <StatusGroups
          items={items}
          workspaceId={workspaceId}
          openId={openId}
          onToggle={onToggle}
          agent={agent}
          asking={asking}
          onAsk={onAskItem}
        />
        <Backups />
        <p className="m-hint2 m-sts-foot">{t("page.footnote")}</p>
      </div>
    </SpacePage>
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
      <StatePage>
        <p className="m-hint2" style={{ textAlign: "left" }}>
          {t("page.loading")}
        </p>
      </StatePage>
    );
  }
  if (health.isError) {
    return (
      <StatePage>
        <p role="alert" className="m-err">
          {t("page.loadFailed")}
        </p>
        <button
          type="button"
          className="m-bt m-sm"
          onClick={() => void health.refetch()}
        >
          {t("page.refresh")}
        </button>
      </StatePage>
    );
  }
  const report = health.data;
  if (report === null) {
    return (
      <StatePage>
        <p role="alert" className="m-err">
          {t("page.noAccess")}
        </p>
      </StatePage>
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
