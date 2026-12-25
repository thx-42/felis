import type { GatewayConnection } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../../i18n/i18n.ts";
import { Box } from "../../kit/bits.tsx";
import { Fold } from "../../kit/fold.tsx";
import { Icon } from "../../kit/icon.tsx";
import { Row } from "../../kit/row.tsx";
import { Button } from "../../ui/button.tsx";
import { networkName } from "./helpers.ts";

function CapabilityLine({
  title,
  hint,
  can,
}: {
  title: string;
  hint?: string;
  can: boolean;
}) {
  return (
    <Row
      lead={
        <span className={can ? "text-ok" : "text-ink-3"}>
          <Icon name={can ? "ok" : "x"} />
        </span>
      }
      title={title}
      text={hint}
    />
  );
}

const notAvailable = [
  {
    title: "detail.noInteractive",
    hint: "detail.noInteractiveHint",
  },
  {
    title: "detail.noHandover",
    hint: "detail.noHandoverHint",
  },
  {
    title: "detail.noDesign",
    hint: "detail.noDesignHint",
  },
  {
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
    <Box>
      <Fold
        title={t("detail.fromNetwork", {
          network: networkName(connection.network),
        })}
      >
        <CapabilityLine
          title={t("detail.yesTools")}
          hint={t("detail.yesToolsHint")}
          can
        />
        <CapabilityLine
          title={t("detail.yesArtifacts")}
          hint={t("detail.yesArtifactsHint")}
          can
        />
        {caps.map((cap) => (
          <CapabilityLine key={cap} title={cap} can />
        ))}
        {notAvailable.map((item) => (
          <CapabilityLine
            key={item.title}
            title={t(item.title)}
            hint={t(item.hint)}
            can={false}
          />
        ))}
      </Fold>
      <Fold title={t("detail.commandsTitle")}>
        {commands.map((entry) => (
          <Row
            key={entry.command}
            title={t(entry.label)}
            aside={<span className="m-gv">{entry.command}</span>}
          />
        ))}
      </Fold>
    </Box>
  );
}

const commands = [
  { command: "/new", label: "detail.cmdNew" },
  { command: "/stop", label: "detail.cmdStop" },
  { command: "/agent", label: "detail.cmdAgent" },
  { command: "/status", label: "detail.cmdStatus" },
] as const;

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
    <Box>
      <Row
        title={t("detail.accountLabel")}
        aside={<span className="m-val">{connection.accountLabel || "—"}</span>}
      />
      {connection.hasSecret ? (
        <Row
          title={t("detail.tokenLabel")}
          text={t("detail.inVault")}
          aside={
            <Button size="sm" onClick={onReplace}>
              {t("detail.replace")}
            </Button>
          }
        />
      ) : null}
      <Row
        title={t("detail.sinceLabel")}
        text={since}
        aside={
          <Button
            variant="danger"
            size="sm"
            disabled={deleting}
            onClick={confirm}
          >
            {t("detail.delete")}
          </Button>
        }
      />
    </Box>
  );
}

/** The end of a connection's page: what it allows, its commands and metadata. */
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
    <>
      <CapabilitiesCard connection={connection} />
      <MetadataCard
        connection={connection}
        deleting={deleting}
        onReplace={onReplace}
        onDelete={onDelete}
      />
    </>
  );
}
