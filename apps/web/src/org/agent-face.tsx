import type { SidebarMember } from "@felis/shared";
import { Crown } from "../kit/crown.tsx";
import { cn } from "../lib/cn.ts";
import { Face } from "../shell/faces.tsx";

/** A member's face; its size comes from where it stands unless given. */
export function MemberFace({
  member,
  size,
}: {
  member: SidebarMember;
  size?: number;
}) {
  return (
    <Face
      human={member.kind === "human"}
      size={size}
      who={{
        handle: member.handle,
        name: member.displayName,
        appearance: member.appearance,
        avatarUrl: member.avatarUrl,
      }}
    />
  );
}

/** A face to press, its name below, a crown above a chief's. */
export function CrewFace({
  member,
  label = member.displayName,
  chief = false,
  on,
  onPress,
}: {
  member: SidebarMember;
  label?: string;
  chief?: boolean;
  on?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      className={cn("m-cw1", chief && "m-chf", on && "m-on")}
      aria-label={label}
      aria-pressed={on}
      onClick={onPress}
    >
      {chief ? <Crown /> : null}
      <MemberFace member={member} />
      <span>{member.displayName}</span>
    </button>
  );
}
