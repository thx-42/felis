import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { renderSVG } from "uqr";
import { authClient } from "../auth/client.ts";
import { PasswordInput } from "../auth/password-fields.tsx";
import { Switch } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { errorText } from "./errors.ts";
import { authError, securityStateKey } from "./password-security.tsx";

export type Enrollment = { totpURI: string; backupCodes: string[] };

function qrDataUrl(uri: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(renderSVG(uri))}`;
}

export function Enroll({
  enrollment,
  onDone,
}: {
  enrollment: Enrollment;
  onDone: () => void;
}) {
  const { t } = useTranslation("settings");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const secret = new URL(enrollment.totpURI).searchParams.get("secret");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    const result = await authClient.twoFactor.verifyTotp({
      code: code.replace(/\s/g, ""),
    });
    setBusy(false);
    if (result.error) {
      setError(
        authError(result.error, t("twoFactor.enroll.codeRejected")).message,
      );
      return;
    }
    onDone();
  }

  return (
    <form onSubmit={submit} className="m-form">
      <p>{t("twoFactor.enroll.stepScan")}</p>
      <img
        src={qrDataUrl(enrollment.totpURI)}
        alt={t("twoFactor.enroll.qrAlt")}
        className="size-44 self-center rounded-sm bg-white p-2"
      />
      <p className="m-none">
        <Trans
          t={t}
          i18nKey="twoFactor.enroll.secretHint"
          values={{ secret }}
          components={{ code: <code className="break-all font-mono" /> }}
        />
      </p>
      <p>{t("twoFactor.enroll.stepBackup")}</p>
      <ul className="grid grid-cols-2 gap-1 rounded-sm border border-line bg-raised p-2 font-mono text-xs">
        {enrollment.backupCodes.map((backup) => (
          <li key={backup}>{backup}</li>
        ))}
      </ul>
      <div className="field">
        <label htmlFor="totp-confirm" className="label">
          {t("twoFactor.enroll.stepCode")}
        </label>
        <Input
          id="totp-confirm"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          inputMode="numeric"
          autoComplete="one-time-code"
          className="mono"
        />
      </div>
      {error === undefined ? null : (
        <p role="alert" className="m-err">
          {error}
        </p>
      )}
      <Button
        type="submit"
        variant="accent"
        disabled={busy || code.trim() === ""}
      >
        {busy ? t("twoFactor.enroll.verifying") : t("twoFactor.enroll.submit")}
      </Button>
    </form>
  );
}

/** Asks for the password, then turns two-factor on (enroll) or off. */
function PasswordGate({
  action,
  label,
  onPassed,
}: {
  action: "enable" | "disable";
  label: string;
  onPassed: (result: Enrollment | undefined) => void;
}) {
  const { t } = useTranslation("settings");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      if (action === "enable") {
        const result = await authClient.twoFactor.enable({ password });
        if (result.error)
          throw authError(result.error, t("twoFactor.gate.enableFailed"));
        onPassed("totpURI" in result.data ? result.data : undefined);
      } else {
        const result = await authClient.twoFactor.disable({ password });
        if (result.error)
          throw authError(result.error, t("twoFactor.gate.disableFailed"));
        onPassed(undefined);
      }
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="m-form">
      <PasswordInput
        id={`totp-${action}-password`}
        label={t("twoFactor.gate.password")}
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
      />
      {error === undefined ? null : (
        <p role="alert" className="m-err">
          {error}
        </p>
      )}
      <Button type="submit" variant="accent" disabled={busy || password === ""}>
        {label}
      </Button>
    </form>
  );
}

/** The code asked after the password, turned on or off in a sheet. */
export function TwoFactorSettings({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation("settings");
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [enrollment, setEnrollment] = useState<Enrollment>();
  const close = () => {
    setOpen(false);
    setEnrollment(undefined);
  };
  const refresh = () => {
    close();
    void queryClient.invalidateQueries({ queryKey: securityStateKey });
  };
  return (
    <>
      <Row
        title={t("twoFactor.title")}
        text={t(enabled ? "twoFactor.enabled" : "twoFactor.disabled")}
        aside={
          <Switch
            label={t("twoFactor.title")}
            checked={enabled}
            onChange={() => setOpen(true)}
          />
        }
      />
      {open ? (
        <Sheet title={t("twoFactor.title")} onClose={close}>
          {enrollment === undefined ? (
            <PasswordGate
              action={enabled ? "disable" : "enable"}
              label={t(enabled ? "twoFactor.disable" : "twoFactor.enable")}
              onPassed={(result) =>
                enabled || result === undefined
                  ? refresh()
                  : setEnrollment(result)
              }
            />
          ) : (
            <Enroll enrollment={enrollment} onDone={refresh} />
          )}
        </Sheet>
      ) : null}
    </>
  );
}
