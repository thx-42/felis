import type { Intake, intakeViewSchema, z } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Segmented, Switch } from "../kit/controls.tsx";
import { FieldRow, Row } from "../kit/row.tsx";
import { Select } from "../ui/select.tsx";
import { MailSinceField } from "./intake-backfill.tsx";

export type IntakeView = z.infer<typeof intakeViewSchema>;
export type UpdateIntake = (patch: Partial<Intake>) => void;

const stats = ["imported", "pending", "failed"] as const;

export function IntakeStats({ view }: { view: IntakeView }) {
  const { t } = useTranslation("manage");
  return (
    <div className="m-pan">
      <div className="m-ust">
        {stats.map((one) => (
          <span key={one}>
            <b>{view[one]}</b>
            {t(`general.ingest.intake.stats.${one}`)}
          </span>
        ))}
      </div>
    </div>
  );
}

export function ScannerFields({
  directory,
  scanner,
  pending,
  update,
}: {
  directory: string;
  scanner: boolean;
  pending: boolean;
  update: UpdateIntake;
}) {
  const { t } = useTranslation("manage");
  return (
    <>
      <Row
        title={t("general.ingest.intake.scanner")}
        text={t("general.ingest.intake.scannerHint")}
        aside={
          <Switch
            label={t("general.ingest.intake.scanner")}
            checked={scanner}
            disabled={pending}
            onChange={(value) => update({ scanner: value })}
          />
        }
      />
      <FieldRow
        title={t("general.ingest.intake.directory")}
        text={t("general.ingest.intake.directoryHint")}
        htmlFor="intake-directory"
      >
        <input
          id="intake-directory"
          readOnly
          value={directory}
          className="m-mono"
        />
      </FieldRow>
    </>
  );
}

function MailMode({
  value,
  onChange,
}: {
  value: Intake["mail"];
  onChange: (mode: Intake["mail"]) => void;
}) {
  const { t } = useTranslation("manage");
  const modes = ["off", "important", "all"] as const;
  return (
    <Row
      className="m-chr m-wr"
      title={t("general.ingest.intake.mailMode")}
      text={t("general.ingest.intake.importantHint")}
      aside={
        <Segmented
          label={t("general.ingest.intake.mailMode")}
          value={value}
          options={modes.map((id) => ({
            id,
            label: t(`general.ingest.intake.mailModes.${id}`),
          }))}
          onChange={onChange}
        />
      }
    />
  );
}

export function MailFields({
  draft,
  sensors,
  backfill,
  pending,
  update,
}: {
  draft: Intake;
  sensors: IntakeView["sensors"];
  backfill: IntakeView["backfill"];
  pending: boolean;
  update: UpdateIntake;
}) {
  const { t } = useTranslation("manage");
  const chooseMode = (mail: Intake["mail"]) => {
    const fallback = sensors[0]?.id ?? null;
    update({
      mail,
      ...(mail !== "off" && draft.sensorId === null
        ? { sensorId: fallback }
        : {}),
    });
  };
  return (
    <>
      <Row
        title={t("general.ingest.intake.sensor")}
        text={
          sensors.length === 0
            ? t("general.ingest.intake.noSensorHint")
            : undefined
        }
        aside={
          <Select
            className="m-stsel"
            label={t("general.ingest.intake.sensor")}
            placeholder={t("general.ingest.intake.noSensor")}
            value={draft.sensorId ?? ""}
            disabled={pending || sensors.length === 0}
            options={sensors.map((sensor) => ({
              id: sensor.id,
              label: sensor.name,
            }))}
            onChange={(id) => update({ sensorId: id === "" ? null : id })}
          />
        }
      />
      <MailMode value={draft.mail} onChange={chooseMode} />
      {draft.mail === "off" ? null : (
        <MailSinceField
          value={draft.mailSince}
          backfill={backfill}
          pending={pending}
          onChange={(mailSince) => update({ mailSince })}
        />
      )}
    </>
  );
}

export function RoomField({
  roomId,
  rooms,
  pending,
  update,
}: {
  roomId: string | null;
  rooms: IntakeView["rooms"];
  pending: boolean;
  update: UpdateIntake;
}) {
  const { t } = useTranslation("manage");
  return (
    <Row
      title={t("general.ingest.intake.room")}
      text={t("general.ingest.intake.roomHint")}
      aside={
        <Select
          className="m-stsel"
          label={t("general.ingest.intake.room")}
          value={roomId ?? ""}
          disabled={pending}
          options={[
            { id: "", label: t("general.ingest.intake.noRoom") },
            ...rooms.map((room) => ({ id: room.id, label: room.name })),
          ]}
          onChange={(id) => update({ roomId: id === "" ? null : id })}
        />
      }
    />
  );
}

export function PaceFields({
  paused,
  limitText,
  limitValid,
  pending,
  onPause,
  onLimit,
}: {
  paused: boolean;
  limitText: string;
  limitValid: boolean;
  pending: boolean;
  onPause: (paused: boolean) => void;
  onLimit: (text: string) => void;
}) {
  const { t } = useTranslation("manage");
  return (
    <>
      <FieldRow
        title={t("general.ingest.intake.dailyLimit")}
        text={
          <span id="intake-limit-hint">
            {t("general.ingest.intake.dailyLimitHint")}
          </span>
        }
        htmlFor="intake-daily-limit"
      >
        <input
          id="intake-daily-limit"
          type="number"
          min={1}
          max={500}
          step={1}
          inputMode="numeric"
          className="m-short"
          disabled={pending}
          value={limitText}
          aria-invalid={!limitValid}
          aria-describedby="intake-limit-hint"
          onChange={(change) => onLimit(change.target.value)}
        />
      </FieldRow>
      <Row
        title={t("general.ingest.intake.paused")}
        text={t("general.ingest.intake.pausedHint")}
        aside={
          <Switch
            label={t("general.ingest.intake.paused")}
            checked={paused}
            disabled={pending}
            onChange={onPause}
          />
        }
      />
    </>
  );
}
