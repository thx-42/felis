import type { SkillListItem } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AddButton } from "../kit/add-button.tsx";
import { BackButton } from "../kit/back.tsx";
import { Box, IconTile, Pill } from "../kit/bits.tsx";
import { SearchField } from "../kit/controls.tsx";
import { RowButton } from "../kit/row.tsx";
import { errorText } from "../settings/errors.ts";
import { SkillDetail } from "./skill-detail.tsx";
import { SkillEditor } from "./skill-editor.tsx";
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

/** Every skill: its name, what it is for and how often it served. */
function SkillShelf({
  skills,
  error,
  query,
  onSearch,
  onOpen,
  onNew,
}: {
  skills: readonly SkillListItem[] | undefined;
  error: unknown;
  query: string;
  onSearch: (value: string) => void;
  onOpen: (name: string) => void;
  onNew: () => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const rows = matching(skills ?? [], query);
  return (
    <>
      <div className="m-flx">
        <div className="m-gr">
          <SearchField
            placeholder={t("library.skills.searchPlaceholder")}
            value={query}
            onChange={onSearch}
          />
        </div>
        <AddButton label={t("library.skills.new")} onClick={onNew} />
      </div>
      {error ? (
        <p role="alert" className="text-danger">
          {errorText(error)}
        </p>
      ) : rows.length ? (
        <Box>
          {rows.map((skill) => (
            <RowButton
              key={skill.name}
              lead={<IconTile name="note" />}
              title={skill.name}
              text={skill.description}
              aside={
                <Pill>
                  {t("library.skills.uses", { count: skill.meta.uses })}
                </Pill>
              }
              onClick={() => onOpen(skill.name)}
            />
          ))}
        </Box>
      ) : (
        <p className="m-emp">
          {skills === undefined
            ? t("common:loading")
            : t(
                skills.length
                  ? "library.skills.searchEmpty"
                  : "library.skills.empty",
              )}
        </p>
      )}
    </>
  );
}

/** One skill, read from the list and from its own file. */
function OpenSkill({
  workspaceId,
  name,
  onEdit,
  onGone,
}: {
  workspaceId: string;
  name: string;
  onEdit: () => void;
  onGone: () => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const list = useSkillList(workspaceId);
  const detail = useSkill(workspaceId, name);
  const history = useSkillHistory(workspaceId, name);
  const remove = useDeleteSkill(workspaceId);
  const restore = useRestoreSkill(workspaceId, name);
  const item = list.data?.find((entry) => entry.name === name);
  const error =
    list.error ?? detail.error ?? remove.error ?? restore.error ?? null;
  const destroy = () => {
    if (window.confirm(t("library.skills.deleteConfirm", { name })))
      remove.mutate(name, { onSuccess: onGone });
  };
  return (
    <>
      {error ? (
        <p role="alert" className="text-danger">
          {errorText(error)}
        </p>
      ) : null}
      {item && detail.data ? (
        <SkillDetail
          skill={detail.data}
          meta={item.meta}
          history={history.data}
          restoring={restore.isPending}
          onEdit={onEdit}
          onDelete={destroy}
          onRestore={(revision) => restore.mutate(revision.id)}
        />
      ) : error ? null : (
        <p className="m-emp">
          {t(list.data && !item ? "library.skills.pick" : "common:loading")}
        </p>
      )}
    </>
  );
}

/** The Skills tab: the list, then the one opened or being written. */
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
  const go = (name: string | undefined) => {
    setEditing(null);
    void navigate({
      to: "/w/$workspaceId/library",
      params: { workspaceId },
      search:
        name === undefined ? { tab: "skills" } : { tab: "skills", skill: name },
    });
  };
  if (editing)
    return (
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
    );
  if (skill === undefined)
    return (
      <SkillShelf
        skills={list.data}
        error={list.error}
        query={query}
        onSearch={setQuery}
        onOpen={go}
        onNew={() => setEditing({ name: null })}
      />
    );
  return (
    <>
      <BackButton onClick={() => go(undefined)}>
        {t("library.tabs.skills")}
      </BackButton>
      <OpenSkill
        workspaceId={workspaceId}
        name={skill}
        onEdit={() => setEditing({ name: skill })}
        onGone={() => go(undefined)}
      />
    </>
  );
}
