import { safeStateSchema } from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { type AuthFailure, authMessage } from "../auth/auth-messages.ts";
import { authClient } from "../auth/client.ts";
import {
  checkNewPassword,
  NewPasswordFields,
  PasswordInput,
} from "../auth/password-fields.tsx";
import { desktopBridge } from "../desktop/bridge.ts";
import { i18n } from "../i18n/i18n.ts";
import { api } from "../lib/api.ts";
import { Button } from "../ui/button.tsx";
import { errorText } from "./errors.ts";
import { Badge, CardFoot, CardTop, SetCard } from "./kit.tsx";

export const securityStateKey = ["security-state"];

export function authError(failure: AuthFailure, fallback: string): Error {
  return new Error(authMessage(failure, fallback));
}

/** Whether an authenticator app is set up (a passkey also sets the flag Better Auth reads). */
async function loadSecurityState() {
  const { twoFactor } = await api("/api/safe/state", safeStateSchema);
  return { twoFactor };
}

export function useSecurityState() {
  return useQuery({ queryKey: securityStateKey, queryFn: loadSecurityState });
}

async function savePassword(input: {
  current: string;
  password: string;
}): Promise<void> {
  const result = await authClient.changePassword({
    currentPassword: input.current,
    newPassword: input.password,
    revokeOtherSessions: true,
  });
  if (result.error) {
    throw authError(result.error, i18n.t("settings:password.changeFailed"));
  }
  // The Mac app signs in to its own instance with it. The password is
  // changed by now: an app that cannot keep it must not say the change failed.
  const bridge = desktopBridge();
  if (typeof bridge?.rememberPassword !== "function") return;
  await bridge.rememberPassword(input.password).catch(() => undefined);
}

export function PasswordSettings() {
  const { t } = useTranslation("settings");
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const save = useMutation({
    mutationFn: savePassword,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: securityStateKey }),
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invalid = checkNewPassword(password, confirmation);
    if (invalid !== undefined) return setMessage({ ok: false, text: invalid });
    setMessage(undefined);
    try {
      await save.mutateAsync({ current, password });
      setCurrent("");
      setPassword("");
      setConfirmation("");
      setMessage({ ok: true, text: t("password.changed") });
    } catch (failure) {
      setMessage({ ok: false, text: errorText(failure) });
    }
  }

  return (
    <SetCard tint="var(--ok)" className="sm:col-span-2 xl:col-span-2">
      <CardTop
        face={
          <Badge color="var(--ink-3)" size={40}>
            ••
          </Badge>
        }
        title={t("password.title")}
      />
      <form onSubmit={submit} className="relative flex flex-col gap-3">
        <PasswordInput
          id="settings-current-password"
          label={t("password.current")}
          value={current}
          onChange={setCurrent}
          autoComplete="current-password"
        />
        <NewPasswordFields
          idPrefix="settings-new"
          password={password}
          confirmation={confirmation}
          onPassword={setPassword}
          onConfirmation={setConfirmation}
        />
        {message === undefined ? null : (
          <p
            role={message.ok ? "status" : "alert"}
            className={message.ok ? "text-sm text-ok" : "text-sm text-danger"}
          >
            {message.text}
          </p>
        )}
        <div className="flex justify-end">
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            disabled={save.isPending}
          >
            {t("password.change")}
          </Button>
        </div>
      </form>
      <CardFoot>
        <i className="dot" />
        <span>{t("password.active")}</span>
      </CardFoot>
    </SetCard>
  );
}
