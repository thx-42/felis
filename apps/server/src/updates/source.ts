import type { Channel, Highlight, Updatable } from "@felis/shared";

/** A later version, downloaded and checked: only its start is left. */
export type ReadyRelease = {
  version: string;
  highlights: Highlight[];
  /** Replaces felis: this process is stopped soon after. */
  install(): Promise<void>;
};

/** Where versions come from: Docker's images, or the Mac app around felis. */
export type UpdateSource = {
  /** Undefined while whoever replaces felis is not there yet. */
  updatable(): Promise<Updatable | undefined>;
  /** The channel's latest once downloaded, or undefined when none is later. */
  fetchLater(
    current: string,
    channel: Channel,
  ): Promise<ReadyRelease | undefined>;
};

/** A felis run from its sources: whoever runs it updates them. */
export const noUpdates: UpdateSource = {
  updatable: async () => "unmanaged",
  fetchLater: async () => undefined,
};
