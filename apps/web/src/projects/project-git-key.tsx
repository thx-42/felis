import { useTranslation } from "react-i18next";
import { VaultItemPicker } from "../safe/vault-item-picker.tsx";
import { Section } from "./form-parts.tsx";

/** The Git key of a project: a vault reference, used only once a human allows a send (D-154). */
export function GitKeySection({
  workspaceId,
  credential,
  readOnly,
  onChange,
}: {
  workspaceId: string;
  credential: string;
  readOnly: boolean;
  onChange: (credential: string) => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <Section title={t("settings.git")}>
      <div className="m-box">
        <div className="m-row">
          <span className="m-tx">{t("settings.access")}</span>
          <VaultItemPicker
            workspaceId={workspaceId}
            use="git"
            value={credential}
            onChange={onChange}
            label={t("form.credential")}
            disabled={readOnly}
            className="m-code-vault m-code-vaultrow"
          />
        </div>
      </div>
      <p className="m-hint2 m-code-hint">{t("settings.keyUse")}</p>
    </Section>
  );
}
