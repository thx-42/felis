import { useState } from "react";
import { useTranslation } from "react-i18next";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { cn } from "../lib/cn.ts";
import { MemoryList } from "./memory-list.tsx";

function ScopeButton(props: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={props.selected}
      onClick={props.onClick}
      className={cn(
        "row min-h-11 w-full gap-2.5 text-left font-medium",
        props.selected && "on",
      )}
    >
      {props.children}
    </button>
  );
}

/** The workspace's memories: the shared one and each agent's. */
export function MemoryTab({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("rooms");
  const members = useSidebar(workspaceId).data?.members ?? [];
  const agents = stillHere(members).filter((member) => member.kind === "agent");
  const [owner, setOwner] = useState<string | null>(null);
  const current = agents.find((member) => member.id === owner);
  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <nav
        aria-label={t("memory.scopes")}
        className="flex max-h-[45vh] w-full flex-none flex-col gap-px overflow-y-auto border-b border-line bg-panel px-3 py-4 md:max-h-none md:w-[244px] md:border-r md:border-b-0"
      >
        <ScopeButton selected={owner === null} onClick={() => setOwner(null)}>
          <span>{t("memory.shared")}</span>
        </ScopeButton>
        <h3 className="eyebrow px-2.5 pt-4 pb-1.5">{t("memory.agents")}</h3>
        {agents.map((member) => (
          <ScopeButton
            key={member.id}
            selected={owner === member.id}
            onClick={() => setOwner(member.id)}
          >
            <MemberAvatar member={member} size={20} />
            {member.displayName}
          </ScopeButton>
        ))}
      </nav>
      <MemoryList
        key={owner ?? "shared"}
        workspaceId={workspaceId}
        owner={owner}
        members={members}
        title={
          owner === null
            ? t("memory.shared")
            : t("memory.of", { name: current?.displayName ?? "" })
        }
      />
    </div>
  );
}
