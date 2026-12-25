import { handleSchema } from "@felis/shared";
import { type FormEvent, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { i18n } from "../i18n/i18n.ts";
import { ApiError } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { Steps } from "../onboarding/onboarding-layout.tsx";
import type { CropRect } from "../settings/crop.ts";
import { uploadAvatar } from "../settings/upload-avatar.ts";
import { createAccount } from "./actions.ts";
import { AuthLayout } from "./auth-layout.tsx";
import { IdentityFields } from "./identity-fields.tsx";
import { InvalidLink } from "./invalid-link.tsx";
import { finishWithPassword } from "./password-actions.ts";
import { checkNewPassword, NewPasswordFields } from "./password-fields.tsx";

function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return i18n.t("auth:errors.generic");
}

function Welcome({ onStart }: { onStart: () => void }) {
  const { t } = useTranslation("auth");
  const secure = window.isSecureContext;
  return (
    <>
      <div className="m-consent">
        <span className="mono break-all text-sm">{window.location.origin}</span>
        <span className={cn("m-pc2", secure ? "m-g" : "m-q")}>
          {secure ? t("install.welcome.secure") : t("install.welcome.insecure")}
        </span>
      </div>
      {secure ? null : (
        <p role="alert" className="m-warn text-sm">
          <Trans
            ns="auth"
            i18nKey="install.welcome.httpsWarning"
            components={{ code: <code className="mono" /> }}
          />
        </p>
      )}
      <button type="button" className="m-bt m-go" onClick={onStart}>
        {t("install.welcome.start")}
      </button>
    </>
  );
}

/** The account exists: only the photo failed, and it can be added later. */
function PhotoFailed({ error }: { error: string }) {
  const { t } = useTranslation("auth");
  return (
    <>
      <p role="alert" className="m-error">
        {t("install.photoFailed", { error })}
      </p>
      <button
        type="button"
        className="m-bt m-go"
        onClick={() => window.location.assign("/welcome")}
      >
        {t("install.continueWithoutPhoto")}
      </button>
    </>
  );
}

function SubmitRow({
  error,
  busy,
}: {
  error: string | undefined;
  busy: boolean;
}) {
  const { t } = useTranslation("auth");
  return (
    <>
      {error === undefined ? null : (
        <p role="alert" className="m-error">
          {error}
        </p>
      )}
      <button type="submit" className="m-bt m-go" disabled={busy}>
        {busy ? t("install.passwordSubmitBusy") : t("install.passwordSubmit")}
      </button>
    </>
  );
}

function AccountStep({ token }: { token: string }) {
  const { t } = useTranslation("auth");
  const [displayName, setDisplayName] = useState("");
  const [handle, setHandle] = useState("");
  const [photo, setPhoto] = useState<{ file: File; area: CropRect }>();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [created, setCreated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = displayName.trim();
    if (name.length === 0 || name.length > 64) {
      setError(t("install.displayNameError"));
      return;
    }
    if (!handleSchema.safeParse(handle).success) {
      setError(t("install.handleHint"));
      return;
    }
    const invalid = checkNewPassword(password, confirmation);
    if (invalid !== undefined) return setError(invalid);
    setBusy(true);
    setError(undefined);
    try {
      const { context } = await createAccount({
        token,
        handle,
        displayName: name,
      });
      await finishWithPassword(context, password);
      setCreated(true);
      if (photo !== undefined) await uploadAvatar(photo.file, photo.area);
      window.location.assign("/welcome");
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  }

  if (created && error !== undefined) return <PhotoFailed error={error} />;

  return (
    <form onSubmit={submit} className="m-form">
      <IdentityFields
        displayName={displayName}
        handle={handle}
        photo={photo}
        onDisplayName={setDisplayName}
        onHandle={setHandle}
        onPhoto={setPhoto}
      />
      <NewPasswordFields
        idPrefix="install"
        password={password}
        confirmation={confirmation}
        onPassword={setPassword}
        onConfirmation={setConfirmation}
      />
      <SubmitRow error={error} busy={busy} />
    </form>
  );
}

export function InstallPage({ token }: { token: string | null }) {
  const { t } = useTranslation("auth");
  const [step, setStep] = useState<"welcome" | "account">("welcome");
  if (token === null) return <InvalidLink purpose="setup" />;
  return (
    <AuthLayout
      hue={140}
      title={
        step === "welcome" ? t("install.readyTitle") : t("install.accountTitle")
      }
      subtitle={step === "welcome" ? t("install.readyText") : undefined}
    >
      {step === "welcome" ? (
        <Welcome onStart={() => setStep("account")} />
      ) : (
        <>
          <Steps step={1} />
          <AccountStep token={token} />
        </>
      )}
    </AuthLayout>
  );
}
