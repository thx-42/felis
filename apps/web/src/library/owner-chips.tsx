import type { SidebarMember } from "@felis/shared";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { cn } from "../lib/cn.ts";

/** Whose notes or memories are shown: the shared ones, or one agent's. */
export function OwnerChips({
  label,
  own,
  agents,
  current,
  onPick,
}: {
  label: string;
  own: string;
  agents: readonly { id: string; member: SidebarMember }[];
  current: string | undefined;
  onPick: (id: string | undefined) => void;
}) {
  const chip = (on: boolean) => ({
    type: "button" as const,
    "aria-pressed": on,
    className: cn(on && "m-on"),
  });
  return (
    <nav aria-label={label} className="m-chips">
      <button
        {...chip(current === undefined)}
        onClick={() => onPick(undefined)}
      >
        {own}
      </button>
      {agents.map(({ id, member }) => (
        <button {...chip(current === id)} key={id} onClick={() => onPick(id)}>
          <MemberAvatar member={member} size={20} />
          {member.displayName}
        </button>
      ))}
    </nav>
  );
}
