import type { GitBridges } from "./git-bridge.ts";

/**
 * No Git relay in folder mode (D-174): the person's own Git, with their own
 * credentials, runs in the project folder. Nothing asks the server for one.
 */
export const noGitBridges: GitBridges = {
  attach() {},
  start() {},
  stop() {},
  stopAll() {},
  answer() {},
};
