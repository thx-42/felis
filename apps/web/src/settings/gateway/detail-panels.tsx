import type { GatewayConnection } from "@felis/shared";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../../i18n/i18n.ts";
import { Button } from "../../ui/button.tsx";
import { LineIcon } from "../../ui/line-icon.tsx";
import { glyphs } from "./glyphs.ts";
import { networkName } from "./helpers.ts";
import { networkColor } from "./network-badge.tsx";

function CapabilityLine({
  icon,
  title,
  hint,
  tone,
}: {
  icon: string;
  title: string;
  hint?: string;
  tone: "yes" | "no";
}) {
  return (
    <li className="flex items-start gap-2.5">
      <LineIcon
        d={icon}
        className={
          tone === "yes"
            ? "mt-0.5 size-4 flex-none text-ok"
            : "mt-0.5 size-4 flex-none text-ink-3"
        }
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm">{title}</span>
        {hint === undefined ? null : (
          <span className="text-[13px] text-ink-3">{hint}</span>
        )}
      </span>
    </li>
  );
}

const notAvailable = [
  {
    icon: glyphs.form,
    title: "detail.noInteractive",
    hint: "detail.noInteractiveHint",
  },
  {
    icon: glyphs.hand,
    title: "detail.noHandover",
    hint: "detail.noHandoverHint",
  },
  {
    icon: glyphs.pen,
    title: "detail.noDesign",
    hint: "detail.noDesignHint",
  },
  {
    icon: glyphs.lock,
    title: "detail.noVault",
    hint: "detail.noVaultHint",
  },
] as const;

/** What the agent can and cannot do from this network. */
function CapabilitiesCard({ connection }: { connection: GatewayConnection }) {
  const { t } = useTranslation("gateway");
  const caps = [
    t(`networks.${connection.network}.caps.cap1`),
    t(`networks.${connection.network}.caps.cap2`),
    t(`networks.${connection.network}.caps.cap3`),
  ];
  return (
    <div className="relative flex flex-col gap-3.5 overflow-hidden rounded-2xl border border-line bg-surface p-4.5">
      <span
        aria-hidden="true"
        className="fade fade-down o-10 pointer-events-none"
        style={{ "--fade": networkColor(connection.network) } as CSSProperties}
      />
      <div className="relative flex flex-col gap-3.5">
        <h2 className="h2 text-[15px]">
          {t("detail.fromNetwork", {
            network: networkName(connection.network),
          })}
        </h2>
        <ul className="flex list-none flex-col gap-2.5 p-0">
          <CapabilityLine
            icon={glyphs.check}
            title={t("detail.yesTools")}
            hint={t("detail.yesToolsHint")}
            tone="yes"
          />
          <CapabilityLine
            icon={glyphs.check}
            title={t("detail.yesArtifacts")}
            hint={t("detail.yesArtifactsHint")}
            tone="yes"
          />
          {caps.map((cap) => (
            <CapabilityLine
              key={cap}
              icon={glyphs.check}
              title={cap}
              tone="yes"
            />
          ))}
        </ul>
        <hr className="divider" />
        <ul className="flex list-none flex-col gap-2.5 p-0">
          {notAvailable.map((item) => (
            <CapabilityLine
              key={item.title}
              icon={item.icon}
              title={t(item.title)}
              hint={t(item.hint)}
              tone="no"
            />
          ))}
        </ul>
      </div>
    </div>
  );
}

const commands = [
  { command: "/new", label: "detail.cmdNew" },
  { command: "/stop", label: "detail.cmdStop" },
  { command: "/agent", label: "detail.cmdAgent" },
  { command: "/status", label: "detail.cmdStatus" },
] as const;

function CommandsCard() {
  const { t } = useTranslation("gateway");
  return (
    <div className="flex flex-col gap-3.5 rounded-2xl border border-line bg-surface p-4.5">
      <h2 className="h2 text-[15px]">{t("detail.commandsTitle")}</h2>
      <div className="flex flex-wrap gap-2.5">
        {commands.map((entry) => (
          <span
            key={entry.command}
            className="flex items-center gap-2 text-[13px] text-ink-2"
          >
            <span className="mono rounded-[6px] border border-line bg-raised px-1.5 py-0.5 text-xs text-ink">
              {entry.command}
            </span>
            {t(entry.label)}
          </span>
        ))}
      </div>
    </div>
  );
}

function MetadataCard({
  connection,
  deleting,
  onReplace,
  onDelete,
}: {
  connection: GatewayConnection;
  deleting: boolean;
  onReplace: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation("gateway");
  const since = new Intl.DateTimeFormat(currentLocale(), {
    dateStyle: "medium",
  }).format(connection.createdAt);
  const confirm = () => {
    if (window.confirm(t("detail.deleteConfirm", { name: connection.name }))) {
      onDelete();
    }
  };
  return (
    <div className="card flex flex-col gap-3 p-4.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-[110px] text-[13px] text-ink-3">
          {t("detail.accountLabel")}
        </span>
        <span className="min-w-0 flex-1 break-words">
          {connection.accountLabel || "—"}
        </span>
      </div>
      {connection.hasSecret ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-[110px] text-[13px] text-ink-3">
            {t("detail.tokenLabel")}
          </span>
          <span className="flex min-w-0 flex-1 items-center gap-1.5 whitespace-nowrap text-ink-2">
            <LineIcon d={glyphs.lock} className="size-3.5" />
            {t("detail.inVault")}
          </span>
          <Button variant="ghost" size="sm" onClick={onReplace}>
            {t("detail.replace")}
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-[110px] text-[13px] text-ink-3">
          {t("detail.sinceLabel")}
        </span>
        <span className="min-w-0 flex-1">{since}</span>
        <Button
          variant="ghost"
          size="sm"
          className="btn-danger"
          disabled={deleting}
          onClick={confirm}
        >
          {t("detail.delete")}
        </Button>
      </div>
    </div>
  );
}

/** The right column of a connection: what it allows, its commands and metadata. */
export function DetailPanels({
  connection,
  deleting,
  onReplace,
  onDelete,
}: {
  connection: GatewayConnection;
  deleting: boolean;
  onReplace: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <CapabilitiesCard connection={connection} />
      <CommandsCard />
      <MetadataCard
        connection={connection}
        deleting={deleting}
        onReplace={onReplace}
        onDelete={onDelete}
      />
    </div>
  );
}
