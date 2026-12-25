import { useTranslation } from "react-i18next";
import { Input } from "../../ui/input.tsx";
import { Select } from "../../ui/select.tsx";
import type { CustomFormState } from "./custom-form.ts";

const labelClass = "field label";

type Change = (change: Partial<CustomFormState>) => void;

const auths = ["none", "oauth", "header"] as const;

function OAuthFields({
  form,
  change,
}: {
  form: CustomFormState;
  change: Change;
}) {
  const { t } = useTranslation("mcp");
  const callback = `${window.location.origin}/api/mcp/oauth/callback`;
  return (
    <div className="grid gap-[13px] sm:grid-cols-2">
      <label htmlFor="mcp-custom-client-id" className={labelClass}>
        {t("custom.auth.clientId")}
        <Input
          id="mcp-custom-client-id"
          value={form.clientId}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => change({ clientId: event.target.value })}
          className="font-normal"
        />
      </label>
      <label htmlFor="mcp-custom-client-secret" className={labelClass}>
        {t("custom.auth.clientSecret")}
        <Input
          id="mcp-custom-client-secret"
          type="password"
          value={form.clientSecret}
          autoComplete="off"
          onChange={(event) => change({ clientSecret: event.target.value })}
          className="font-normal"
        />
      </label>
      <p className="text-sm text-ink-3 sm:col-span-2">
        {t("custom.auth.oauthHelp")}
      </p>
      <p className="mono text-xs break-all text-ink-3 sm:col-span-2">
        {t("custom.auth.callback")} {callback}
      </p>
    </div>
  );
}

function HeaderFields({
  form,
  change,
}: {
  form: CustomFormState;
  change: Change;
}) {
  const { t } = useTranslation("mcp");
  return (
    <div className="grid gap-[13px] sm:grid-cols-2">
      <label htmlFor="mcp-custom-header-name" className={labelClass}>
        {t("custom.auth.headerName")}
        <Input
          id="mcp-custom-header-name"
          value={form.headerName}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => change({ headerName: event.target.value })}
          className="font-normal"
        />
      </label>
      <label htmlFor="mcp-custom-header-value" className={labelClass}>
        {t("custom.auth.headerValue")}
        <Input
          id="mcp-custom-header-value"
          // A typed value is a secret; a vault reference may be read.
          type={form.headerValue.startsWith("{") ? "text" : "password"}
          value={form.headerValue}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => change({ headerValue: event.target.value })}
          placeholder={t("custom.auth.headerPlaceholder")}
          className="font-normal"
        />
      </label>
      <p className="text-sm text-ink-3 sm:col-span-2">
        {t("custom.auth.headerHelp")}
      </p>
    </div>
  );
}

/** The authentication choice, and the fields each choice opens. */
export function AuthFields({
  form,
  change,
}: {
  form: CustomFormState;
  change: Change;
}) {
  const { t } = useTranslation("mcp");
  if (form.kind !== "remote") return null;
  return (
    <>
      <div className={labelClass}>
        {t("custom.auth.title")}
        <Select
          label={t("custom.auth.title")}
          value={form.auth}
          options={auths.map((auth) => ({
            id: auth,
            label: t(`custom.auth.${auth}`),
          }))}
          onChange={(id) =>
            change({ auth: auths.find((auth) => auth === id) ?? "none" })
          }
        />
      </div>
      {form.auth === "oauth" ? (
        <OAuthFields form={form} change={change} />
      ) : null}
      {form.auth === "header" ? (
        <HeaderFields form={form} change={change} />
      ) : null}
    </>
  );
}
