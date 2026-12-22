import type { Project } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { MenuSelect } from "../ui/menu-select.tsx";
import { useBranches } from "./draft-queries.ts";

/** Where a conversation works: a new branch, the current one, or one that exists. */
export type BranchChoice =
  | { kind: "new" }
  | { kind: "current" }
  | { kind: "existing"; name: string };

function ForkIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-4 flex-none"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="6" cy="5" r="2.2" />
      <circle cx="6" cy="19" r="2.2" />
      <circle cx="18" cy="8" r="2.2" />
      <path d="M6 7.2v9.6M18 10.2c0 4-6 3.4-12 6.6" />
    </svg>
  );
}

/** The branches offered: a new one, the current one, and those that exist. */
export function BranchSelect({
  workspaceId,
  project,
  value,
  onChange,
}: {
  workspaceId: string;
  project: Project;
  value: BranchChoice;
  onChange: (next: BranchChoice) => void;
}) {
  const { t } = useTranslation("projects");
  const branches = useBranches(workspaceId, project).data;
  // The project's own branch is the « current » one; session branches are
  // their conversations' own.
  const existing = (branches?.branches ?? []).filter(
    (entry) =>
      !entry.remote &&
      entry.name !== branches?.current &&
      !entry.name.startsWith("session/"),
  );
  const id = value.kind === "existing" ? `b:${value.name}` : value.kind;
  return (
    <MenuSelect
      label={t("code.branch.label")}
      heading={t("code.branch.label")}
      value={id}
      onChange={(next) =>
        onChange(
          next.startsWith("b:")
            ? { kind: "existing", name: next.slice(2) }
            : { kind: next === "new" ? "new" : "current" },
        )
      }
      options={[
        {
          id: "new",
          label: t("code.branch.new"),
          hint: t("code.ownBranchHint"),
          icon: <ForkIcon />,
        },
        {
          id: "current",
          label: t("code.branch.current"),
          hint: t("code.branch.currentHint"),
          icon: <ForkIcon />,
        },
        ...existing.map((entry) => ({
          id: `b:${entry.name}`,
          label: entry.name,
          icon: <ForkIcon />,
        })),
      ]}
    />
  );
}
