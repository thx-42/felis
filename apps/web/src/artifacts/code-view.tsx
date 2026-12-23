import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useArtifactFiles } from "./queries.ts";

/** A version's files, one at a time, as text. */
export function CodeView({ id, version }: { id: string; version: number }) {
  const { t } = useTranslation("artifacts");
  const files = useArtifactFiles(id, version);
  const [chosen, setChosen] = useState("index.html");
  const list = files.data?.files ?? [];
  const shown = list.find((file) => file.path === chosen) ?? list[0];
  if (!files.data) {
    return <p className="m-panel-note">{t("panel.loading")}</p>;
  }
  return (
    <div className="m-codeview">
      <div className="m-chips" role="tablist">
        {list.map((file) => (
          <button
            key={file.path}
            type="button"
            role="tab"
            aria-selected={file.path === shown?.path}
            onClick={() => setChosen(file.path)}
            className={file.path === shown?.path ? "m-on" : undefined}
          >
            {file.path}
          </button>
        ))}
      </div>
      <pre className="m-cdx">{shown?.content}</pre>
    </div>
  );
}
