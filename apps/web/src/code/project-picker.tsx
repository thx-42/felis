import type { Project } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { dotClass } from "../projects/project-card.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { MenuSelect } from "../ui/menu-select.tsx";

const NEW = "new";

/** Which project the request is for, or a new one. */
export function ProjectPicker({
  projects,
  value,
  onPick,
  onNew,
}: {
  projects: readonly Project[];
  value: Project;
  onPick: (projectId: string) => void;
  onNew: () => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <MenuSelect
      label={t("code.card.project")}
      heading={t("code.card.project")}
      side="bottom"
      value={value.id}
      onChange={(id) => (id === NEW ? onNew() : onPick(id))}
      options={[
        ...projects.map((project) => ({
          id: project.id,
          label: project.name,
          icon: (
            <span className={cn("dot flex-none", dotClass[project.state])} />
          ),
        })),
        {
          id: NEW,
          label: t("new"),
          icon: <LineIcon d="M12 5v14M5 12h14" className="size-4 flex-none" />,
        },
      ]}
    />
  );
}
