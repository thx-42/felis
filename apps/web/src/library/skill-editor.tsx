import { type Skill, saveSkillSchema, skillNameSchema } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { i18n } from "../i18n/i18n.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { MarkdownEditor } from "./markdown-editor.tsx";
import { NoteMarkdown } from "./note-markdown.tsx";
import { SkillAssistant } from "./skill-assistant.tsx";
import { useDeleteSkill, useSaveSkill, useSkill } from "./skill-queries.ts";

const labelClass = "label flex flex-col gap-1";

type Draft = { name: string; description: string; body: string };

/** The name's rule, shown under the field once something is typed. */
export function skillNameProblem(name: string): string | undefined {
  if (name === "") return undefined;
  return skillNameSchema.safeParse(name).success
    ? undefined
    : i18n.t("rooms:library.skills.editor.nameHint");
}

export type SkillEditorFormProps = {
  creating: boolean;
  draft: Draft;
  error: string | undefined;
  busy: boolean;
  onChange: (change: Partial<Draft>) => void;
  onSave: () => void;
  onCancel: () => void;
  onDelete: (() => void) | undefined;
};

function SkillFields({
  creating,
  draft,
  onChange,
}: {
  creating: boolean;
  draft: Draft;
  onChange: (change: Partial<Draft>) => void;
}) {
  const { t } = useTranslation("rooms");
  const problem = creating ? skillNameProblem(draft.name) : undefined;
  return (
    <>
      {creating ? (
        <label htmlFor="skill-name" className={labelClass}>
          {t("library.skills.editor.name")}
          <Input
            id="skill-name"
            value={draft.name}
            onChange={(event) => onChange({ name: event.target.value })}
            maxLength={64}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            placeholder={t("library.skills.editor.namePlaceholder")}
            className="mono font-normal"
          />
          {problem === undefined ? null : (
            <span className="text-xs font-normal text-danger">{problem}</span>
          )}
        </label>
      ) : null}
      <label htmlFor="skill-description" className={labelClass}>
        {t("library.skills.editor.description")}
        <Input
          id="skill-description"
          value={draft.description}
          onChange={(event) => onChange({ description: event.target.value })}
          maxLength={1024}
          placeholder={t("library.skills.editor.descriptionPlaceholder")}
          className="font-normal"
        />
      </label>
      <div className={labelClass}>
        {t("library.skills.editor.body")}
        <div className="flex flex-col font-normal">
          <MarkdownEditor
            label={t("library.skills.editor.body")}
            value={draft.body}
            onChange={(body) => onChange({ body })}
            maxLength={50000}
            placeholder={t("library.skills.editor.bodyPlaceholder")}
            preview={(body) => (
              <NoteMarkdown
                body={body}
                links={[]}
                onOpen={() => {}}
                onCreate={() => {}}
              />
            )}
          />
        </div>
      </div>
    </>
  );
}

/** The skill's fields, independent of where their values come from. */
export function SkillEditorForm({
  creating,
  draft,
  error,
  busy,
  onChange,
  onSave,
  onCancel,
  onDelete,
}: SkillEditorFormProps) {
  const { t } = useTranslation("rooms");
  const ready =
    draft.description.trim() !== "" &&
    (!creating || skillNameSchema.safeParse(draft.name).success);
  return (
    <section className="flex flex-col gap-4 mx-auto w-full max-w-[720px]">
      <h3 className="h2">
        {creating
          ? t("library.skills.editor.new")
          : t("library.skills.editor.edit", { name: draft.name })}
      </h3>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          onSave();
        }}
      >
        <SkillFields creating={creating} draft={draft} onChange={onChange} />
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="accent" disabled={busy || !ready}>
            {busy
              ? t("library.skills.editor.saving")
              : t("library.skills.editor.save")}
          </Button>
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            {t("library.skills.editor.cancel")}
          </Button>
          {onDelete === undefined ? null : (
            <Button
              variant="ghost"
              className="ml-auto"
              onClick={onDelete}
              disabled={busy}
            >
              {t("library.skills.editor.delete")}
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}

function initialDraft(name: string | null, skill: Skill | undefined): Draft {
  return {
    name: name ?? "",
    description: skill?.description ?? "",
    body: skill?.body ?? "",
  };
}

function SkillEditorFields({
  workspaceId,
  name,
  skill,
  onClose,
}: {
  workspaceId: string;
  name: string | null;
  skill: Skill | undefined;
  onClose: (savedName?: string | null) => void;
}) {
  const { t } = useTranslation("rooms");
  const [draft, setDraft] = useState<Draft>(() => initialDraft(name, skill));
  // The version edited, whatever is reloaded since.
  const [opened] = useState(skill);
  const [error, setError] = useState<string>();
  const save = useSaveSkill(workspaceId);
  const remove = useDeleteSkill(workspaceId);

  const submit = async () => {
    setError(undefined);
    const body = saveSkillSchema.safeParse({
      description: draft.description,
      body: draft.body,
      ...(name === null && { create: true }),
      ...(opened && {
        before: { description: opened.description, body: opened.body },
      }),
    });
    const skillName = name ?? draft.name;
    if (!body.success || !skillNameSchema.safeParse(skillName).success) {
      setError(t("library.skills.editor.invalid"));
      return;
    }
    try {
      await save.mutateAsync({ name: skillName, ...body.data });
      onClose(skillName);
    } catch (failure) {
      setError(errorText(failure));
    }
  };

  const destroy = async () => {
    if (name === null) return;
    if (!window.confirm(t("library.skills.editor.deleteConfirm", { name })))
      return;
    setError(undefined);
    try {
      await remove.mutateAsync(name);
      onClose(null);
    } catch (failure) {
      setError(errorText(failure));
    }
  };

  return (
    <>
      {name === null && !draft.name && !draft.body && !draft.description ? (
        <SkillAssistant workspaceId={workspaceId} />
      ) : null}
      <div className="peer-open:hidden">
        <SkillEditorForm
          creating={name === null}
          draft={draft}
          error={error}
          busy={save.isPending || remove.isPending}
          onChange={(change) =>
            setDraft((current) => ({ ...current, ...change }))
          }
          onSave={() => void submit()}
          onCancel={() => onClose()}
          onDelete={name === null ? undefined : () => void destroy()}
        />
      </div>
    </>
  );
}

/** The skill being created or edited: fields, then saved in place. */
export function SkillEditor({
  workspaceId,
  name,
  onClose,
}: {
  workspaceId: string;
  name: string | null;
  onClose: (savedName?: string | null) => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const skill = useSkill(workspaceId, name);
  if (name !== null && skill.isPending) {
    return <p className="t3 text-sm">{t("common:loading")}</p>;
  }
  if (name !== null && skill.isError) {
    return (
      <p role="alert" className="text-sm text-danger">
        {errorText(skill.error)}
      </p>
    );
  }
  return (
    <SkillEditorFields
      key={name ?? "new"}
      workspaceId={workspaceId}
      name={name}
      skill={name === null ? undefined : skill.data}
      onClose={onClose}
    />
  );
}
