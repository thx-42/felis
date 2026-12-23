import { useState } from "react";
import { useTranslation } from "react-i18next";
import { refName } from "../safe/vault-choices.ts";
import { VaultItemPicker } from "../safe/vault-item-picker.tsx";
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
  const entries = Object.entries(variables);
  const add = () => {
    onChange({ ...variables, [name.trim()]: reference.trim() });
    setName("");
    setReference("");
  };
  return (
    <Section title={t("settings.variables")}>
      <div className="m-box">
        {entries.length === 0 ? (
          <p className="m-hint2 m-code-boxempty">{t("settings.visible")}</p>
        ) : (
          entries.map(([key, value]) => (
            <div key={key} className="m-row">
              <span className="m-tx m-mono">{key}</span>
              <span className="m-val m-mono">
                {refName(value) === null
                  ? value
                  : t("settings.vaultValue", { name: refName(value) })}
              </span>
              {readOnly ? null : (
                <button
                  type="button"
                  className="m-ig m-code-mini"
                  aria-label={t("settings.remove", { name: key })}
                  title={t("settings.remove", { name: key })}
                  onClick={() => {
                    const { [key]: _removed, ...rest } = variables;
                    onChange(rest);
                  }}
                >
                  <CloseIcon size={14} />
                </button>
              )}
            </div>
          ))
        )}
      </div>
      {readOnly ? null : (
        <>
          <p className="m-hint2 m-code-hint">{t("settings.visible")}</p>
          <div className="m-flx m-code-varadd">
            <input
              aria-label={t("settings.variableName")}
              placeholder="API_KEY"
              value={name}
              autoComplete="off"
              onChange={(event) => setName(event.target.value)}
              className="m-fld m-mono m-code-varname"
            />
            <VaultItemPicker
              workspaceId={workspaceId}
              use="any"
              value={reference}
              onChange={setReference}
              label={t("settings.variableReference")}
              className="m-code-vault m-gr"
            />
            <button
              type="button"
              className="m-bt m-sm"
              disabled={!ready}
              onClick={add}
            >
              {t("settings.add")}
            </button>
          </div>
        </>
      )}
    </Section>
  );
}
