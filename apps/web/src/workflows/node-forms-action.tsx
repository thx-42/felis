import type { JSX } from "react";
import { useTranslation } from "react-i18next";
import {
  type Choice,
  type ConfigOf,
  type FocusBinding,
  NumberField,
  SelectField,
  TextAreaField,
  TextField,
} from "./node-forms-fields.tsx";

const httpMethods = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
type HttpMethod = ConfigOf<"http">["method"];

const methodChoices: readonly Choice[] = httpMethods.map((method) => ({
  value: method,
  label: method,
}));

function asMethod(value: string): HttpMethod {
  return httpMethods.find((method) => method === value) ?? "GET";
}

export function BashForm({
  config,
  onChange,
  register,
}: {
  config: ConfigOf<"bash">;
  onChange: (config: ConfigOf<"bash">) => void;
  register: FocusBinding;
}): JSX.Element {
  const { t } = useTranslation("workflows");
  return (
    <>
      <TextField
        label={t("forms.computer")}
        value={config.computer}
        onChange={(computer) => onChange({ ...config, computer })}
      />
      <TextAreaField
        label={t("forms.script")}
        value={config.script}
        rows={4}
        onFocus={register}
        onChange={(script) => onChange({ ...config, script })}
      />
      <NumberField
        label={t("forms.timeout")}
        value={config.timeoutSeconds}
        min={1}
        max={600}
        onChange={(timeoutSeconds) => onChange({ ...config, timeoutSeconds })}
      />
    </>
  );
}

export function HttpForm({
  config,
  onChange,
  register,
}: {
  config: ConfigOf<"http">;
  onChange: (config: ConfigOf<"http">) => void;
  register: FocusBinding;
}): JSX.Element {
  const { t } = useTranslation("workflows");
  return (
    <>
      <SelectField
        label={t("forms.method")}
        value={config.method}
        options={methodChoices}
        onChange={(method) => onChange({ ...config, method: asMethod(method) })}
      />
      <TextField
        label={t("forms.url")}
        type="url"
        value={config.url}
        maxLength={2000}
        onFocus={register}
        onChange={(url) => onChange({ ...config, url })}
      />
      <TextAreaField
        label={t("forms.body")}
        value={config.body ?? ""}
        rows={4}
        onFocus={register}
        onChange={(body) => onChange({ ...config, body })}
      />
    </>
  );
}

export function McpForm({
  config,
  onChange,
}: {
  config: ConfigOf<"mcp">;
  onChange: (config: ConfigOf<"mcp">) => void;
}): JSX.Element {
  const { t } = useTranslation("workflows");
  return (
    <>
      <TextField
        label={t("forms.server")}
        value={config.server}
        maxLength={128}
        onChange={(server) => onChange({ ...config, server })}
      />
      <TextField
        label={t("forms.tool")}
        value={config.tool}
        maxLength={128}
        onChange={(tool) => onChange({ ...config, tool })}
      />
    </>
  );
}

export function ReadFileForm({
  config,
  onChange,
  register,
}: {
  config: ConfigOf<"read_file">;
  onChange: (config: ConfigOf<"read_file">) => void;
  register: FocusBinding;
}): JSX.Element {
  const { t } = useTranslation("workflows");
  return (
    <>
      <TextField
        label={t("forms.computer")}
        value={config.computer}
        onChange={(computer) => onChange({ ...config, computer })}
      />
      <TextField
        label={t("forms.path")}
        value={config.path}
        maxLength={1000}
        onFocus={register}
        onChange={(path) => onChange({ ...config, path })}
      />
    </>
  );
}
