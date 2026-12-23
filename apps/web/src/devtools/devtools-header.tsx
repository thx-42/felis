import type { DevtoolsTrace } from "@felis/shared";
import * as Dialog from "@radix-ui/react-dialog";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { SearchField } from "../kit/controls.tsx";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { Face } from "../shell/faces.tsx";
import { NightlyMark } from "../updates/nightly.tsx";
import { useAgentFace } from "./use-agent-face.ts";
import { formatNumber } from "./use-trace.ts";

export type DevtoolsTab = "history" | "live";

export function DevtoolsTabs({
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
  return (
    <div className="m-sgm" role="tablist" aria-label={t("title")}>
      <button
        type="button"
        role="tab"
        aria-selected={tab === "history"}
        className={tab === "history" ? "m-on" : undefined}
        onClick={() => onTabChange("history")}
      >
        {t("tabs.history")}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === "live"}
        className={tab === "live" ? "m-on" : undefined}
        onClick={() => onTabChange("live")}
      >
        {t("tabs.live")}
        {liveCount > 0 ? <em>{formatNumber(liveCount, locale)}</em> : null}
      </button>
    </div>
  );
}

function AgentFace({ agent, text }: { agent: string; text: string }) {
  const who = useAgentFace(agent);
  return (
    <>
      <Face size={30} who={who} />
      {`${who.name}, ${text}`}
    </>
  );
}

function Heading({
  trace,
  models,
  agent,
  title,
  desktop,
}: {
  trace: DevtoolsTrace | undefined;
  models: string[];
  agent: string | undefined;
  title: string;
  desktop: boolean;
}) {
  const { t } = useTranslation("devtools");
  const text = title || trace?.title || t("title");
  const parts = [
    trace?.channel === null || trace?.channel === undefined
      ? null
      : `#${trace.channel}`,
    models.length > 0 ? models.join(", ") : null,
  ].filter((part): part is string => part !== null && part !== "");
  const sub = parts.length === 0 ? null : parts.join(" · ");
  const face = desktop && title === "" && agent !== undefined;
  return (
    <span className="m-gr">
      <Dialog.Title asChild>
        <b className="m-dth">
          {face ? (
            <span className="m-thp">
              <AgentFace agent={agent} text={text} />
            </span>
          ) : (
            text
          )}
          {sub !== null && title === "" ? <small>{sub}</small> : null}
          {title === "" && desktop ? <NightlyMark /> : null}
        </b>
      </Dialog.Title>
    </span>
  );
}

function Actions({
  desktop,
  trace,
  onExport,
}: {
  desktop: boolean;
  trace: DevtoolsTrace | undefined;
  onExport: () => void;
}) {
  const { t } = useTranslation("devtools");
  const disabled = trace === undefined;
  if (desktop) {
    return (
      <button
        type="button"
        className="m-bt"
        disabled={disabled}
        onClick={onExport}
      >
        {t("exportButton")}
      </button>
    );
  }
  return (
    <button
      type="button"
      className="m-ig"
      disabled={disabled}
      aria-label={t("exportButton")}
      title={t("exportButton")}
      onClick={onExport}
    >
      <Icon name="down2" />
    </button>
  );
}

export function DevtoolsHeader({
  tab,
  onTabChange,
  liveCount,
  trace,
  models,
  agent,
  query,
  onQueryChange,
  onExport,
  onClose,
  title = "",
  onBack,
}: {
  tab: DevtoolsTab;
  onTabChange: (tab: DevtoolsTab) => void;
  liveCount: number;
  trace: DevtoolsTrace | undefined;
  models: string[];
  agent: string | undefined;
  query: string;
  onQueryChange: (value: string) => void;
  onExport: () => void;
  onClose: () => void;
  title?: string;
  onBack?: () => void;
}) {
  const { t } = useTranslation("devtools");
  const desktop = useDesktop();
  return (
    <header className="m-sth">
      <button
        type="button"
        className="m-round"
        aria-label={t("back")}
        title={t("back")}
        onClick={onBack ?? onClose}
      >
        <Icon name="back" />
      </button>
      <Heading
        trace={trace}
        models={models}
        agent={agent}
        title={title}
        desktop={desktop}
      />
      {desktop ? (
        <div className="m-dsr">
          <SearchField
            placeholder={t("filters.search")}
            value={query}
            onChange={onQueryChange}
          />
        </div>
      ) : null}
      {desktop ? (
        <DevtoolsTabs
          tab={tab}
          onTabChange={onTabChange}
          liveCount={liveCount}
        />
      ) : null}
      <Actions desktop={desktop} trace={trace} onExport={onExport} />
    </header>
  );
}
