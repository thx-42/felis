import {
  type Intake,
  intakeSchema,
  intakeViewSchema,
  type z,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.ts";
import { base } from "../library/queries.ts";
import { errorText } from "../settings/errors.ts";
import { SetCard } from "../settings/kit.tsx";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { Select } from "../ui/select.tsx";
import { Switch } from "./parts.tsx";

type IntakeView = z.infer<typeof intakeViewSchema>;
type SaveIntake = ReturnType<typeof useSaveIntake>;
type Update = (patch: Partial<Intake>) => void;

const intakeKey = (workspaceId: string) => ["library", workspaceId, "intake"];

function useIntake(workspaceId: string) {
  return useQuery({
    queryKey: intakeKey(workspaceId),
    queryFn: () => api(`${base(workspaceId)}/intake`, intakeViewSchema),
  });
}

function useSaveIntake(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (config: Intake) =>
      api(`${base(workspaceId)}/intake`, intakeViewSchema, {
        method: "PUT",
        body: intakeSchema.parse(config),
      }),
    onSuccess: (view) => client.setQueryData(intakeKey(workspaceId), view),
  });
}

function IntakeStats({ view }: { view: IntakeView }) {
  const { t } = useTranslation("manage");
  return (
    <span className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
      <span className="t3">
        {t("general.ingest.intake.stats.imported")}{" "}
        <strong className="num text-ink">{view.imported}</strong>
      </span>
      <span className="t3">
        {t("general.ingest.intake.stats.pending")}{" "}
        <strong className="num text-ink">{view.pending}</strong>
      </span>
      <span className="t3">
        {t("general.ingest.intake.stats.failed")}{" "}
        <strong className="num text-ink">{view.failed}</strong>
      </span>
    </span>
  );
}

function ScannerFields({
  directory,
  scanner,
  pending,
  update,
}: {
  directory: string;
  scanner: boolean;
  pending: boolean;
  update: Update;
}) {
  const { t } = useTranslation("manage");
  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <span className="label">{t("general.ingest.intake.scanner")}</span>
        <Switch
          label={t("general.ingest.intake.scanner")}
          on={scanner}
          disabled={pending}
          onChange={(value) => update({ scanner: value })}
        />
      </div>
      <p className="t3 text-xs">{t("general.ingest.intake.scannerHint")}</p>
      <label htmlFor="intake-directory" className="label text-xs">
        {t("general.ingest.intake.directory")}
      </label>
      <Input id="intake-directory" readOnly value={directory} className="t3" />
      <span className="t3 text-xs">
        {t("general.ingest.intake.directoryHint")}
      </span>
    </section>
  );
}

