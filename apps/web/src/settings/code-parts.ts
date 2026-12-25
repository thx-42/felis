import type { CodeSettings } from "@felis/shared";

/** What each part of the code settings changes, saved as soon as it changes. */
export type CodePartProps = {
  workspaceId: string;
  settings: CodeSettings;
  disabled: boolean;
  onChange: (patch: Partial<CodeSettings>) => void;
};
