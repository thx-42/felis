import { useTranslation } from "react-i18next";
import { SettingsPane } from "./frame.tsx";
import type { People } from "./queries.ts";
import { RolesView } from "./roles-view.tsx";

/** The roles in the workspace's settings: the same as on the team's page. */
export function RolesPage({
  onBack,
  ...props
}: {
  workspaceId: string;
  people: People;
  roleId: string | undefined;
  onChoose: (roleId: string | undefined) => void;
  onBack: () => void;
}) {
  const { t } = useTranslation("manage");
  return (
    <SettingsPane title={t("sections.roles")} onBack={onBack}>
      <RolesView {...props} />
    </SettingsPane>
  );
}
