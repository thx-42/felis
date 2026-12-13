import type { AgentAppearance, SidebarMember } from "@felis/shared";
import { CatAvatar } from "./cat-avatar.tsx";

/** A member's photo when they have one, their cat otherwise. */
export function MemberAvatar({
  member,
  size,
  writing = false,
  mood,
}: {
  member:
    | Pick<SidebarMember, "handle" | "kind" | "appearance" | "avatarUrl">
    | undefined;
  size: number;
  writing?: boolean;
  mood?: AgentAppearance["mood"] | undefined;
}) {
  if (member?.avatarUrl) {
    return (
      <img
        src={member.avatarUrl}
        alt=""
        width={size}
        height={size}
        className="flex-none rounded-md object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <CatAvatar
      seed={member?.handle ?? "inconnu"}
      kind={member?.kind ?? "agent"}
      size={size}
      writing={writing}
      mood={mood}
      {...(member?.appearance === undefined
        ? {}
        : { appearance: member.appearance })}
    />
  );
}
