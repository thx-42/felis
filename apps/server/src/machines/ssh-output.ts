/** The most output felis keeps from one SSH command, to bound memory. */
export const SSH_MAX_OUTPUT_BYTES = 1024 * 1024;

/** Keepalive settings so a dead connection is noticed and closed. */
export const SSH_KEEPALIVE_INTERVAL_MS = 15_000;
export const SSH_KEEPALIVE_COUNT_MAX = 3;

export type OutputSink = {
  push(chunk: Buffer): void;
  text(): string;
};

/** Accumulates bytes up to a limit; anything beyond is dropped. */
export function outputSink(limit = SSH_MAX_OUTPUT_BYTES): OutputSink {
  const chunks: Buffer[] = [];
  let size = 0;
  return {
    push(chunk) {
      if (size >= limit) return;
      const kept =
        chunk.length <= limit - size ? chunk : chunk.subarray(0, limit - size);
      chunks.push(kept);
      size += kept.length;
    },
    text: () => Buffer.concat(chunks).toString("utf8"),
  };
}
