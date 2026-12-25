import { useTranslation } from "react-i18next";
import { i18n } from "../i18n/i18n.ts";

/** A new password, typed twice. Returns an error message, or nothing. */
export function checkNewPassword(
  password: string,
  confirmation: string,
): string | undefined {
  if (password.length < 10) {
    return i18n.t("auth:passwordFields.tooShort");
  }
  if (password.length > 128) {
    return i18n.t("auth:passwordFields.tooLong");
  }
  if (password !== confirmation) {
    return i18n.t("auth:passwordFields.mismatch");
  }
  return undefined;
}

export function PasswordInput({
  id,
  label,
  value,
  onChange,
  autoComplete,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "new-password" | "current-password";
  hint?: string;
}) {
  return (
    <label htmlFor={id} className="m-field">
      <span className="m-lb">{label}</span>
      <input
        id={id}
        type="password"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        maxLength={128}
        className="m-fld"
        {...(hint === undefined ? {} : { "aria-describedby": `${id}-hint` })}
      />
      {hint === undefined ? null : (
        <span id={`${id}-hint`} className="t3 text-xs font-normal">
          {hint}
        </span>
      )}
    </label>
  );
}

/** Password and confirmation, for a new password. */
export function NewPasswordFields({
  idPrefix,
  password,
  confirmation,
  onPassword,
  onConfirmation,
}: {
  idPrefix: string;
  password: string;
  confirmation: string;
  onPassword: (value: string) => void;
  onConfirmation: (value: string) => void;
}) {
  const { t } = useTranslation("auth");
  return (
    <>
      <PasswordInput
        id={`${idPrefix}-password`}
        label={t("fields.password")}
        value={password}
        onChange={onPassword}
        autoComplete="new-password"
        hint={t("passwordFields.hint")}
      />
      <PasswordInput
        id={`${idPrefix}-confirmation`}
        label={t("fields.confirmation")}
        value={confirmation}
        onChange={onConfirmation}
        autoComplete="new-password"
      />
    </>
  );
}
