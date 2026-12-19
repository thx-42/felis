import type { Message, SidebarMember } from "@felis/shared";
import { createContext, useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";

/** Where a right click may pick the message to answer, as on Discord. */
export const ReplyContext = createContext<
  | {
      onReply: (message: Message) => void;
      /** The thread's messages, to find the one a reply quotes. */
      messages: readonly Message[];
      members: readonly SidebarMember[];
    }
  | undefined
>(undefined);

export const messageAnchor = (id: string) => `message-${id}`;

/** The start of a message, on one line. */
export function excerpt(body: string): string {
  const line = body.replace(/\s+/g, " ").trim();
  return line.length > 120 ? `${line.slice(0, 120)}…` : line;
}

function jumpTo(id: string): void {
  const target = document.getElementById(messageAnchor(id));
  const reduced =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target?.scrollIntoView({
    block: "center",
    behavior: reduced ? "auto" : "smooth",
  });
  if (!reduced) {
    target?.animate([{ backgroundColor: "var(--accent-soft)" }, {}], {
      duration: 1200,
    });
  }
}

/** The line above a reply: who it answers and how that message began. */
export function ReplyQuote({ replyToId }: { replyToId: string }) {
  const { t } = useTranslation("chat");
  const place = useContext(ReplyContext);
  const answered = place?.messages.find((entry) => entry.id === replyToId);
  const author = place?.members.find(
    (entry) => entry.id === answered?.authorMemberId,
  );
  if (answered === undefined) {
    return <p className="t3 ml-11 text-xs">{t("reply.gone")}</p>;
  }
  return (
    <button
      type="button"
      onClick={() => jumpTo(replyToId)}
      aria-label={t("reply.jump", { name: author?.displayName ?? "" })}
      className="t3 ml-4 flex min-w-0 max-w-full items-center gap-2 rounded-sm bg-raised px-2.5 py-1 text-left text-xs hover:text-ink"
    >
      <MemberAvatar member={author} size={16} />
      <strong className="flex-none font-semibold text-ink">
        {author?.displayName ?? t("messageFrame.unknownMember")}
      </strong>
      <span className="truncate">{excerpt(answered.bodyMd)}</span>
    </button>
  );
}

/** The message being answered in a thread, and who wrote it. */
export function useReplying(members: readonly SidebarMember[]) {
  const [message, setMessage] = useState<Message | undefined>(undefined);
  const author = members.find((entry) => entry.id === message?.authorMemberId);
  return {
    reply: message && { message, name: author?.displayName ?? "" },
    onReply: setMessage,
  };
}
