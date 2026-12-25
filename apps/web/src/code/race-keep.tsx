import type { ProjectSession } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { errorText } from "../settings/errors.ts";
import type { RaceRunner } from "./race-run.ts";
import type { Race } from "./race-store.ts";
import { clearRace } from "./race-store.ts";
import { useCloseSessions } from "./sessions-queries.ts";

type KeepMode = "archive" | "delete";

/** Confirms what happens to the other conversations of a race before anything ends. */
export function RaceKeepDialog({
  workspaceId,
  race,
  kept,
  sessions,
  onClose,
  onKept,
}: {
  workspaceId: string;
  race: Race;
  kept: RaceRunner;
  sessions: readonly ProjectSession[];
  onClose: () => void;
  onKept: (session: ProjectSession | undefined) => void;
}) {
  const { t } = useTranslation("projects");
  const close = useCloseSessions(workspaceId);
  const [mode, setMode] = useState<KeepMode>("archive");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const byId = new Map(sessions.map((session) => [session.id, session]));
  const raceIds = new Set(race.runners.map((runner) => runner.sessionId));
  const others = sessions.filter(
    (session) =>
      raceIds.has(session.id) &&
      session.id !== kept.sessionId &&
      session.state === "active",
  );
  const keepSession = byId.get(kept.sessionId);
  const submit = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      for (const session of others) {
        await close.mutateAsync({
          session,
          dropBranch: mode === "delete",
        });
      }
      clearRace(workspaceId, race.projectId);
      onKept(keepSession);
    } catch (failure) {
      setError(new Error(errorText(failure)));
    } finally {
      setPending(false);
    }
  };
  return (
    <FormDialog
      title={t("code.race.keepTitle", { label: kept.label })}
      submitLabel={t(
        mode === "archive" ? "code.race.modeArchive" : "code.race.modeDelete",
      )}
      danger={mode === "delete"}
      canSubmit={!pending}
      state={{ isPending: pending, error }}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      <p className="m-hint2 m-code-racehint">{t("code.race.keepBody")}</p>
      <KeepChoices race={race} others={others} mode={mode} onMode={setMode} />
    </FormDialog>
  );
}

function KeepChoices({
  race,
  others,
  mode,
  onMode,
}: {
  race: Race;
  others: readonly ProjectSession[];
  mode: KeepMode;
  onMode: (mode: KeepMode) => void;
}) {
  const { t } = useTranslation("projects");
  if (others.length === 0) {
    return (
      <p className="m-hint2 m-code-racehint">{t("code.race.keepAlone")}</p>
    );
  }
  return (
    <>
      <ul className="m-code-racenames">
        {others.map((session) => {
          const runner = race.runners.find(
            (entry) => entry.sessionId === session.id,
          );
          return <li key={session.id}>{runner?.label ?? session.title}</li>;
        })}
      </ul>
      <fieldset
        className="m-sgm m-code-fieldset"
        aria-label={t("code.race.keepMode")}
      >
        {(["archive", "delete"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            className={mode === value ? "m-on" : undefined}
            onClick={() => onMode(value)}
          >
            {t(
              value === "archive"
                ? "code.race.modeArchive"
                : "code.race.modeDelete",
            )}
          </button>
        ))}
      </fieldset>
      <p className="m-hint2 m-code-racehint">
        {t(
          mode === "archive"
            ? "code.race.modeArchiveHint"
            : "code.race.modeDeleteHint",
        )}
      </p>
    </>
  );
}
