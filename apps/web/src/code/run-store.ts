import { useSyncExternalStore } from "react";

/**
 * A project's « Lancer »: the command goes to a terminal of its panel, which
 * may not be open yet. Kept here until that terminal takes it.
 */
type Launch = { command: string; stop?: () => void };

const launches = new Map<string, Launch>();
const listeners = new Set<() => void>();

function change(projectId: string, launch: Launch | undefined): void {
  if (launch === undefined) launches.delete(projectId);
  else launches.set(projectId, launch);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const askLaunch = (projectId: string, command: string): void =>
  change(projectId, { command });

/** The terminal that ran it says how to stop it, or that it is gone. */
export const launched = (projectId: string, stop: () => void): void => {
  const launch = launches.get(projectId);
  if (launch) change(projectId, { ...launch, stop });
};

export function stopLaunch(projectId: string): void {
  launches.get(projectId)?.stop?.();
  change(projectId, undefined);
}

/** Its shell is gone, and the command with it. */
export function launchEnded(projectId: string): void {
  if (launches.get(projectId)?.stop) change(projectId, undefined);
}

export const useLaunch = (projectId: string): Launch | undefined =>
  useSyncExternalStore(
    subscribe,
    () => launches.get(projectId),
    () => undefined,
  );
