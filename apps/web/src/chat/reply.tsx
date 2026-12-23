import type { Message, SidebarMember } from "@felis/shared";
import { createContext, useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { LineIcon } from "../ui/line-icon.tsx";

const replyIcon = "M10 7L5 12l5 5M5 12h9a5 5 0 0 1 5 5v1";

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
    return <p className="t3 text-[13px]">{t("reply.gone")}</p>;
  }
  const name = author?.displayName ?? t("messageFrame.unknownMember");
  return (
    <button
      type="button"
      onClick={() => jumpTo(replyToId)}
      aria-label={t("reply.jump", { name })}
      className="t3 flex min-w-0 max-w-full items-center gap-1.5 text-left text-[13px] hover:text-ink"
    >
      <LineIcon d={replyIcon} className="size-4 flex-none" />
      <span className="truncate">
        {t("reply.quote", { name, text: excerpt(answered.bodyMd) })}
      </span>
    </button>
  );
}

/** The message being answered in a thread, and who wrote it. */
export function useReplying(
  members: readonly SidebarMember[],
  threadId: string,
) {
  const [picked, setPicked] = useState<{
    message: Message | undefined;
    threadId: string;
  }>();
  // The page stays from one thread to the next: a reply belongs to its own.
  const message = picked?.threadId === threadId ? picked.message : undefined;
  const author = members.find((entry) => entry.id === message?.authorMemberId);
  return {
    reply: message && { message, name: author?.displayName ?? "" },
    onReply: (message: Message | undefined) => setPicked({ message, threadId }),
  };
}
