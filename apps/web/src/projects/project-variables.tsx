import { useState } from "react";
import { useTranslation } from "react-i18next";
import { fieldClass } from "../app-views/form-dialog.tsx";
import { refName } from "../safe/vault-choices.ts";
import { VaultItemPicker } from "../safe/vault-item-picker.tsx";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import { Section } from "./form-parts.tsx";

/** The variables of a project, as name → `{{vault:name}}` references. */
export function VariablesSection({
  workspaceId,
  variables,
  readOnly,
  onChange,
}: {
  workspaceId: string;
  variables: Record<string, string>;
  readOnly: boolean;
  onChange: (variables: Record<string, string>) => void;
}) {
  const { t } = useTranslation("projects");
  const [name, setName] = useState("");
  const [reference, setReference] = useState("");
  const ready = name.trim() !== "" && reference.trim() !== "";
  const add = () => {
    onChange({ ...variables, [name.trim()]: reference.trim() });
    setName("");
    setReference("");
  };
  return (
    <Section title={t("settings.variables")}>
      <span className="chip self-start text-warn">{t("settings.visible")}</span>
      <ul className="flex flex-col gap-1.5">
        {Object.entries(variables).map(([key, value]) => (
          <li key={key} className="mono flex items-center gap-2 text-xs">
            <span>{key}</span>
            <span className="t3" aria-hidden="true">
              →
            </span>
            <span className="flex min-w-0 flex-1">
              <span className="chip mono h-6 truncate text-xs">
                {refName(value) === null
                  ? value
                  : t("settings.vaultValue", { name: refName(value) })}
              </span>
            </span>
            {readOnly ? null : (
              <Button
                variant="ghost"
                size="sm"
                aria-label={t("settings.remove", { name: key })}
                onClick={() => {
                  const { [key]: _removed, ...rest } = variables;
                  onChange(rest);
                }}
              >
                <CloseIcon size={14} />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {readOnly ? null : (
        <div className="flex items-center gap-2">
          <input
            aria-label={t("settings.variableName")}
            placeholder="API_KEY"
            value={name}
            autoComplete="off"
            onChange={(event) => setName(event.target.value)}
            className={`${fieldClass} mono w-40`}
          />
          <VaultItemPicker
            workspaceId={workspaceId}
            use="any"
            value={reference}
            onChange={setReference}
            label={t("settings.variableReference")}
            className="flex-1"
          />
          <Button size="sm" disabled={!ready} onClick={add}>
            {t("settings.add")}
          </Button>
        </div>
      )}
    </Section>
  );
}
