import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMe } from "../onboarding/queries.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { icons } from "./icons.ts";
import { usePeople } from "./queries.ts";
import { sectionsFor } from "./workspace-sections.ts";

/** The gear beside a workspace's name, for those who may change something. */
export function WorkspaceSettingsButton({
  workspaceId,
  className,
  onOpen,
  children,
}: {
  workspaceId: string;
  className?: string;
  onOpen?: () => void;
  /** Words in place of the gear. */
  children?: ReactNode;
}) {
  const { t } = useTranslation("manage");
  const people = usePeople(workspaceId);
  if (!people || sectionsFor(people.book, people.self).length === 0) {
    return null;
  }
  return (
    <Link
      to="/w/$workspaceId/settings"
      params={{ workspaceId }}
      aria-label={children === undefined ? t("workspaceTitle") : undefined}
      {...(onOpen && { onClick: onOpen })}
      title={children === undefined ? t("workspaceTitle") : undefined}
      className={className ?? "icon-btn"}
    >
      {children ?? <LineIcon d={icons.settings} className="size-[18px]" />}
    </Link>
  );
}

/** Where providers are added: the first workspace, or one's own space without any. */
export function ProvidersLink({ children }: { children: ReactNode }) {
  const first = useMe().data?.workspaces[0];
  const className = "text-accent underline";
  return first ? (
    <Link
      to="/w/$workspaceId/settings"
      params={{ workspaceId: first.id }}
      search={{ section: "providers" }}
      className={className}
    >
      {children}
    </Link>
  ) : (
    <Link
      to="/settings"
      search={{ section: "providers" }}
      replace
      className={className}
    >
      {children}
    </Link>
  );
}
