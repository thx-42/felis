import type { SidebarMember } from "@felis/shared";
import { useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { CloseIcon } from "../ui/close-icon.tsx";
import { MembersList } from "./members-list.tsx";

/** Who is in the room, opened from the phone's conversation menu. */
export function MembersDialog({
  members,
  workspaceId,
  onClose,
}: {
  members: readonly SidebarMember[];
  workspaceId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("chat");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (dialog.current?.open === false) dialog.current.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={(event) => event.target === event.currentTarget && onClose()}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
      className="pop m-auto max-h-[min(80dvh,560px)] w-[min(360px,calc(100vw-2rem))] overflow-hidden rounded-xl p-0 text-ink backdrop:bg-bg/70"
    >
      <div className="flex items-center justify-between border-b border-line py-2 pr-2 pl-4">
        <h2 id={titleId} className="text-sm font-semibold">
          {t("conversation.members")}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("conversation.closeMembers")}
          className="icon-btn size-[var(--touch)] md:size-8"
        >
          <CloseIcon />
        </button>
      </div>
      <div className="max-h-[min(calc(80dvh_-_56px),504px)] overflow-y-auto">
        <MembersList members={members} workspaceId={workspaceId} />
      </div>
    </dialog>
  );
}
