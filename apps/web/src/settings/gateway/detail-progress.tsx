import type { GatewayConnection, GatewayConnectionConfig } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Box } from "../../kit/bits.tsx";
import { Switch } from "../../kit/controls.tsx";
import { Row } from "../../kit/row.tsx";
import { errorText } from "../errors.ts";
import { useUpdateGatewayConnection } from "./api.ts";
import { withConfig } from "./helpers.ts";

export type ProgressChange = Partial<
  Pick<
    GatewayConnectionConfig,
    "toolNotices" | "streaming" | "announceStart" | "announceStop"
  >
>;

function ToggleField({
  title,
  hint,
  on,
  disabled,
  onChange,
}: {
  title: string;
  hint: string;
  on: boolean;
  disabled: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <Row
      title={title}
      text={hint}
      aside={
        <Switch
          label={title}
          checked={on}
          disabled={disabled}
          onChange={onChange}
        />
      }
    />
  );
}

export function ProgressFields({
  workspaceId,
  connection,
}: {
  workspaceId: string;
  connection: GatewayConnection;
}) {
  const { t } = useTranslation("gateway");
  const live = useUpdateGatewayConnection(workspaceId);
  const toggle = (change: ProgressChange) => {
    live.mutate({
      id: connection.id,
      input: { config: withConfig(connection, change) },
    });
  };
  const disabled = live.isPending;
  return (
    <Box>
      {live.error ? (
        <p role="alert" className="m-err">
          {errorText(live.error)}
        </p>
      ) : null}
      <ToggleField
        title={t("detail.announceStartTitle")}
        hint={t("detail.announceStartHint")}
        on={connection.config.announceStart === true}
        disabled={disabled}
        onChange={(announceStart) => toggle({ announceStart })}
      />
      <ToggleField
        title={t("detail.announceStopTitle")}
        hint={t("detail.announceStopHint")}
        on={connection.config.announceStop === true}
        disabled={disabled}
        onChange={(announceStop) => toggle({ announceStop })}
      />
      <ToggleField
        title={t("detail.toolNoticesTitle")}
        hint={t("detail.toolNoticesHint")}
        on={connection.config.toolNotices !== false}
        disabled={disabled}
        onChange={(toolNotices) => toggle({ toolNotices })}
      />
      {connection.network === "telegram" ? (
        <ToggleField
          title={t("detail.streamingTitle")}
          hint={t("detail.streamingHint")}
          on={connection.config.streaming === true}
          disabled={disabled}
          onChange={(streaming) => toggle({ streaming })}
        />
      ) : null}
    </Box>
  );
}
