import type { PreviewMcpImport } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../ui/button.tsx";
import { errorText } from "../errors.ts";
import { useImportMcpServers, usePreviewMcpImport } from "./form-queries.ts";
import { useAllAgents } from "./queries.ts";

const textClass = "textarea mono text-sm";

export type ImportPreviewProps = PreviewMcpImport & {
  selected: string[];
  onToggle: (name: string) => void;
};

/** What the pasted block holds: the count, the secrets, and one box per server. */
export function ImportPreview({
  servers,
  secrets,
  selected,
  onToggle,
}: ImportPreviewProps) {
  const { t } = useTranslation("mcp");
  return (
    <div className="flex flex-col gap-[13px]">
      <p role="status" className="text-sm font-medium">
        {t("import.detected", { count: servers.length })} ·{" "}
        {t("import.secrets", { count: secrets })}
      </p>
      {servers.length === 0 ? (
        <p className="m-none">{t("import.none")}</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {servers.map((server) => (
            <label
              key={server.name}
              className="flex items-start gap-2 rounded-sm border border-line bg-raised p-[13px] text-sm"
            >
              <input
                type="checkbox"
                checked={selected.includes(server.name)}
                onChange={() => onToggle(server.name)}
                className="mt-[5px]"
              />
              <span className="flex flex-col">
                <span className="font-medium">{server.title}</span>
                <span className="mono text-xs text-ink-3">{server.name}</span>
                <span className="text-xs text-ink-3">
                  {t(`servers.${server.kind}`)}
                </span>
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/** The pasted JSON block, with its help. */
function ImportSource({
  text,
  onChange,
}: {
  text: string;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation("mcp");
  return (
    <label
      htmlFor="mcp-import-json"
      className="flex flex-col gap-[5px] text-sm font-medium"
    >
      {t("import.label")} <code className="mono">mcpServers</code>
      <span className="text-xs font-normal text-ink-3">{t("import.help")}</span>
      <textarea
        id="mcp-import-json"
        rows={9}
        value={text}
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
        placeholder={
          '{\n  "mcpServers": {\n    "github": { "url": "https://api.githubcopilot.com/mcp/" }\n  }\n}'
        }
        className={textClass}
      />
    </label>
  );
}

/** The mockup's "Importer" tab: paste a Claude Desktop / Cursor / VS Code block. */
export function ImportTab({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("mcp");
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [imported, setImported] = useState<number>();
  const preview = usePreviewMcpImport(workspaceId);
  const save = useImportMcpServers(workspaceId);
  const agents = useAllAgents(workspaceId);
  const error = preview.error ?? save.error;

  function analyze() {
    setImported(undefined);
    preview.mutate(text, {
      onSuccess: (data) => setSelected(data.servers.map((s) => s.name)),
    });
  }

  function toggle(name: string) {
    setSelected((current) =>
      current.includes(name)
        ? current.filter((item) => item !== name)
        : [...current, name],
    );
  }

  function importSelection() {
    save.mutate(
      { text, names: selected, agents },
      {
        onSuccess: (data) => {
          setText("");
          setSelected([]);
          preview.reset();
          setImported(data.servers.length);
        },
      },
    );
  }

  return (
    <div className="flex flex-col gap-[13px]">
      <ImportSource
        text={text}
        onChange={(value) => {
          setText(value);
          preview.reset();
          setSelected([]);
          setImported(undefined);
        }}
      />
      <div className="flex flex-wrap items-center gap-[13px]">
        <Button
          variant="secondary"
          disabled={text.trim() === "" || preview.isPending}
          onClick={analyze}
        >
          {t("import.analyze")}
        </Button>
        {preview.data ? (
          <Button
            disabled={selected.length === 0 || save.isPending}
            onClick={importSelection}
          >
            {t("import.submit")}
          </Button>
        ) : null}
        {imported === undefined ? null : (
          <span role="status" className="text-sm text-ok">
            {t("import.imported", { count: imported })}
          </span>
        )}
      </div>
      {preview.data ? (
        <ImportPreview
          servers={preview.data.servers}
          secrets={preview.data.secrets}
          selected={selected}
          onToggle={toggle}
        />
      ) : null}
      {error ? (
        <p role="alert" className="m-err">
          {errorText(error)}
        </p>
      ) : null}
    </div>
  );
}
