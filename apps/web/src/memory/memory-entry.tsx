import type { MemoryView, SaveMemory, SidebarMember } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { IconTile, Pill } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { Row, RowButton } from "../kit/row.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { MemoryForm } from "./memory-form.tsx";
import { memoryTarget, useForgetMemory, useSaveMemory } from "./queries.ts";

/** The same memory, pinned the other way. */
function flipped(entry: MemoryView): SaveMemory {
  const { ownerMemberId, type, confidence, text, expiresAt, pinned } = entry;
  return { ownerMemberId, type, confidence, text, expiresAt, pinned: !pinned };
}

/** How sure it is; what a person said or wrote is taken as sure. */
function Certainty({ entry }: { entry: MemoryView }) {
  const { t } = useTranslation("rooms");
  const level =
    entry.type === "inferred" ? (entry.confidence ?? "likely") : "sure";
  return (
    <Pill tone={level === "sure" ? "good" : "ask"}>
      {t(`memory.confidences.${level}`)}
    </Pill>
  );
}

/** Where it came from and who wrote it. */
function Origin({
  workspaceId,
  entry,
  members,
}: {
  workspaceId: string;
  entry: MemoryView;
  members: readonly SidebarMember[];
}) {
  const { t } = useTranslation("rooms");
  const author = members.find((member) => member.id === entry.authorMemberId);
  return (
    <>
      <Row
        title={t("memory.from")}
        aside={
          entry.sourceThreadId ? (
            <Link
              className="text-accent no-underline"
              to="/w/$workspaceId/t/$threadId"
              params={{ workspaceId, threadId: entry.sourceThreadId }}
            >
              {t("memory.source")}
            </Link>
          ) : (
            <span className="m-val">{t("memory.manual")}</span>
          )
        }
      />
      {author ? (
        <Row
          title={t("memory.by")}
          aside={
            <span className="m-val flex items-center gap-2">
              <MemberAvatar member={author} size={20} />
              {author.displayName}
            </span>
          }
        />
      ) : null}
    </>
  );
}

/** What can be done with an open memory. */
function Controls({
  entry,
  target,
  onEdit,
}: {
  entry: MemoryView;
  target: ReturnType<typeof memoryTarget>;
  onEdit: () => void;
}) {
  const { t } = useTranslation("rooms");
  const save = useSaveMemory(target);
  const forget = useForgetMemory(target);
  const error = save.error ?? forget.error;
  return (
    <>
      <Row
        title={t("memory.pin")}
        text={t("memory.pinHint")}
        aside={
          <Switch
            label={t("memory.pin")}
            checked={entry.pinned}
            disabled={save.isPending}
            onChange={() => save.mutate({ id: entry.id, data: flipped(entry) })}
          />
        }
      />
      <Row
        title={t("memory.untrue")}
        aside={
          <>
            <Button variant="secondary" size="sm" onClick={onEdit}>
              {t("memory.edit")}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={forget.isPending}
              onClick={() =>
                window.confirm(t("memory.forgetConfirm")) &&
                forget.mutate(entry.id)
              }
            >
              {t("memory.forget")}
            </Button>
          </>
        }
      />
      {error ? (
        <p role="alert" className="pb-2 text-sm text-danger">
          {errorText(error)}
        </p>
      ) : null}
    </>
  );
}

/** One memory: what it says, then, once open, its origin and what to do with it. */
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
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(i18n.language, {
      day: "numeric",
      month: "short",
    });
  if (editing)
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
  const facts = [
    t(`memory.types.${entry.type}`),
    date(entry.updatedAt),
    entry.injected ? null : t("memory.notInjected"),
    entry.expiresAt
      ? t(entry.expired ? "memory.expired" : "memory.expiresOn", {
          date: date(entry.expiresAt),
        })
      : null,
  ];
  return (
    <article
      className={cn("m-itm", open && "m-op", entry.expired && "opacity-60")}
    >
      <RowButton
        expanded={open}
        chevron={false}
        lead={entry.pinned ? <IconTile name="tack" /> : undefined}
        title={entry.text}
        text={facts.filter(Boolean).join(", ")}
        aside={<Certainty entry={entry} />}
        onClick={() => setOpen(!open)}
      />
      {open ? (
        <div className="m-sbr">
          <Origin workspaceId={workspaceId} entry={entry} members={members} />
          <Controls
            entry={entry}
            target={target}
            onEdit={() => setEditing(true)}
          />
        </div>
      ) : null}
    </article>
  );
}