function MailMode({
  value,
  pending,
  onChange,
}: {
  value: Intake["mail"];
  pending: boolean;
  onChange: (mode: Intake["mail"]) => void;
}) {
  const { t } = useTranslation("manage");
  const modes = ["off", "important", "all"] as const;
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="label text-xs">
        {t("general.ingest.intake.mailMode")}
      </legend>
      <div className="seg self-start">
        {modes.map((mode) => (
          <button
            key={mode}
            type="button"
            aria-pressed={value === mode}
            disabled={pending}
            className={value === mode ? "on" : undefined}
            onClick={() => onChange(mode)}
          >
            {t(`general.ingest.intake.mailModes.${mode}`)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function MailFields({
  draft,
  sensors,
  pending,
  update,
}: {
  draft: Intake;
  sensors: IntakeView["sensors"];
  pending: boolean;
  update: Update;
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
    <section className="flex flex-col gap-2">
      <span className="label">{t("general.ingest.intake.mail")}</span>
      <div className="field">
        <span className="label text-xs">
          {t("general.ingest.intake.sensor")}
        </span>
        <Select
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
      </div>
      <MailMode value={draft.mail} pending={pending} onChange={chooseMode} />
      <p className="t3 text-xs">{t("general.ingest.intake.importantHint")}</p>
      {sensors.length === 0 ? (
        <p className="t3 text-xs">{t("general.ingest.intake.noSensorHint")}</p>
      ) : null}
    </section>
  );
}

function RoomField({
  roomId,
  rooms,
  pending,
  update,
}: {
  roomId: string | null;
  rooms: IntakeView["rooms"];
  pending: boolean;
  update: Update;
}) {
  const { t } = useTranslation("manage");
  return (
    <section className="flex flex-col gap-1.5">
      <span className="label">{t("general.ingest.intake.room")}</span>
      <Select
        label={t("general.ingest.intake.room")}
        value={roomId ?? ""}
        disabled={pending}
        options={[
          { id: "", label: t("general.ingest.intake.noRoom") },
          ...rooms.map((room) => ({ id: room.id, label: room.name })),
        ]}
        onChange={(id) => update({ roomId: id === "" ? null : id })}
      />
      <p className="t3 text-xs">{t("general.ingest.intake.roomHint")}</p>
    </section>
  );
}

function PaceFields({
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
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <span className="label">{t("general.ingest.intake.paused")}</span>
        <Switch
          label={t("general.ingest.intake.paused")}
          on={paused}
          disabled={pending}
          onChange={onPause}
        />
      </div>
      <p className="t3 text-xs">{t("general.ingest.intake.pausedHint")}</p>
      <label htmlFor="intake-daily-limit" className="label text-xs">
        {t("general.ingest.intake.dailyLimit")}
      </label>
      <Input
        id="intake-daily-limit"
        type="number"
        min={1}
        max={500}
        step={1}
        inputMode="numeric"
        className="w-24"
        disabled={pending}
        value={limitText}
        aria-invalid={!limitValid}
        aria-describedby="intake-limit-hint"
        onChange={(change) => onLimit(change.target.value)}
      />
      <p id="intake-limit-hint" className="t3 text-xs">
        {t("general.ingest.intake.dailyLimitHint")}
      </p>
    </section>
  );
}

function IntakeAlerts({
  limitValid,
  sensorValid,
  error,
}: {
  limitValid: boolean;
  sensorValid: boolean;
  error: unknown;
}) {
  const { t } = useTranslation("manage");
  return (
    <>
      {!limitValid ? (
        <span role="alert" className="text-xs text-danger">
          {t("general.ingest.intake.invalidLimit")}
        </span>
      ) : null}
      {!sensorValid ? (
        <span role="alert" className="text-xs text-danger">
          {t("general.ingest.intake.missingSensor")}
        </span>
      ) : null}
      {error ? (
        <span role="alert" className="text-xs text-danger">
          {errorText(error)}
        </span>
      ) : null}
    </>
  );
}

function IntakeForm({ view, save }: { view: IntakeView; save: SaveIntake }) {
  const { t } = useTranslation("manage");
  const [draft, setDraft] = useState<Intake>(view.config);
  const [limitText, setLimitText] = useState(String(view.config.dailyLimit));
  const limit = Number(limitText);
  const limitValid =
    /^\d+$/u.test(limitText.trim()) && limit >= 1 && limit <= 500;
  const sensorValid =
    draft.mail === "off" ||
    view.sensors.some((sensor) => sensor.id === draft.sensorId);
  const valid = limitValid && sensorValid;
  const update: Update = (patch) => {
    save.reset();
    setDraft((previous) => ({ ...previous, ...patch }));
  };
  const changeLimit = (text: string) => {
    save.reset();
    setLimitText(text);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid || save.isPending) return;
    const parsed = intakeSchema.safeParse({ ...draft, dailyLimit: limit });
    if (parsed.success) save.mutate(parsed.data);
  };
  return (
    <form
      onSubmit={submit}
      aria-label={t("general.ingest.intake.label")}
      className="flex flex-col gap-3"
    >
      <IntakeStats view={view} />
      <p className="t2 rounded-md border border-line bg-raised p-2.5 text-[13px]">
        {t("general.ingest.intake.warning")}
      </p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <ScannerFields
          directory={view.directory}
          scanner={draft.scanner}
          pending={save.isPending}
          update={update}
        />
        <MailFields
          draft={draft}
          sensors={view.sensors}
          pending={save.isPending}
          update={update}
        />
        <RoomField
          roomId={draft.roomId}
          rooms={view.rooms}
          pending={save.isPending}
          update={update}
        />
        <PaceFields
          paused={draft.paused}
          limitText={limitText}
          limitValid={limitValid}
          pending={save.isPending}
          onPause={(paused) => update({ paused })}
          onLimit={changeLimit}
        />
      </div>
      <p className="t3 text-xs">
        {t("general.ingest.intake.disconnectWarning")}
      </p>
      <IntakeAlerts
        limitValid={limitValid}
        sensorValid={sensorValid}
        error={save.error}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={!valid || save.isPending}>
          {t("general.ingest.intake.save")}
        </Button>
        {save.isSuccess ? (
          <span role="status" className="t3 text-[13px]">
            {t("general.ingest.intake.saved")}
          </span>
        ) : null}
      </div>
    </form>
  );
}

/** Scanner, mail and room intake of a workspace, with its quota and statistics. */
export function WorkspaceIntake({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["manage", "common"]);
  const query = useIntake(workspaceId);
  const save = useSaveIntake(workspaceId);
  return (
    <SetCard className="min-h-0 gap-3 p-5">
      <span className="label">{t("general.ingest.intake.title")}</span>
      {query.isPending ? (
        <span role="status" className="t3 text-[13px]">
          {t("common:loading")}
        </span>
      ) : null}
      {query.isError ? (
        <span role="alert" className="text-xs text-danger">
          {errorText(query.error)}
        </span>
      ) : null}
      {query.data ? (
        <IntakeForm key={workspaceId} view={query.data} save={save} />
      ) : null}
    </SetCard>
  );
}
