import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { i18n } from "../i18n/i18n.ts";
import { ApiError } from "../lib/api.ts";
import { startRecovery } from "./actions.ts";
import { AuthLayout } from "./auth-layout.tsx";
import { InvalidLink } from "./invalid-link.tsx";
import { finishWithPassword } from "./password-actions.ts";
import { checkNewPassword, NewPasswordFields } from "./password-fields.tsx";

function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return i18n.t("auth:errors.generic");
}

function RecoveryForm({ token }: { token: string }) {
  const { t } = useTranslation("auth");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invalid = checkNewPassword(password, confirmation);
    if (invalid !== undefined) return setError(invalid);
    setBusy(true);
    setError(undefined);
    try {
      const { context } = await startRecovery(token);
      await finishWithPassword(context, password);
      window.location.assign("/");
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="m-form">
      <NewPasswordFields
        idPrefix="recovery"
        password={password}
        confirmation={confirmation}
        onPassword={setPassword}
        onConfirmation={setConfirmation}
      />
      <p className="t3 text-xs">{t("recovery.passwordHint")}</p>
      {error === undefined ? null : (
        <p role="alert" className="m-error">
          {error}
        </p>
      )}
      <button type="submit" className="m-bt m-go" disabled={busy}>
        {busy ? t("recovery.busy") : t("recovery.savePassword")}
      </button>
    </form>
  );
}

export function RecoveryPage({ token }: { token: string | null }) {
  const { t } = useTranslation("auth");
  if (token === null) return <InvalidLink purpose="recovery" />;
  return (
    <AuthLayout
      hue={20}
      title={t("recovery.title")}
      subtitle={t("recovery.intro")}
    >
      <RecoveryForm token={token} />
    </AuthLayout>
  );
}
