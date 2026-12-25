import type { SidebarMember } from "@felis/shared";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { MembersList } from "./members-list.tsx";

const SHOWN = 4;

/**
 * Who is in the conversation, as a pile of photos in its header; a click opens the list
 * over the messages. Replaces the member column, which took a quarter of the screen.
 */
export function MemberStack({
  members,
  workspaceId,
}: {
  members: readonly SidebarMember[];
  workspaceId: string;
}) {
  const { t } = useTranslation("shell");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const shown = members.slice(0, SHOWN);
  const more = members.length - shown.length;
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label={t("members")}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex h-9 items-center rounded-[10px] px-[8px] hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {shown.map((member, index) => (
          <span
            key={member.id}
            className={`rounded-[8px] ring-2 ring-bg ${index === 0 ? "" : "-ml-2"}`}
          >
            <MemberAvatar member={member} size={26} />
          </span>
        ))}
        {more > 0 ? (
          <span className="num ml-[5px] text-xs font-medium text-ink-2">
            +{more}
          </span>
        ) : null}
      </button>
      {open ? (
        <aside
          aria-label={t("members")}
          className="pop absolute right-0 top-11 z-20 max-h-[70vh] w-72 overflow-y-auto"
        >
          <MembersList members={members} workspaceId={workspaceId} />
        </aside>
      ) : null}
    </div>
  );
}
