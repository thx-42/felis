import type { Skill, SkillMeta, SkillRevision } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Box, IconButton } from "../kit/bits.tsx";
import { Row } from "../kit/row.tsx";
import { Button } from "../ui/button.tsx";
import { NoteMarkdown } from "./note-markdown.tsx";
import { dateLabel } from "./skill-format.ts";
import { SkillHistory } from "./skill-history.tsx";

function Authors({ meta, language }: { meta: SkillMeta; language: string }) {
  const { t } = useTranslation("rooms");
  const created =
    meta.createdAt === null
      ? t("library.skills.createdUnknown")
      : t("library.skills.createdBy", {
          name: meta.createdBy?.name ?? t("library.skills.unknownAuthor"),
          date: dateLabel(meta.createdAt, language),
        });
  const updated =
    meta.updatedAt === null
      ? t("library.skills.updatedUnknown")
      : t("library.skills.updatedBy", {
          name: meta.updatedBy?.name ?? t("library.skills.unknownAuthor"),
          date: dateLabel(meta.updatedAt, language),
        });
  return (
    <div className="m-by">
      <p>{created}</p>
      <p>{updated}</p>
    </div>
  );
}

/** How often it served, and to whom. */
function Users({ meta, language }: { meta: SkillMeta; language: string }) {
  const { t } = useTranslation("rooms");
  return (
    <Box title={t("library.skills.usedBy")}>
      <Row
        title={
          meta.uses === 0 || meta.lastUsedAt === null
            ? t("library.skills.usedNever")
            : t("library.skills.usedTimes", {
                count: meta.uses,
                date: dateLabel(meta.lastUsedAt, language),
              })
        }
      />
      {meta.usedBy.map((user) => (
        <Row
          key={user.agentId}
          title={user.name}
          text={dateLabel(user.lastUsedAt, language)}
          aside={
            <span className="m-val">
              {t("library.skills.usesCount", { count: user.uses })}
            </span>
          }
        />
      ))}
    </Box>
  );
}

/** The open skill: its body, who wrote it, who uses it and its history. */
export function SkillDetail({
  skill,
  meta,
  history,
  restoring,
  onEdit,
  onDelete,
  onRestore,
}: {
  skill: Skill;
  meta: SkillMeta;
  history: readonly SkillRevision[] | undefined;
  restoring: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onRestore: (revision: SkillRevision) => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  return (
    <div className="m-lkv">
      <article className="m-md min-w-0">
        <header className="m-flx items-start!">
          <div className="m-gr min-w-0">
            <h1 className="wrap-anywhere">{skill.name}</h1>
            <p className="text-ink-2!">{skill.description}</p>
            <Authors meta={meta} language={i18n.language} />
          </div>
          <Button variant="secondary" size="sm" onClick={onEdit}>
            {t("library.skills.edit")}
          </Button>
          <IconButton
            name="trash"
            label={t("library.skills.delete")}
            onClick={onDelete}
          />
        </header>
        <NoteMarkdown
          body={skill.body}
          links={[]}
          onOpen={() => undefined}
          onCreate={() => undefined}
        />
      </article>
      <aside aria-label={t("library.skills.usedBy")}>
        <Users meta={meta} language={i18n.language} />
        <SkillHistory
          skillName={skill.name}
          revisions={history}
          restoring={restoring}
          onRestore={onRestore}
        />
      </aside>
    </div>
  );
}
