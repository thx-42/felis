import * as Menu from "@radix-ui/react-dropdown-menu";
import { useTranslation } from "react-i18next";
import { useNewAgent } from "../birth/new-agent.tsx";
import { Button } from "../ui/button.tsx";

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
  if (target !== undefined) {
    return (
      <Button variant="accent" onClick={() => newAgent(target)}>
        <span aria-hidden="true">+</span> {t("list.new")}
      </Button>
    );
  }
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>
        <Button variant="accent">
          <span aria-hidden="true">+</span> {t("list.new")}
          <span aria-hidden="true" className="text-xs opacity-70">
            ▾
          </span>
        </Button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={6}
          className="pop z-50 min-w-56 p-1 text-ink"
        >
          <Menu.Label className="eyebrow px-2 pb-1 pt-1.5">
            {t("list.newWhere")}
          </Menu.Label>
          {workspaces.map((workspace) => (
            <Menu.Item
              key={workspace.id}
              onSelect={() => newAgent(workspace.id)}
              className="flex min-h-9 cursor-pointer items-center rounded-sm px-2 text-sm outline-none data-[highlighted]:bg-hover"
            >
              <span className="truncate">{workspace.name}</span>
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
