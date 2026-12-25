import { useSyncExternalStore } from "react";
import { useMachineList } from "../settings/machines-queries.ts";
import { isNightly } from "../updates/nightly.tsx";

const listeners = new Set<() => void>();
let shown: string | undefined;

/** Opens them on a conversation, or closes them. */
export function showDevtools(threadId: string | undefined): void {
  shown = threadId;
  for (const listener of listeners) listener();
}

/** The conversation they are open on. */
export function useDevtoolsThread(): string | undefined {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => shown,
  );
}

/** Only an administrator of a nightly has them (D-276). */
export function useHasDevtools(): boolean {
  const nightly = isNightly();
  return useMachineList(nightly).data != null && nightly;
}
