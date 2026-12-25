/**
 * The official OpenCode this felis runs, unmodified, and the SHA-256 GitHub
 * publishes for each archive (D-410). Changing the version changes them all.
 */
export const opencodeVersion = "2.6.7";

export const opencodeArchives: Record<
  string,
  { file: string; sha256: string } | undefined
> = {
  "darwin-arm64": {
    file: "opencode-darwin-arm64.zip",
    sha256: "d9e33dc8611784f98bfdf290a43fa3cd08c6c3da81e241bea583fe09c728ce51",
  },
  "darwin-x64": {
    file: "opencode-darwin-x64.zip",
    sha256: "b13e35a091aa5660a878ec47f572665c954259de610bdcbbe8377f2a6ee9350c",
  },
  "linux-arm64": {
    file: "opencode-linux-arm64.tar.gz",
    sha256: "0dfa90d9c80b232d017b6d14432306e47ed491eb9e99efdf2a8c2b4e261ee184",
  },
  "linux-x64": {
    file: "opencode-linux-x64.tar.gz",
    sha256: "528ca8f31e1260ac12e3a1898227637fec5254fd0286f0b56dbe740b8ba87217",
  },
};

export const opencodeDownloads = `https://github.com/anomalyco/opencode/releases/download/v${opencodeVersion}`;
