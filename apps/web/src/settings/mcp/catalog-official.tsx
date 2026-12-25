import type { AddOfficial, Official } from "@felis/shared";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pill } from "../../kit/bits.tsx";
import { Row } from "../../kit/row.tsx";
import { Button } from "../../ui/button.tsx";
import { Input } from "../../ui/input.tsx";
import { ServiceLogo } from "../../ui/service-logo.tsx";
import { errorText } from "../errors.ts";

/** One official server, with its add action. */
export function OfficialCard({
  official,
  onAdd,
}: {
  official: Official;
  onAdd: (official: Official) => void;
}) {
  const { t } = useTranslation("mcp");
  return (
    <Row
      lead={<ServiceLogo name={official.id} title={official.title} />}
      title={official.title}
      text={
        official.id === "google"
          ? t("catalog.googleServices")
          : t(`catalog.effort.${official.needs}`)
      }
      aside={
        official.added ? (
          <Pill tone="good">{t("catalog.added")}</Pill>
        ) : (
          <Button size="sm" onClick={() => onAdd(official)}>
            {t("catalog.add")}
          </Button>
        )
      }
    />
  );
}

type Method = "token" | "client";

function TokenCredential({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("mcp");
  const id = useId();
  return (
    <label htmlFor={id} className="field label">
      {t("catalog.form.token")}
      <Input
        id={id}
        type="password"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function ClientCredentials({
  clientId,
  clientSecret,
  onChange,
}: {
  clientId: string;
  clientSecret: string;
  onChange: (field: "clientId" | "clientSecret", value: string) => void;
}) {
  const { t } = useTranslation("mcp");
  const clientIdField = useId();
  const clientSecretField = useId();
  return (
    <div className="grid gap-[13px] sm:grid-cols-2">
      <label htmlFor={clientIdField} className="field label">
        {t("catalog.form.clientId")}
        <Input
          id={clientIdField}
          value={clientId}
          onChange={(event) => onChange("clientId", event.target.value)}
        />
      </label>
      <label htmlFor={clientSecretField} className="field label">
        {t("catalog.form.clientSecret")}
        <Input
          id={clientSecretField}
          type="password"
          value={clientSecret}
          onChange={(event) => onChange("clientSecret", event.target.value)}
        />
      </label>
    </div>
  );
}

function MethodPicker({
  officialId,
  method,
  onChange,
}: {
  officialId: string;
  method: Method;
  onChange: (method: Method) => void;
}) {
  const { t } = useTranslation("mcp");
  return (
    <div className="flex flex-wrap gap-[13px]">
      {(["token", "client"] as const).map((value) => (
        <label key={value} className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name={`method-${officialId}`}
            checked={method === value}
            onChange={() => onChange(value)}
          />
          {t(`catalog.form.${value}Method`)}
        </label>
      ))}
    </div>
  );
}

/** Client ID and secret, or a personal token, for one official server. */
export function OfficialForm({
  official,
  busy,
  error,
  onCancel,
  onSubmit,
}: {
  official: Official;
  busy: boolean;
  error: unknown;
  onCancel: () => void;
  onSubmit: (input: AddOfficial) => void;
}) {
  const { t } = useTranslation("mcp");
  // A personal token is the shortest way, when the service takes one.
  const [method, setMethod] = useState<Method>(
    official.needs === "token-or-client" ? "token" : "client",
  );
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [token, setToken] = useState("");
  const byToken = official.needs === "token-or-client" && method === "token";
  const missing = byToken
    ? token.trim() === ""
    : clientId.trim() === "" || clientSecret.trim() === "";
  const submit = () => {
    if (byToken) onSubmit({ token: token.trim() });
    else
      onSubmit({
        clientId: clientId.trim(),
        clientSecret: clientSecret.trim(),
      });
  };
  const setClient = (field: "clientId" | "clientSecret", value: string) =>
    field === "clientId" ? setClientId(value) : setClientSecret(value);
  return (
    <form
      className="m-pan m-form"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <strong>{t("catalog.form.title", { name: official.title })}</strong>
      {official.needs === "token-or-client" ? (
        <MethodPicker
          officialId={official.id}
          method={method}
          onChange={setMethod}
        />
      ) : null}
      {byToken ? (
        <TokenCredential value={token} onChange={setToken} />
      ) : (
        <ClientCredentials
          clientId={clientId}
          clientSecret={clientSecret}
          onChange={setClient}
        />
      )}
      {error ? (
        <p role="alert" className="m-err">
          {errorText(error)}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || missing}>
          {t("catalog.form.submit")}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          {t("catalog.cancel")}
        </Button>
      </div>
    </form>
  );
}
