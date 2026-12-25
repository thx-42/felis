import { mcpServerNameSchema, type RegistryDraft } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Input } from "../../ui/input.tsx";
import { Select } from "../../ui/select.tsx";
import { AuthFields } from "./custom-auth.tsx";
import type { CustomFormState } from "./custom-form.ts";

const labelClass = "field label";
const textClass = "textarea mono text-sm";

export type Change = (change: Partial<CustomFormState>) => void;

export function NameTypeFields({
  form,
  name,
  change,
}: {
  form: CustomFormState;
  name: string;
  change: Change;
}) {
  const { t } = useTranslation("mcp");
  const valid = mcpServerNameSchema.safeParse(name).success;
  return (
    <div className="grid gap-[13px] sm:grid-cols-2">
      <label htmlFor="mcp-custom-title" className={labelClass}>
        {t("custom.name")}
        <Input
          id="mcp-custom-title"
          value={form.title}
          maxLength={80}
          onChange={(event) => change({ title: event.target.value })}
          placeholder={t("custom.namePlaceholder")}
          className="font-normal"
        />
        {form.title.trim() === "" ? null : (
          <span
            className={
              valid
                ? "text-xs font-normal text-ink-3"
                : "text-xs font-normal text-danger"
            }
          >
            {valid ? t("custom.nameHint", { name }) : t("custom.nameProblem")}
          </span>
        )}
      </label>
      <div className={labelClass}>
        {t("custom.type")}
        <Select
          label={t("custom.type")}
          value={form.kind}
          options={(["remote", "local"] as const).map((kind) => ({
            id: kind,
            label: t(`custom.${kind}`),
          }))}
          onChange={(id) =>
            change({ kind: id === "local" ? "local" : "remote" })
          }
        />
      </div>
    </div>
  );
}

export function RemoteFields({
  form,
  change,
}: {
  form: CustomFormState;
  change: Change;
}) {
  const { t } = useTranslation("mcp");
  return (
    <div className="grid items-start gap-[13px] lg:grid-cols-2">
      <label htmlFor="mcp-custom-url" className={labelClass}>
        {t("custom.url")}
        <Input
          id="mcp-custom-url"
          type="url"
          value={form.url}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => change({ url: event.target.value })}
          placeholder={t("custom.urlPlaceholder")}
          className="font-normal"
        />
      </label>
      <AuthFields form={form} change={change} />
    </div>
  );
}

export function LocalFields({
  form,
  change,
}: {
  form: CustomFormState;
  change: Change;
}) {
  const { t } = useTranslation("mcp");
  return (
    <div className="grid items-start gap-[13px] lg:grid-cols-2">
      <label htmlFor="mcp-custom-command" className={labelClass}>
        {t("custom.command")}
        <Input
          id="mcp-custom-command"
          value={form.command}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => change({ command: event.target.value })}
          className="font-normal"
        />
      </label>
      <label htmlFor="mcp-custom-args" className={labelClass}>
        {t("custom.args")}
        <Input
          id="mcp-custom-args"
          value={form.args}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => change({ args: event.target.value })}
          className="font-normal"
        />
        <span className="text-xs font-normal text-ink-3">
          {t("custom.argsHelp")}
        </span>
      </label>
      <label htmlFor="mcp-custom-env" className={labelClass}>
        {t("custom.env")}
        <textarea
          id="mcp-custom-env"
          rows={4}
          value={form.env}
          spellCheck={false}
          onChange={(event) => change({ env: event.target.value })}
          placeholder={t("custom.envPlaceholder")}
          className={textClass}
        />
        <span className="text-xs font-normal text-ink-3">
          {t("custom.envHelp")}
        </span>
      </label>
      <p className="m-none">{t("custom.computer")}</p>
    </div>
  );
}

export function DraftFields({
  draft,
  values,
  change,
}: {
  draft: RegistryDraft;
  values: Record<string, string>;
  change: (key: string, value: string) => void;
}) {
  const { t } = useTranslation("mcp");
  return (
    <div className="grid items-start gap-[13px] sm:grid-cols-2">
      {draft.fields.map((field) => (
        <label
          key={field.key}
          htmlFor={`mcp-field-${field.key}`}
          className={labelClass}
        >
          {field.key}
          {field.required ? ` · ${t("custom.required")}` : ""}
          <Input
            id={`mcp-field-${field.key}`}
            type={field.secret ? "password" : "text"}
            value={values[field.key] ?? ""}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => change(field.key, event.target.value)}
            className="font-normal"
          />
          <span className="text-xs font-normal text-ink-3">
            {field.description}
          </span>
        </label>
      ))}
    </div>
  );
}
