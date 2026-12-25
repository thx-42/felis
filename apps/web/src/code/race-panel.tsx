import type { ProjectSession, SessionChange } from "@felis/shared";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pill } from "../kit/bits.tsx";
import { moneyText } from "../settings/usage/format.ts";
import { useProjectChanges } from "./changes-queries.ts";
import { RaceKeepDialog } from "./race-keep.tsx";
import type { RaceRunner } from "./race-run.ts";
import { clearRace, useRace } from "./race-store.ts";
import { SessionStats } from "./session-stats.tsx";
import { useProjectSessions } from "./sessions-queries.ts";

function durationText(ms: number, t: TFunction<"projects">): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes > 0
    ? t("code.race.durationMinutes", { minutes, seconds })
    : t("code.race.durationSeconds", { seconds });
}

function isWorking(
  session: ProjectSession | undefined,
  change: SessionChange | undefined,
): boolean {
  if (session === undefined) return true;
  if (session.state !== "active") return false;
  if (session.activity !== "idle") return true;
  return (change?.durationMs ?? 0) === 0;
}

function RaceRow({
  runner,
  session,
  change,
  onView,
  onKeep,
}: {
  runner: RaceRunner;
  session: ProjectSession | undefined;
  change: SessionChange | undefined;
  onView: (() => void) | undefined;
  onKeep: () => void;
}) {
  const { t } = useTranslation("projects");
  const working = isWorking(session, change);
  const took = change?.durationMs ?? 0;
  return (
    <div className="m-box m-code-racerow">
      <div className="m-flx m-code-racerowhead">
        <b className="m-gr">{runner.label}</b>
        <Pill tone={working ? "plain" : "good"}>
          {t(working ? "code.race.working" : "code.race.done")}
        </Pill>
      </div>
      <div className="m-flx m-code-racestats">
        <span>{durationText(took, t)}</span>
        {change?.measured ? (
          <>
            <span>{t("code.race.files", { count: change.files })}</span>
            <SessionStats change={change} />
          </>
        ) : null}
        {change?.cost == null ? null : <span>{moneyText(change.cost)}</span>}
        <span className="m-gr" />
        {onView === undefined ? null : (
          <button type="button" className="m-bt m-sm" onClick={onView}>
            {t("code.race.view")}
          </button>
        )}
        <button type="button" className="m-bt m-go m-sm" onClick={onKeep}>
          {t("code.race.keep")}
        </button>
      </div>
    </div>
  );
}

/** La course: one line per competitor, and keeping the best one (D-398). */
export function RacePanel({
  workspaceId,
  projectId,
  onOpen,
}: {
  workspaceId: string;
  projectId: string;
  onOpen?: ((session: ProjectSession) => void) | undefined;
}) {
  const { t } = useTranslation("projects");
  const race = useRace(workspaceId, projectId);
  const sessions = useProjectSessions(workspaceId, projectId).data ?? [];
  const changes =
    useProjectChanges(workspaceId, projectId, {
      refetchMs: 3000,
    }).data ?? [];
  const [keeping, setKeeping] = useState<RaceRunner | undefined>(undefined);
  if (race === undefined) return null;
  const sessionById = new Map(sessions.map((entry) => [entry.id, entry]));
  const changeById = new Map(changes.map((entry) => [entry.sessionId, entry]));
  return (
    <div className="m-code-race">
      <div className="m-flx m-code-racehead">
        <span className="m-gr">
          <b>{t("code.race.panelTitle")}</b>
          <p>{t("code.race.panelHint")}</p>
        </span>
        <button
          type="button"
          className="m-bt m-sm"
          onClick={() => clearRace(workspaceId, projectId)}
        >
          {t("code.race.close")}
        </button>
      </div>
      <div className="m-code-racelist">
        {race.runners.map((runner) => {
          const session = sessionById.get(runner.sessionId);
          return (
            <RaceRow
              key={runner.sessionId}
              runner={runner}
              session={session}
              change={changeById.get(runner.sessionId)}
              onView={
                onOpen === undefined || session === undefined
                  ? undefined
                  : () => onOpen(session)
              }
              onKeep={() => setKeeping(runner)}
            />
          );
        })}
      </div>
      {race.missed.map(({ label, message }) => (
        <p key={label} role="alert" className="m-err">
          {label} : {message}
        </p>
      ))}
      {keeping === undefined ? null : (
        <RaceKeepDialog
          workspaceId={workspaceId}
          race={race}
          kept={keeping}
          sessions={sessions}
          onClose={() => setKeeping(undefined)}
          onKept={(session) => {
            setKeeping(undefined);
            if (session !== undefined) onOpen?.(session);
          }}
        />
      )}
    </div>
  );
}
