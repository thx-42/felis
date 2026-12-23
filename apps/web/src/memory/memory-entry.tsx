import type { MemoryView, SaveMemory, SidebarMember } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { MemoryForm } from "./memory-form.tsx";
import { memoryTarget, useForgetMemory, useSaveMemory } from "./queries.ts";

const small = "btn-sm";

type Translate = ReturnType<typeof useTranslation<"rooms">>["t"];

/** What the line under the type says about this memory. */
function hintsOf(
  entry: MemoryView,
  t: Translate,
  date: (iso: string) => string,
) {
  return [
    entry.pinned ? t("memory.pinned") : "",
    entry.injected ? t("memory.injected") : t("memory.notInjected"),
    entry.type === "inferred"
      ? t(`memory.confidences.${entry.confidence ?? "likely"}`)
      : "",
    entry.expiresAt
      ? t(entry.expired ? "memory.expired" : "memory.expiresOn", {
          date: date(entry.expiresAt),
        })
      : "",
  ].filter(Boolean);
}

/** The same memory, pinned the other way. */
function flipped(entry: MemoryView): SaveMemory {
  const { ownerMemberId, type, confidence, text, expiresAt, pinned } = entry;
  return { ownerMemberId, type, confidence, text, expiresAt, pinned: !pinned };
}

function Actions({
  entry,
  save,
  forget,
  onEdit,
}: {
  entry: MemoryView;
  save: ReturnType<typeof useSaveMemory>;
  forget: ReturnType<typeof useForgetMemory>;
  onEdit: () => void;
}) {
  const { t } = useTranslation("rooms");
  const togglePin = () => save.mutate({ id: entry.id, data: flipped(entry) });
  return (
    <div className="mt-2 flex gap-1.5">
      <Button
        variant="ghost"
        className={small}
        aria-pressed={entry.pinned}
        disabled={save.isPending}
        onClick={togglePin}
      >
        {entry.pinned ? t("memory.unpin") : t("memory.pin")}
      </Button>
      <Button variant="ghost" className={small} onClick={onEdit}>
        {t("memory.edit")}
      </Button>
      <Button
        variant="ghost"
        className={small}
        disabled={forget.isPending}
        onClick={() =>
          window.confirm(t("memory.forgetConfirm")) && forget.mutate(entry.id)
        }
      >
        {t("memory.forget")}
      </Button>
    </div>
  );
}

/** Where it came from, who wrote it, and when. */
function Origin({
  workspaceId,
  entry,
  author,
  date,
}: {
  workspaceId: string;
  entry: MemoryView;
  author: SidebarMember | undefined;
  date: string;
}) {
  const { t } = useTranslation("rooms");
  return (
    <small className="t3 mt-1 flex flex-wrap items-center gap-2 text-xs">
      {entry.sourceThreadId ? (
        <Link
          className="text-accent"
          to="/w/$workspaceId/t/$threadId"
          params={{ workspaceId, threadId: entry.sourceThreadId }}
        >
          {t("memory.source")}
        </Link>
      ) : (
        <span>{t("memory.manual")}</span>
      )}
      <span className="flex items-center gap-1">
        <MemberAvatar member={author} size={16} />
        {author?.displayName ?? ""}
      </span>
      <time>{date}</time>
    </small>
  );
}

/** One memory: what it says, where it came from, and the human's actions. */
export function MemoryEntry({
  workspaceId,
  agentId,
  entry,
  members,
}: {
  workspaceId: string;
  /** A personal agent: its portable memory, workspaceId being its home. */
  agentId?: string | undefined;
  entry: MemoryView;
  members: readonly SidebarMember[];
}) {
  const { t, i18n } = useTranslation("rooms");
  const target = memoryTarget(agentId, workspaceId, entry.ownerMemberId);
  const save = useSaveMemory(target);
  const forget = useForgetMemory(target);
  const [editing, setEditing] = useState(false);
  const author = members.find((member) => member.id === entry.authorMemberId);
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(i18n.language, {
      day: "numeric",
      month: "short",
    });
  if (editing) {
    return (
      <MemoryForm
        ownerMemberId={entry.ownerMemberId}
        initial={entry}
        saving={save.isPending}
        onCancel={() => setEditing(false)}
        onSave={(data) =>
          save.mutate(
            { id: entry.id, data },
            { onSuccess: () => setEditing(false) },
          )
        }
      />
    );
  }
  const hints = hintsOf(entry, t, date);
  const dot =
    entry.type !== "inferred" || entry.confidence === "sure"
      ? "bg-ok"
      : entry.confidence === "guess"
        ? "bg-ink-3"
        : "bg-warn";
  return (
    <article
      className={cn(
        "row items-start gap-3.5 rounded-md px-3 py-3.5 text-sm",
        entry.expired && "opacity-60",
      )}
    >
      <span className={cn("dot mt-[7px]", dot)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="leading-normal">{entry.text}</p>
        <Origin
          workspaceId={workspaceId}
          entry={entry}
          author={author}
          date={date(entry.updatedAt)}
        />
        <small className="t3 mt-1 block text-xs">{hints.join(" · ")}</small>
        <Actions
          entry={entry}
          save={save}
          forget={forget}
          onEdit={() => setEditing(true)}
        />
        {save.error || forget.error ? (
          <p role="alert" className="mt-1 text-xs text-danger">
            {errorText(save.error ?? forget.error)}
          </p>
        ) : null}
      </div>
      <span className="chip">{t(`memory.types.${entry.type}`)}</span>
    </article>
  );
}
