import { Command } from "cmdk";
import { useTranslation } from "react-i18next";
import { useNewAgent } from "../birth/new-agent.tsx";
import { Icon } from "../kit/icon.tsx";
import { useMe } from "../onboarding/queries.ts";
import { useWhere } from "./where.ts";

/** Always under the agents of the column, however many there are. */
export function NewAgentRow({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("shell");
  const newAgent = useNewAgent();
  return (
    <button
      type="button"
      className="m-newag"
      onClick={() => newAgent(workspaceId)}
    >
      <Icon name="plus" />
      {t("agents.new")}
    </button>
  );
}

/** What the search calls the creation of an agent. */
export const newAgentAction = "new-agent";

/** ⌘K, "agent": creating one, where one is. */
export function NewAgentItem({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("shell");
  const newAgent = useNewAgent();
  const first = useMe().data?.workspaces[0]?.id;
  const workspaceId = useWhere().workspaceId ?? first;
  if (workspaceId === undefined) return null;
  return (
    <Command.Group heading={t("search.create")} className="m-pal-group">
      <Command.Item
        value={newAgentAction}
        onSelect={() => {
          onClose();
          newAgent(workspaceId);
        }}
        className="m-row"
      >
        <span className="m-pal-ic">
          <Icon name="plus" />
        </span>
        <span className="m-tx font-semibold">{t("agents.new")}</span>
      </Command.Item>
    </Command.Group>
  );
}
