import type { GatewayConnection, GatewayConnectionConfig } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Switch } from "../../manage/parts.tsx";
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
    <div className="field">
      <div className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="label">{title}</span>
          <span className="t3 text-[13px]">{hint}</span>
        </span>
        <Switch label={title} on={on} disabled={disabled} onChange={onChange} />
      </div>
    </div>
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
    <>
      {live.error ? (
        <p role="alert" className="text-sm text-danger">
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
    </>
  );
}
