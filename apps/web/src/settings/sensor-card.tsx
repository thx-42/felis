import type { SensorView } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Pill } from "../kit/bits.tsx";
import { Fold } from "../kit/fold.tsx";
import { Row } from "../kit/row.tsx";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { errorText } from "./errors.ts";
import { Badge } from "./kit.tsx";
import { useDeleteSensor, useTestSensor } from "./sensors-queries.ts";

export const sensorKinds = [
  "gmail",
  "imap",
  "caldav",
  "webhook",
] as const satisfies readonly SensorView["kind"][];

export type SensorKind = (typeof sensorKinds)[number];

const sensorIcons: Record<SensorKind, string> = {
  gmail: "M4 6h16v12H4zM4 7l8 6 8-6",
  imap: "M4 5h16v14H4zM4 12h5l2 3h2l2-3h5",
  caldav: "M5 5h14v14H5zM5 9h14M9 3v4M15 3v4",
  webhook: "M13 2 4 14h6l-1 8 9-12h-6z",
};

/** The face of a sensor kind: its icon on its square. */
export function SensorFace({ kind }: { kind: SensorKind }) {
  return (
    <Badge>
      <LineIcon d={sensorIcons[kind]} />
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
        <p role="alert" className="m-err">
          {t("sensors.failed", { code: sensor.error })}
        </p>
      ) : null}
      {result ? (
        <p role="status" className="m-none text-ok">
          {result.calendars
            ? t("sensors.calendars", { names: result.calendars.join(", ") })
            : t("sensors.messages", { count: result.messages ?? 0 })}
        </p>
      ) : null}
      {failure ? (
        <p role="alert" className="m-err">
          {errorText(failure)}
        </p>
      ) : null}
    </>
  );
}

function SensorActions({
  sensor,
  test,
  remove,
}: {
  sensor: SensorView;
  test: ReturnType<typeof useTestSensor>;
  remove: ReturnType<typeof useDeleteSensor>;
}) {
  const { t } = useTranslation("settings");
  return (
    <div className="m-flx mt-[13px] justify-end">
      {sensor.kind === "webhook" ? null : (
        <Button
          size="sm"
          disabled={test.isPending}
          onClick={() => test.mutate(sensor.id)}
        >
          {t("sensors.test")}
        </Button>
      )}
      <Button
        variant="danger"
        size="sm"
        disabled={remove.isPending}
        onClick={() =>
          window.confirm(t("sensors.removeConfirm", { name: sensor.name })) &&
          remove.mutate(sensor.id)
        }
      >
        {t("sensors.remove")}
      </Button>
    </div>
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
  const google = sensor.config.kind === "caldav" && sensor.config.google;
  return (
    <Fold
      lead={<SensorFace kind={sensor.kind} />}
      title={sensor.name}
      text={t(`sensors.kinds.${sensor.kind}`)}
      aside={
        sensor.error ? (
          <Pill tone="ask">{t("sensors.states.error")}</Pill>
        ) : sensor.checkedAt || sensor.kind === "webhook" ? (
          <Pill tone="good">{t("sensors.states.ok")}</Pill>
        ) : (
          <Pill>{t("sensors.states.new")}</Pill>
        )
      }
      startOpen={sensor.error !== null}
    >
      {sensor.config.kind === "caldav" ? (
        <Row
          title={google ? t("sensors.sources.google") : sensor.config.url}
          className="break-all"
        />
      ) : null}
      <Row title={check} className="break-all" />
      <SensorNotices
        sensor={sensor}
        result={test.data}
        failure={test.error ?? remove.error}
      />
      <SensorActions sensor={sensor} test={test} remove={remove} />
    </Fold>
  );
}
