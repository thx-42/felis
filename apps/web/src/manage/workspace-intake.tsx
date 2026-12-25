import { type Intake, intakeSchema } from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import {
  IntakeStats,
  type IntakeView,
  MailFields,
  PaceFields,
  RoomField,
  ScannerFields,
  type UpdateIntake,
} from "./intake-fields.tsx";
import { RetryIntake, useIntake, useSaveIntake } from "./intake-queries.tsx";

type SaveIntake = ReturnType<typeof useSaveIntake>;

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
        <span role="alert" className="m-err">
          {t("general.ingest.intake.invalidLimit")}
        </span>
      ) : null}
      {!sensorValid ? (
        <span role="alert" className="m-err">
          {t("general.ingest.intake.missingSensor")}
        </span>
      ) : null}
      {error ? (
        <span role="alert" className="m-err">
          {errorText(error)}
        </span>
      ) : null}
    </>
  );
}

function IntakeForm({
  workspaceId,
  view,
  save,
}: {
  workspaceId: string;
  view: IntakeView;
  save: SaveIntake;
}) {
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
  const update: UpdateIntake = (patch) => {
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
  const pending = save.isPending;
  return (
    <form onSubmit={submit} aria-label={t("general.ingest.intake.label")}>
      <IntakeStats view={view} />
      {view.failed > 0 ? <RetryIntake workspaceId={workspaceId} /> : null}
      <Box title={t("general.ingest.intake.title")}>
        <ScannerFields
          directory={view.directory}
          scanner={draft.scanner}
          pending={pending}
          update={update}
        />
      </Box>
      <Box title={t("general.ingest.intake.mail")}>
        <MailFields
          draft={draft}
          sensors={view.sensors}
          backfill={view.backfill}
          pending={pending}
          update={update}
        />
      </Box>
      <Box title={t("general.ingest.intake.pace")}>
        <RoomField
          roomId={draft.roomId}
          rooms={view.rooms}
          pending={pending}
          update={update}
        />
        <PaceFields
          paused={draft.paused}
          limitText={limitText}
          limitValid={limitValid}
          pending={pending}
          onPause={(paused) => update({ paused })}
          onLimit={changeLimit}
        />
      </Box>
      <p className="m-hint2">
        {t("general.ingest.intake.warning")}{" "}
        {t("general.ingest.intake.disconnectWarning")}
      </p>
      <IntakeAlerts
        limitValid={limitValid}
        sensorValid={sensorValid}
        error={save.error}
      />
      <div className="m-flx mb-[21px]">
        <Button type="submit" disabled={!valid || pending}>
          {t("general.ingest.intake.save")}
        </Button>
        {save.isSuccess ? (
          <span role="status" className="t3">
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
    <>
      {query.isPending ? (
        <span role="status" className="t3 text-[13px]">
          {t("common:loading")}
        </span>
      ) : null}
      {query.isError ? (
        <span role="alert" className="m-err">
          {errorText(query.error)}
        </span>
      ) : null}
      {query.data ? (
        <IntakeForm
          key={workspaceId}
          workspaceId={workspaceId}
          view={query.data}
          save={save}
        />
      ) : null}
    </>
  );
}
