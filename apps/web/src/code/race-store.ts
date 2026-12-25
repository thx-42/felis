import { useSyncExternalStore } from "react";
import type { RaceMiss, RaceRunner } from "./race-run.ts";

export type Race = {
  workspaceId: string;
  projectId: string;
  startedAt: number;
  runners: readonly RaceRunner[];
  missed: readonly RaceMiss[];
};

const races = new Map<string, Race>();
const listeners = new Set<() => void>();

const keyOf = (workspaceId: string, projectId: string) =>
  `${workspaceId}:${projectId}`;

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setRace(race: Race): void {
  races.set(keyOf(race.workspaceId, race.projectId), race);
  emit();
}

export function clearRace(workspaceId: string, projectId: string): void {
  if (races.delete(keyOf(workspaceId, projectId))) emit();
}

export function raceOf(
  workspaceId: string,
  projectId: string,
): Race | undefined {
  return races.get(keyOf(workspaceId, projectId));
}

/** The race running in a project, if there is one. */
export function useRace(
  workspaceId: string,
  projectId: string,
): Race | undefined {
  return useSyncExternalStore(
    subscribe,
    () => raceOf(workspaceId, projectId),
    () => undefined,
  );
}
