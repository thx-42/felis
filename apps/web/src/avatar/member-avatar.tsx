import type { AgentAppearance, SidebarMember } from "@felis/shared";
import { cn } from "../lib/cn.ts";
import { CatAvatar } from "./cat-avatar.tsx";

const tile =
  "inline-flex flex-none items-center justify-center overflow-hidden rounded-[28%]";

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
        className={cn(tile, "block rounded-md bg-raised object-cover")}
        style={{ width: size, height: size }}
      />
    );
  }
  // Nothing behind a face, an agent's or a person's: colour is kept for what matters.
  return (
    <span
      aria-hidden="true"
      className={cn(tile, member?.kind === "human" && "m-human")}
      style={{ width: size, height: size }}
    >
      <CatAvatar
        seed={member?.handle ?? "inconnu"}
        kind={member?.kind ?? "agent"}
        size={size}
        writing={writing}
        mood={mood}
        appearance={member?.appearance}
      />
    </span>
  );
}
