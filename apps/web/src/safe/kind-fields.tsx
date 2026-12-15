import { secretGenres, type TypedFields } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { Select } from "../ui/select.tsx";

export type NewKind = TypedFields["kind"];
export const blank: Record<NewKind, TypedFields> = {
  login: { kind: "login", username: "", password: "", totp: "" },
  secret: { kind: "secret", genre: "token", value: "" },
  card: { kind: "card", holder: "", number: "", expiry: "", cvc: "" },
};

/** 20 characters from a 64-letter alphabet: about 120 bits. */
function generatePassword(): string {
  const alphabet =
    "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789-_.!@#";
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join("");
}

export function Text(props: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  mono?: boolean;
}) {
  return (
    <label htmlFor={props.id} className="label flex flex-col gap-1.5">
      {props.label}
      <Input
        id={props.id}
        type={props.type ?? "text"}
        value={props.value}
        placeholder={props.placeholder}
        onChange={(event) => props.onChange(event.target.value)}
        className={props.mono ? "mono" : undefined}
        autoComplete="off"
      />
    </label>
  );
}

function LoginFields({
  fields,
  set,
}: {
  fields: Extract<TypedFields, { kind: "login" }>;
  set: (fields: TypedFields) => void;
}) {
  const { t } = useTranslation("safe");
  return (
    <>
      <Text
        id="safe-username"
        label={t("fields.username")}
        value={fields.username}
        onChange={(username) => set({ ...fields, username })}
      />
      <Text
        id="safe-password"
        label={t("fields.password")}
        type="password"
        value={fields.password}
        onChange={(password) => set({ ...fields, password })}
      />
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        onClick={() => set({ ...fields, password: generatePassword() })}
      >
        {t("form.generate")}
      </Button>
      <Text
        id="safe-totp"
        label={t("fields.totp")}
        value={fields.totp}
        placeholder={t("form.optional")}
        onChange={(totp) => set({ ...fields, totp })}
        mono
      />
    </>
  );
}

function SecretFields({
  fields,
  set,
}: {
  fields: Extract<TypedFields, { kind: "secret" }>;
  set: (fields: TypedFields) => void;
}) {
  const { t } = useTranslation("safe");
  return (
    <>
      <div className="label flex flex-col gap-1.5">
        {t("fields.genre")}
        <Select
          label={t("fields.genre")}
          value={fields.genre}
          options={secretGenres.map((genre) => ({
            id: genre,
            label: t(`genres.${genre}`),
          }))}
          onChange={(id) =>
            set({
              ...fields,
              genre: secretGenres.find((genre) => genre === id) ?? fields.genre,
            })
          }
        />
      </div>
      <label htmlFor="safe-value" className="label flex flex-col gap-1.5">
        {t("fields.value")}
        <textarea
          id="safe-value"
          value={fields.value}
          rows={fields.genre === "token" ? 2 : 6}
          onChange={(event) => set({ ...fields, value: event.target.value })}
          className="textarea mono text-sm"
        />
      </label>
    </>
  );
}

function CardFields({
  fields,
  set,
}: {
  fields: Extract<TypedFields, { kind: "card" }>;
  set: (fields: TypedFields) => void;
}) {
  const { t } = useTranslation("safe");
  return (
    <>
      <Text
        id="safe-holder"
        label={t("fields.holder")}
        value={fields.holder}
        onChange={(holder) => set({ ...fields, holder })}
      />
      <Text
        id="safe-number"
        label={t("fields.number")}
        value={fields.number}
        onChange={(number) => set({ ...fields, number })}
        mono
      />
      <div className="grid grid-cols-2 gap-2">
        <Text
          id="safe-expiry"
          label={t("fields.expiry")}
          value={fields.expiry}
          placeholder={t("fields.expiryPlaceholder")}
          onChange={(expiry) => set({ ...fields, expiry })}
        />
        <Text
          id="safe-cvc"
          label={t("fields.cvc")}
          type="password"
          value={fields.cvc}
          onChange={(cvc) => set({ ...fields, cvc })}
          mono
        />
      </div>
      <p className="t2 rounded-md bg-raised px-3 py-2 text-sm">
        {t("form.cardNote")}
      </p>
    </>
  );
}

/** The fields of one kind of item. */
export function KindFields({
  fields,
  set,
}: {
  fields: TypedFields;
  set: (fields: TypedFields) => void;
}) {
  if (fields.kind === "login") return <LoginFields fields={fields} set={set} />;
  if (fields.kind === "secret")
    return <SecretFields fields={fields} set={set} />;
  return <CardFields fields={fields} set={set} />;
}
