import type { SidebarMember } from "@felis/shared";
import { cn } from "../lib/cn.ts";
import { MemberAvatar } from "./member-avatar.tsx";

/** `@handle` behind the small face of who it names; a button when it opens. */
export function MemberMention({
  handle,
  member,
  onClick,
}: {
  handle: string;
  /** Who the handle names, when they are known here. */
  member: SidebarMember | undefined;
  onClick?: (() => void) | undefined;
}) {
  const content = (
    <>
      {member === undefined ? null : (
        <span className="mr-[5px] inline-block align-[-3px]">
          <MemberAvatar member={member} size={16} />
        </span>
      )}
      @{handle}
    </>
  );
  const look = "whitespace-nowrap font-mono";
  if (onClick === undefined) return <span className={look}>{content}</span>;
  return (
    <button
      type="button"
      onClick={(event) => {
        event.preventDefault();
        onClick();
      }}
      className={cn(look, "m-ment")}
    >
      {content}
    </button>
  );
}
