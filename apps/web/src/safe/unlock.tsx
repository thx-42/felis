import type { SafeState } from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { authMessage } from "../auth/auth-messages.ts";
import { authClient } from "../auth/client.ts";
import { PasswordInput } from "../auth/password-fields.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { ApiError } from "../lib/api.ts";
import { errorText } from "../settings/errors.ts";
import { Enroll, type Enrollment } from "../settings/two-factor-settings.tsx";
import { Input } from "../ui/input.tsx";
import { useUnlock } from "./queries.ts";
import { CodeCells } from "./unlock-parts.tsx";

function Failure({ error }: { error: string | undefined }) {
  if (error === undefined) return null;
  return (
    <p role="alert" className="m-err-text">
      {error}
    </p>
  );
}

/** A wrong password speaks for itself; anything else keeps the generic path. */
function failureText(
  error: unknown,
  invalidPassword: string,
): string | undefined {
  if (error === null || error === undefined) return undefined;
  if (error instanceof ApiError && error.code === "INVALID_PASSWORD") {
    return invalidPassword;
  }
  return errorText(error);
}

/** Step 1: the password, asked again each time. */
function Password({ onPassed }: { onPassed: (password: string) => void }) {
  const { t } = useTranslation("safe");
  const [password, setPassword] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onPassed(password);
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-[13px]">
      <PasswordInput
        id="safe-password"
        label={t("unlock.password")}
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
      />
      <button
        type="submit"
        className="m-bt m-go w-full"
        disabled={password === ""}
      >
        {t("unlock.next")}
      </button>
    </form>
  );
}

/** Step 2: the code of the authenticator app, or a backup code. */
function Code({ password, onBack }: { password: string; onBack: () => void }) {
  const { t } = useTranslation("safe");
  const unlock = useUnlock();
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    unlock.mutate({ code, backup, password });
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-[13px]">
      <p className="m-guard">
        {t(backup ? "unlock.backupHint" : "unlock.codeHint")}
      </p>
      <label htmlFor="safe-code" className="sr-only">
        {t(backup ? "unlock.backupTitle" : "unlock.codeTitle")}
      </label>
      <div className="group relative">
        {backup ? null : <CodeCells code={code} />}
        <Input
          id="safe-code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          inputMode={backup ? "text" : "numeric"}
          autoComplete="one-time-code"
          autoFocus
          className={
            backup
              ? "w-full text-center font-mono text-lg"
              : "absolute inset-0 h-full w-full opacity-0"
          }
        />
      </div>
      <Failure error={failureText(unlock.error, t("unlock.invalidPassword"))} />
      <button
        type="submit"
        className="m-bt m-go w-full"
        disabled={unlock.isPending || code.trim() === ""}
      >
        {t("unlock.open")}
      </button>
      <div className="m-two">
        <button type="button" className="m-bt" onClick={onBack}>
          {t("unlock.back")}
        </button>
        <button
          type="button"
          className="m-bt"
          onClick={() => setBackup(!backup)}
        >
          {t(backup ? "unlock.useCode" : "unlock.useBackup")}
        </button>
      </div>
    </form>
  );
}

/** The authenticator app is set up once, before the first opening. */
function TurnOnTwoFactor({ password }: { password: string }) {
  const { t } = useTranslation("safe");
  const queryClient = useQueryClient();
  const [enrollment, setEnrollment] = useState<Enrollment>();
  const [error, setError] = useState<string>();
  async function start() {
    setError(undefined);
    const result = await authClient.twoFactor.enable({ password });
    if (result.error || !("totpURI" in result.data)) {
      setError(
        result.error
          ? authMessage(result.error, t("enroll.failed"))
          : t("enroll.failed"),
      );
      return;
    }
    setEnrollment(result.data);
  }
  const done = () =>
    void queryClient.invalidateQueries({ queryKey: ["safe-state"] });
  return (
    <div className="flex flex-col gap-[13px]">
      <p className="m-guard">{t("enroll.why")}</p>
      {enrollment ? (
        <Enroll enrollment={enrollment} onDone={done} />
      ) : (
        <button
          type="button"
          className="m-bt m-go w-full"
          onClick={() => void start()}
        >
          {t("enroll.start")}
        </button>
      )}
      <Failure error={error} />
    </div>
  );
}

/**
 * What the locked vault asks for, step by step (D-097): the password, every
 * time; the authenticator app set up once; then its code.
 */
export function Unlock({
  state,
  onClose,
}: {
  state: SafeState;
  onClose: () => void;
}) {
  const { t } = useTranslation("safe");
  const [password, setPassword] = useState<string>();
  const enrolling = password !== undefined && !state.twoFactor;
  return (
    <Sheet
      title={t(enrolling ? "enroll.title" : "unlock.sheetTitle")}
      onClose={onClose}
    >
      {password === undefined ? (
        <Password onPassed={setPassword} />
      ) : enrolling ? (
        <TurnOnTwoFactor password={password} />
      ) : (
        <Code password={password} onBack={() => setPassword(undefined)} />
      )}
    </Sheet>
  );
}
