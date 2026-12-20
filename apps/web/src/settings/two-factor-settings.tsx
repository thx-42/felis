import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { renderSVG } from "uqr";
import { authClient } from "../auth/client.ts";
import { PasswordInput } from "../auth/password-fields.tsx";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { errorText } from "./errors.ts";
import { Badge, CardFoot, CardTop, SetCard } from "./kit.tsx";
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
    <form onSubmit={submit} className="flex flex-col gap-3 text-sm">
      <p>{t("twoFactor.enroll.stepScan")}</p>
      <img
        src={qrDataUrl(enrollment.totpURI)}
        alt={t("twoFactor.enroll.qrAlt")}
        className="size-44 self-center rounded-sm bg-white p-2"
      />
      <p className="t3 text-xs">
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
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy || code.trim() === ""}>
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
    <form onSubmit={submit} className="flex flex-col gap-2">
      <PasswordInput
        id={`totp-${action}-password`}
        label={t("twoFactor.gate.password")}
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
      />
      {error === undefined ? null : (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <Button
        type="submit"
        variant="secondary"
        disabled={busy || password === ""}
      >
        {label}
      </Button>
    </form>
  );
}

export function TwoFactorSettings({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation("settings");
  const queryClient = useQueryClient();
  const [enrollment, setEnrollment] = useState<Enrollment>();
  const refresh = () => {
    setEnrollment(undefined);
    void queryClient.invalidateQueries({ queryKey: securityStateKey });
  };

  return (
    <SetCard
      tint={enabled ? "var(--ok)" : undefined}
      className="sm:col-span-2 xl:col-span-2"
    >
      <CardTop
        face={
          <Badge color={enabled ? "var(--ok)" : "var(--ink-3)"} size={40}>
            2FA
          </Badge>
        }
        title={t("twoFactor.title")}
      />
      <div className="relative flex flex-col gap-3">
        {enabled ? (
          <PasswordGate
            action="disable"
            label={t("twoFactor.disable")}
            onPassed={refresh}
          />
        ) : null}
        {!enabled && enrollment === undefined ? (
          <PasswordGate
            action="enable"
            label={t("twoFactor.enable")}
            onPassed={setEnrollment}
          />
        ) : null}
        {enrollment === undefined ? null : (
          <Enroll enrollment={enrollment} onDone={refresh} />
        )}
      </div>
      <CardFoot>
        <i className={cn("dot", !enabled && "off")} />
        <span>{t(enabled ? "twoFactor.enabled" : "twoFactor.disabled")}</span>
      </CardFoot>
    </SetCard>
  );
}
