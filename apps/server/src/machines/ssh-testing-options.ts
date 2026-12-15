import type { SshKeyPair } from "./ssh-keys.ts";

export type TestSshOptions = {
  architecture?: string;
  linger?: boolean;
  /** Overrides the SHA-256 reported for the Node tarball. */
  sha256?: string;
  serviceActive?: boolean;
  home?: string;
  /** Restarts a server on the same port, with the same identity. */
  port?: number;
  hostKey?: SshKeyPair;
  clientKey?: SshKeyPair;
  /** Replaces a command's answer, to stall it or send a very large output. */
  commands?: Record<
    string,
    { output?: string; code?: number; stall?: boolean }
  >;
};

export type TestSshReply = { output: string; code: number; stall?: boolean };

/** A test's replacement answer for one command, when it configured one. */
export function commandReply(
  options: TestSshOptions,
  command: string,
): TestSshReply | undefined {
  const override = options.commands?.[command];
  if (override === undefined) return undefined;
  return {
    output: override.output ?? "",
    code: override.code ?? 0,
    ...(override.stall === true && { stall: true }),
  };
}
