import type { CodeSettings } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Tabs } from "../kit/controls.tsx";
import { SettingsPane } from "../manage/frame.tsx";
import { CodeGit } from "./code-git.tsx";
import { useCodeSettings, useSaveCodeSettings } from "./code-queries.ts";
import { CodeShortcuts } from "./code-shortcuts.tsx";
import { CodeTools } from "./code-tools.tsx";
import { errorText } from "./errors.ts";

const codeTabs = ["tools", "git", "shortcuts"] as const;
type CodeTab = (typeof codeTabs)[number];

function CodeBody({ workspaceId, tab }: { workspaceId: string; tab: CodeTab }) {
  const { t } = useTranslation(["settings", "common"]);
  const view = useCodeSettings(workspaceId);
  const save = useSaveCodeSettings(workspaceId);
  if (view.error)
    return (
      <p role="alert" className="m-err">
        {errorText(view.error)}
      </p>
    );
  if (!view.data) return <p className="m-emp">{t("common:loading")}</p>;
  const { settings, canEdit } = view.data;
  const shared = {
    workspaceId,
    settings,
    disabled: !canEdit || save.isPending,
    onChange: (patch: Partial<CodeSettings>) =>
      save.mutate({ ...settings, ...patch }),
  };
  return (
    <>
      {save.error ? (
        <p role="alert" className="m-err">
          {errorText(save.error)}
        </p>
      ) : null}
      {tab === "tools" ? (
        <CodeTools {...shared} />
      ) : tab === "git" ? (
        <CodeGit {...shared} />
      ) : (
        <CodeShortcuts />
      )}
    </>
  );
}

/** « Code »: what answers, where a branch starts, and the shortcuts that work. */
export function CodePage({
  workspaceId,
  onBack,
}: {
  workspaceId: string;
  onBack: () => void;
}) {
  const { t } = useTranslation("settings");
  const [tab, setTab] = useState<CodeTab>("tools");
  return (
    <SettingsPane
      title={t("menu.code.name")}
      onBack={onBack}
      tabs={
        <Tabs
          label={t("code.tabs.label")}
          value={tab}
          options={codeTabs.map((id) => ({
            id,
            label: t(`code.tabs.${id}`),
          }))}
          onChange={setTab}
        />
      }
    >
      <CodeBody workspaceId={workspaceId} tab={tab} />
    </SettingsPane>
  );
}
