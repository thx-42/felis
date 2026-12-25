import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { desktopBridge } from "../desktop/bridge.ts";
import { i18n } from "../i18n/i18n.ts";
import { ApiError } from "../lib/api.ts";
import { signInWithPasskey } from "./actions.ts";
import {
  type SecondFactor,
  type SecondFactorMethod,
  signInWithPassword,
  verifySecondFactor,
} from "./password-actions.ts";
import { PasswordInput } from "./password-fields.tsx";
import { safeRedirect } from "./safe-redirect.ts";

function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return i18n.t("auth:errors.generic");
}

function Alert({ text }: { text: string | undefined }) {
  if (text === undefined) return null;
  return (
    <p role="alert" className="m-error">
      {text}
    </p>
  );
}

/** Runs a form action, showing its error; navigates when it succeeds. */
function useAction(redirect: string | undefined) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function run(action: () => Promise<boolean>) {
    setBusy(true);
    setError(undefined);
    try {
      if (await action()) window.location.assign(safeRedirect(redirect));
      else setBusy(false);
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  }
  return { busy, error, run };
}

export function PasswordSignIn({
  onSecondFactor,
  redirect,
  known = "",
}: {
  /** The account the app already knows on this computer. */
  known?: string | undefined;
  onSecondFactor: (methods: SecondFactorMethod[]) => void;
  redirect: string | undefined;
}) {
  const { t } = useTranslation("auth");
  const [handle, setHandle] = useState(known);
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction(redirect);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      const methods = await signInWithPassword(handle.trim(), password);
      if (methods !== undefined) onSecondFactor(methods);
      return methods === undefined;
    });
  }

  return (
    <form onSubmit={submit} className="m-form">
      <label htmlFor="login-handle" className="m-field">
        <span className="m-lb">{t("fields.handle")}</span>
        <input
          id="login-handle"
          value={handle}
          onChange={(event) => setHandle(event.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          className="m-fld"
        />
      </label>
      <PasswordInput
        id="login-password"
        label={t("fields.password")}
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
      />
      <Alert text={error} />
      <button
        type="submit"
        className="m-bt m-go"
        disabled={busy || handle.trim() === "" || password === ""}
      >
        {busy ? t("login.signingIn") : t("login.passwordButton")}
      </button>
    </form>
  );
}

function CodeForm({
  onBack,
  redirect,
}: {
  onBack: () => void;
  redirect: string | undefined;
}) {
  const { t } = useTranslation("auth");
  const [kind, setKind] = useState<SecondFactor>("totp");
  const [code, setCode] = useState("");
  const [trust, setTrust] = useState(false);
  const { busy, error, run } = useAction(redirect);

  const field =
    kind === "totp"
      ? t("secondFactor.totpField")
      : t("secondFactor.backupField");
  const switchTo =
    kind === "totp"
      ? t("secondFactor.totpSwitchTo")
      : t("secondFactor.backupSwitchTo");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      await verifySecondFactor(kind, code, trust);
      return true;
    });
  }

  return (
    <form onSubmit={submit} className="m-form">
      <label htmlFor="login-code" className="m-field">
        <span className="m-lb">{field}</span>
        <input
          id="login-code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          autoComplete="one-time-code"
          inputMode={kind === "totp" ? "numeric" : "text"}
          // biome-ignore lint/a11y/noAutofocus: the code step opens because it was asked for.
          autoFocus
          className="m-fld m-cd9"
        />
      </label>
      <label className="flex cursor-pointer items-center gap-[8px] text-sm text-ink-2">
        <input
          type="checkbox"
          className="size-4 accent-[var(--accent-strong)]"
          checked={trust}
          onChange={(event) => setTrust(event.target.checked)}
        />
        {t("secondFactor.trustDevice")}
      </label>
      <Alert text={error} />
      <button
        type="submit"
        className="m-bt m-go"
        disabled={busy || code.trim() === ""}
      >
        {busy ? t("secondFactor.verifying") : t("secondFactor.submit")}
      </button>
      <div className="m-two">
        <button type="button" className="m-bt" onClick={onBack}>
          {t("secondFactor.back")}
        </button>
        <button
          type="button"
          className="m-bt"
          onClick={() => {
            setCode("");
            setKind(kind === "totp" ? "backup" : "totp");
          }}
        >
          {switchTo}
        </button>
      </div>
    </form>
  );
}

function PasskeyIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l9-9M16 7l3 3M14 9l2 2" />
    </svg>
  );
}

/** The second step: the passkey, the code of the authenticator app, or both. */
export function SecondFactorStep({
  methods,
  onBack,
  redirect,
}: {
  methods: SecondFactorMethod[];
  onBack: () => void;
  redirect: string | undefined;
}) {
  const { t } = useTranslation("auth");
  const { busy, error, run } = useAction(redirect);
  // The app cannot read passkeys: the browser does (D-423).
  const leave = desktopBridge()?.leaveSignIn;
  const passkey = methods.includes("passkey");
  const code = methods.includes("totp");
  return (
    <div className="m-form">
      {passkey ? (
        <>
          <p className="t3 text-sm">{t("secondFactor.passkeyHint")}</p>
          <button
            type="button"
            className="m-bt m-go"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                if (leave) {
                  await leave("browser");
                  return false;
                }
                await signInWithPasskey();
                return true;
              })
            }
          >
            <PasskeyIcon />
            {busy
              ? t("secondFactor.verifying")
              : t(
                  leave
                    ? "secondFactor.passkeyInBrowser"
                    : "secondFactor.passkey",
                )}
          </button>
          <Alert text={error} />
        </>
      ) : null}
      {passkey && code ? (
        <div className="m-or">
          <hr className="divider flex-1" />
          <span>{t("login.or")}</span>
          <hr className="divider flex-1" />
        </div>
      ) : null}
      {code ? <CodeForm onBack={onBack} redirect={redirect} /> : null}
      {code ? null : (
        <button type="button" className="m-lk2 self-center" onClick={onBack}>
          {t("secondFactor.back")}
        </button>
      )}
    </div>
  );
}
