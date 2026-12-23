import type { SensorView } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { errorText } from "./errors.ts";
import { Badge, CardFoot, CardTop, SetCard } from "./kit.tsx";
import { useDeleteSensor, useTestSensor } from "./sensors-queries.ts";

export const sensorKinds = [
  "gmail",
  "imap",
  "caldav",
  "webhook",
] as const satisfies readonly SensorView["kind"][];

export type SensorKind = (typeof sensorKinds)[number];

const sensorColors: Record<SensorKind, string> = {
  gmail: "var(--series-2)",
  imap: "var(--series-1)",
  caldav: "var(--series-3)",
  webhook: "var(--series-4)",
};

const sensorIcons: Record<SensorKind, string> = {
  gmail: "M4 6h16v12H4zM4 7l8 6 8-6",
  imap: "M4 5h16v14H4zM4 12h5l2 3h2l2-3h5",
  caldav: "M5 5h14v14H5zM5 9h14M9 3v4M15 3v4",
  webhook: "M13 2 4 14h6l-1 8 9-12h-6z",
};

/** The face of a sensor kind: its icon on its colour. */
export function SensorFace({
  kind,
  size = 40,
}: {
  kind: SensorKind;
  size?: number;
}) {
  return (
    <Badge color={sensorColors[kind]} size={size}>
      <LineIcon
        d={sensorIcons[kind]}
        className={size >= 40 ? "size-4" : "size-3.5"}
      />
    </Badge>
  );
}

type TestResult = NonNullable<ReturnType<typeof useTestSensor>["data"]>;

function SensorNotices({
  sensor,
  result,
  failure,
}: {
  sensor: SensorView;
  result: TestResult | undefined;
  failure: unknown;
}) {
  const { t } = useTranslation("settings");
  return (
    <>
      {sensor.error ? (
        <p role="alert" className="relative text-xs text-danger">
          {t("sensors.failed", { code: sensor.error })}
        </p>
      ) : null}
      {result ? (
        <p role="status" className="relative text-xs text-ok">
          {result.calendars
            ? t("sensors.calendars", { names: result.calendars.join(", ") })
            : t("sensors.messages", { count: result.messages ?? 0 })}
        </p>
      ) : null}
      {failure ? (
        <p role="alert" className="relative text-xs text-danger">
          {errorText(failure)}
        </p>
      ) : null}
    </>
  );
}

function SensorFooter({
  sensor,
  check,
  test,
  remove,
}: {
  sensor: SensorView;
  check: string;
  test: ReturnType<typeof useTestSensor>;
  remove: ReturnType<typeof useDeleteSensor>;
}) {
  const { t } = useTranslation("settings");
  return (
    <CardFoot>
      <i
        aria-hidden="true"
        className={cn(
          "dot",
          sensor.error ? "err" : sensor.checkedAt ? "" : "off",
        )}
      />
      <span className="min-w-0 flex-1 truncate" title={check}>
        {check}
      </span>
      {sensor.kind === "webhook" ? null : (
        <Button
          variant="secondary"
          size="sm"
          disabled={test.isPending}
          onClick={() => test.mutate(sensor.id)}
        >
          {t("sensors.test")}
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        disabled={remove.isPending}
        onClick={() =>
          window.confirm(t("sensors.removeConfirm", { name: sensor.name })) &&
          remove.mutate(sensor.id)
        }
      >
        {t("sensors.remove")}
      </Button>
    </CardFoot>
  );
}

/** One sensor: what it watches, its last check, and its actions. */
export function SensorCard({
  workspaceId,
  sensor,
}: {
  workspaceId: string;
  sensor: SensorView;
}) {
  const { t, i18n } = useTranslation("settings");
  const test = useTestSensor(workspaceId);
  const remove = useDeleteSensor(workspaceId);
  const check =
    sensor.kind === "webhook"
      ? t("sensors.hookUrl", {
          url: `${window.location.origin}/hooks/${sensor.id}`,
        })
      : sensor.checkedAt
        ? t("sensors.checked", {
            at: new Date(sensor.checkedAt).toLocaleString(i18n.language),
          })
        : t("sensors.never");
  return (
    <SetCard tint={sensor.error ? undefined : sensorColors[sensor.kind]}>
      <CardTop
        face={<SensorFace kind={sensor.kind} />}
        title={sensor.name}
        subtitle={t(`sensors.kinds.${sensor.kind}`)}
      />
      {sensor.config.kind === "caldav" ? (
        <span className="mono relative break-all text-xs text-ink-3">
          {sensor.config.google
            ? t("sensors.sources.google")
            : sensor.config.url}
        </span>
      ) : null}
      <SensorNotices
        sensor={sensor}
        result={test.data}
        failure={test.error ?? remove.error}
      />
      <SensorFooter sensor={sensor} check={check} test={test} remove={remove} />
    </SetCard>
  );
}
