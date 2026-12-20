import type { SaveSensor } from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { Select } from "../ui/select.tsx";
import { errorText } from "./errors.ts";
import { Field, GoogleCalendarFields } from "./google-calendar-fields.tsx";
import {
  type GoogleService,
  type ManualKind,
  type TextKey,
  toGoogle,
  toSave,
  type Values,
} from "./sensor-values.ts";
import { useStartGoogle } from "./sensors-queries.ts";
import { SmtpFields } from "./smtp-fields.tsx";

type Kind = SaveSensor["config"]["kind"];
const kinds = [
  "gmail",
  "imap",
  "caldav",
  "webhook",
] as const satisfies readonly Kind[];
const kindOf = (value: string): Kind =>
  kinds.find((kind) => kind === value) ?? "gmail";

type CalendarSource = "caldav" | "google";
const sources = [
  "caldav",
  "google",
] as const satisfies readonly CalendarSource[];

function KindSelect(props: { value: Kind; onChange: (kind: Kind) => void }) {
  const { t } = useTranslation("settings");
  return (
    <div className="field">
      <span className="label">{t("sensors.kind")}</span>
      <Select
        label={t("sensors.kind")}
        value={props.value}
        options={kinds.map((entry) => ({
          id: entry,
          label: t(`sensors.kinds.${entry}`),
        }))}
        onChange={(id) => props.onChange(kindOf(id))}
      />
    </div>
  );
}

function SourceChoice(props: {
  value: CalendarSource;
  onChange: (source: CalendarSource) => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <fieldset
      aria-label={t("sensors.calendarSource")}
      className="seg self-start"
    >
      {sources.map((entry) => (
        <button
          key={entry}
          type="button"
          aria-pressed={entry === props.value}
          className={cn(entry === props.value && "on")}
          onClick={() => props.onChange(entry)}
        >
          {t(`sensors.sources.${entry}`)}
        </button>
      ))}
    </fieldset>
  );
}

type SetField = (key: TextKey) => (value: string) => void;

function putField(values: Values, key: TextKey, value: string): Values {
  const next = { ...values };
  next[key] = value;
  return next;
}

function Credentials(props: { values: Values; set: SetField }) {
  const { t } = useTranslation("settings");
  return (
    <>
      <Field
        label={t("sensors.user")}
        value={props.values.user}
        onChange={props.set("user")}
      />
      <Field
        label={t("sensors.password")}
        type="password"
        value={props.values.password}
        onChange={props.set("password")}
      />
    </>
  );
}

function ManualFields(props: {
  kind: ManualKind;
  values: Values;
  set: SetField;
  setSecure: (value: boolean) => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <>
      {props.kind === "caldav" ? (
        <>
          <Field
            label={t("sensors.url")}
            value={props.values.url}
            placeholder="https://"
            onChange={props.set("url")}
          />
          <Field
            label={t("sensors.calendar")}
            value={props.values.calendar}
            onChange={props.set("calendar")}
          />
        </>
      ) : null}
      {props.kind === "webhook" ? null : (
        <>
          <Credentials values={props.values} set={props.set} />
          <small className="t3 text-xs">
            {t(`sensors.passwordHint.${props.kind}`)}
          </small>
        </>
      )}
      {props.kind === "imap" ? (
        <SmtpFields
          values={props.values}
          set={props.set}
          setSecure={props.setSecure}
        />
      ) : null}
    </>
  );
}

/** The fields of a new sensor, switched by kind and calendar source. */
function SensorBody(props: {
  kind: Kind;
  source: CalendarSource;
  values: Values;
  saving: boolean;
  starting: boolean;
  error: unknown;
  setKind: (kind: Kind) => void;
  setSource: (source: CalendarSource) => void;
  set: SetField;
  setSecure: (value: boolean) => void;
}) {
  const { t } = useTranslation("settings");
  const isGoogle =
    props.kind === "gmail" ||
    (props.kind === "caldav" && props.source === "google");
  return (
    <>
      <KindSelect value={props.kind} onChange={props.setKind} />
      <Field
        label={t("sensors.name")}
        value={props.values.name}
        onChange={props.set("name")}
      />
      {props.kind === "imap" ? (
        <Field
          label={t("sensors.host")}
          value={props.values.host}
          placeholder="imap.gmail.com"
          onChange={props.set("host")}
        />
      ) : null}
      {props.kind === "caldav" ? (
        <SourceChoice value={props.source} onChange={props.setSource} />
      ) : null}
      {isGoogle ? (
        <GoogleCalendarFields
          service={props.kind === "gmail" ? "gmail" : "calendar"}
          values={props.values}
          saving={props.starting}
          onChange={(key, value) => props.set(key)(value)}
        />
      ) : (
        <>
          <ManualFields
            kind={props.kind === "gmail" ? "imap" : props.kind}
            values={props.values}
            set={props.set}
            setSecure={props.setSecure}
          />
          <div>
            <Button
              type="submit"
              variant="accent"
              data-glow="sensors"
              disabled={props.saving || !props.values.name.trim()}
            >
              {t("sensors.add")}
            </Button>
          </div>
        </>
      )}
      {props.error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(props.error)}
        </p>
      ) : null}
    </>
  );
}

/** A new sensor: Gmail, a mailbox, a calendar or a webhook, with only what each needs. */
export function SensorForm({
  workspaceId,
  saving,
  onSave,
  initialKind,
}: {
  workspaceId: string;
  saving: boolean;
  onSave: (data: SaveSensor) => void;
  initialKind?: Kind | undefined;
}) {
  const [kind, setKind] = useState<Kind>(() => initialKind ?? "gmail");
  const [source, setSource] = useState<CalendarSource>("caldav");
  const [values, setValues] = useState<Values>({
    name: "",
    host: "",
    user: "",
    password: "",
    url: "",
    calendar: "",
    clientId: "",
    clientSecret: "",
    smtpHost: "",
    smtpPort: "465",
    smtpSecure: true,
  });
  const service: GoogleService = kind === "gmail" ? "gmail" : "calendar";
  const google = useStartGoogle(workspaceId, service);
  const set: SetField = (key) => (value) =>
    setValues((current) => putField(current, key, value));
  const setSecure = (value: boolean) =>
    setValues((current) => ({ ...current, smtpSecure: value }));
  const startGoogle = () =>
    google.mutate(toGoogle(values, service), {
      onSuccess: ({ url }) => window.location.assign(url),
    });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (kind === "gmail") return startGoogle();
    if (kind === "caldav" && source === "google") return startGoogle();
    onSave(toSave(kind, values));
  };
  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      <SensorBody
        kind={kind}
        source={source}
        values={values}
        saving={saving}
        starting={google.isPending}
        error={google.error}
        setKind={setKind}
        setSource={setSource}
        set={set}
        setSecure={setSecure}
      />
    </form>
  );
}
