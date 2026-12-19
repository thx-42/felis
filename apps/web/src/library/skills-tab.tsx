import type { SkillListItem, SkillRevision } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { SkillDetail } from "./skill-detail.tsx";
import { SkillEditor } from "./skill-editor.tsx";
import { dateLabel } from "./skill-format.ts";
import {
  useDeleteSkill,
  useRestoreSkill,
  useSkill,
  useSkillHistory,
  useSkillList,
} from "./skill-queries.ts";

function matching(
  skills: readonly SkillListItem[],
  query: string,
): SkillListItem[] {
  const wanted = query.trim().toLocaleLowerCase();
  if (wanted === "") return [...skills];
  return skills.filter((skill) =>
    `${skill.name} ${skill.description}`.toLocaleLowerCase().includes(wanted),
  );
}

function Centered({
  children,
  danger = false,
}: {
  children: string;
  danger?: boolean;
}) {
  return (
    <div className="flex flex-1 items-center justify-center p-6 text-center text-sm">
      <p
        role={danger ? "alert" : undefined}
        className={danger ? "text-danger" : "t2"}
      >
        {children}
      </p>
    </div>
  );
}

function SkillRow({
  skill,
  current,
  onOpen,
}: {
  skill: SkillListItem;
  current: boolean;
  onOpen: (name: string) => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  const author = skill.meta.createdBy ?? skill.meta.updatedBy;
  return (
    <li>
      <button
        type="button"
        aria-current={current ? "page" : undefined}
        onClick={() => onOpen(skill.name)}
        className={cn(
          "row block w-full px-3 py-2.5 text-left",
          current && "on",
        )}
      >
        <span className="flex items-center gap-2">
          <span
            className={cn(
              "mono flex-1 text-[13px]",
              current ? "font-medium" : "font-normal",
            )}
          >
            {skill.name}
          </span>
          <span className="t3 num text-xs">
            {t("library.skills.uses", { count: skill.meta.uses })}
          </span>
        </span>
        <span className="t3 mt-0.5 block truncate text-[12.5px]">
          {skill.description}
        </span>
        <span className="t3 block truncate text-xs">
          {author === null
            ? t("library.skills.unknownAuthor")
            : t("library.skills.by", { name: author.name })}
          {skill.meta.updatedAt === null
            ? null
            : ` · ${t("library.skills.modified", {
                date: dateLabel(skill.meta.updatedAt, i18n.language),
              })}`}
        </span>
      </button>
    </li>
  );
}

function SkillShelf({
  skills,
  error,
  query,
  current,
  onSearch,
  onOpen,
  onNew,
}: {
  skills: readonly SkillListItem[] | undefined;
  error: unknown;
  query: string;
  current: string | undefined;
  onSearch: (value: string) => void;
  onOpen: (name: string) => void;
  onNew: () => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const rows = matching(skills ?? [], query);
  return (
    <nav
      aria-label={t("library.skills.listLabel")}
      className="flex max-h-[45vh] w-full flex-none flex-col gap-3 overflow-y-auto border-b border-line bg-(--sidebar) px-3 py-4 md:max-h-none md:w-[300px] md:border-r md:border-b-0"
    >
      <div className="relative">
        <span className="t3 pointer-events-none absolute top-[11px] left-[11px] flex">
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4-4" />
          </svg>
        </span>
        <input
          type="search"
          className="input h-9 pl-[34px]"
          aria-label={t("library.skills.searchLabel")}
          placeholder={t("library.skills.searchPlaceholder")}
          value={query}
          onChange={(event) => onSearch(event.target.value)}
        />
      </div>
      <Button className="w-full" onClick={onNew}>
        {t("library.skills.new")}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {errorText(error)}
        </p>
      ) : null}
      {skills === undefined ? (
        <p className="t3 text-xs">{t("common:loading")}</p>
      ) : skills.length === 0 ? (
        <p className="t3 text-xs">{t("library.skills.empty")}</p>
      ) : rows.length === 0 ? (
        <p className="t3 text-xs">{t("library.skills.searchEmpty")}</p>
      ) : (
        <ul className="flex flex-col gap-px">
          {rows.map((skill) => (
            <SkillRow
              key={skill.name}
              skill={skill}
              current={skill.name === current}
              onOpen={onOpen}
            />
          ))}
        </ul>
      )}
    </nav>
  );
}

function SkillCentre({
  item,
  loading,
  detail,
  history,
  error,
  restoring,
  onEdit,
  onDelete,
  onRestore,
}: {
  item: SkillListItem | undefined;
  loading: boolean;
  detail: ReturnType<typeof useSkill>;
  history: ReturnType<typeof useSkillHistory>;
  error: unknown;
  restoring: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onRestore: (revision: SkillRevision) => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  if (item === undefined) {
    return (
      <Centered>
        {loading ? t("common:loading") : t("library.skills.pick")}
      </Centered>
    );
  }
  if (detail.isError) {
    return <Centered danger>{errorText(detail.error)}</Centered>;
  }
  if (detail.data === undefined) {
    return <Centered>{t("common:loading")}</Centered>;
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {error ? (
        <p role="alert" className="px-10 pt-4 text-sm text-danger">
          {errorText(error)}
        </p>
      ) : null}
      <SkillDetail
        skill={detail.data}
        meta={item.meta}
        history={history.data}
        restoring={restoring}
        onEdit={onEdit}
        onDelete={onDelete}
        onRestore={onRestore}
      />
    </div>
  );
}

/** The Skills tab: the list on the left, the open skill on the right. */
export function SkillsTab({
  workspaceId,
  skill,
}: {
  workspaceId: string;
  skill: string | undefined;
}) {
  const { t } = useTranslation("rooms");
  const navigate = useNavigate();
  const list = useSkillList(workspaceId);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ name: string | null } | null>(null);
  const open = editing === null ? (skill ?? null) : null;
  const detail = useSkill(workspaceId, open);
  const history = useSkillHistory(workspaceId, open);
  const remove = useDeleteSkill(workspaceId);
  const restore = useRestoreSkill(workspaceId, open ?? "");
  const go = (name: string | undefined) => {
    setEditing(null);
    void navigate({
      to: "/w/$workspaceId/library",
      params: { workspaceId },
      search:
        name === undefined ? { tab: "skills" } : { tab: "skills", skill: name },
    });
  };
  const destroy = async (name: string) => {
    if (!window.confirm(t("library.skills.deleteConfirm", { name }))) return;
    try {
      await remove.mutateAsync(name);
      go(undefined);
    } catch {
      // The mutation's error is shown beside the skill.
    }
  };
  const item = list.data?.find((entry) => entry.name === open);
  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <SkillShelf
        skills={list.data}
        error={list.error}
        query={query}
        current={open ?? undefined}
        onSearch={setQuery}
        onOpen={go}
        onNew={() => setEditing({ name: null })}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {editing === null ? (
          <SkillCentre
            item={item}
            loading={list.isPending}
            detail={detail}
            history={history}
            error={remove.error ?? restore.error}
            restoring={restore.isPending}
            onEdit={() => {
              if (open !== null) setEditing({ name: open });
            }}
            onDelete={() => {
              if (open !== null) void destroy(open);
            }}
            onRestore={(revision) => restore.mutate(revision.id)}
          />
        ) : (
          <div className="overflow-y-auto p-6">
            <SkillEditor
              key={editing.name ?? "new"}
              workspaceId={workspaceId}
              name={editing.name}
              onClose={(saved) => {
                setEditing(null);
                if (saved === null) go(undefined);
                else if (saved !== undefined) go(saved);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
