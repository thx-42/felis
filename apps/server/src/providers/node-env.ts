/**
 * What a child started with `process.execPath` needs to run a script. In the
 * Mac app that executable is Electron's, which only behaves as Node when asked.
 */
export function nodeEnv(
  versions: NodeJS.ProcessVersions = process.versions,
): Record<string, string> {
  return versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {};
}
