import { useTranslation } from "react-i18next";
import { ButtonMenu } from "../app-views/menu.tsx";
import { useNewAgent } from "../birth/new-agent.tsx";
import { Button } from "../ui/button.tsx";
import { PlusIcon } from "../ui/plus-icon.tsx";

/**
 * One button to create an agent: straight into the chosen workspace, or, when
 * none is chosen and there are several, a list to pick where.
 */
export function NewAgentButton({
  workspaces,
  target,
}: {
  workspaces: readonly { id: string; name: string }[];
  /** The workspace the list is on, or the only one there is. */
  target: string | undefined;
}) {
  const { t } = useTranslation("agents");
  const newAgent = useNewAgent();
  if (workspaces.length === 0) return null;
  const inside = (
    <>
      <PlusIcon />
      {t("list.new")}
    </>
  );
  return target === undefined ? (
    <ButtonMenu
      label={t("list.newWhere")}
      className="btn btn-accent btn-sm"
      entries={workspaces.map(({ id, name }) => ({
        id,
        label: name,
        onSelect: () => newAgent(id),
      }))}
    >
      {inside}
    </ButtonMenu>
  ) : (
    <Button variant="accent" size="sm" onClick={() => newAgent(target)}>
      {inside}
    </Button>
  );
}
