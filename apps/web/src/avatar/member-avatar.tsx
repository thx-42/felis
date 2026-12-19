import type { AgentAppearance, SidebarMember } from "@felis/shared";
import type { CSSProperties } from "react";
import { cn } from "../lib/cn.ts";
import { CatAvatar } from "./cat-avatar.tsx";

const tile =
  "inline-flex flex-none items-center justify-center overflow-hidden rounded-[28%]";

/** A human without a photo: a blue tile so their black cat stays readable. */
function tileColor(
  member: { kind?: SidebarMember["kind"] } | undefined,
): CSSProperties {
  if (member?.kind !== "human") return {};
  return {
    background:
      "linear-gradient(135deg, color-mix(in srgb, var(--accent) 38%, var(--raised)), color-mix(in srgb, var(--accent-strong) 32%, var(--panel)))",
  };
}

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
  // An agent's cat stands on its own; only a human's needs a tile behind it.
  const bare = member?.kind !== "human";
  return (
    <span
      aria-hidden="true"
      className={cn(tile, !bare && "bg-raised")}
      style={{ width: size, height: size, ...tileColor(member) }}
    >
      <CatAvatar
        seed={member?.handle ?? "inconnu"}
        kind={member?.kind ?? "agent"}
        size={Math.max(1, bare ? size : Math.round(size * 0.82))}
        writing={writing}
        mood={mood}
        appearance={member?.appearance}
      />
    </span>
  );
}
