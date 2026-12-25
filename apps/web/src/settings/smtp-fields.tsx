import { useTranslation } from "react-i18next";
import { Field } from "./google-calendar-fields.tsx";
import type { TextKey, Values } from "./sensor-values.ts";

/** The optional sending server of an IMAP account (D-303): empty, no sending. */
export function SmtpFields(props: {
  values: Values;
  set: (key: TextKey) => (value: string) => void;
  setSecure: (value: boolean) => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <details className="rounded-md border border-line p-[13px]">
      <summary className="cursor-pointer text-sm font-medium">
        {t("sensors.smtp.title")}
      </summary>
      <div className="mt-[13px] flex flex-col gap-[13px]">
        <Field
          label={t("sensors.smtp.host")}
          value={props.values.smtpHost}
          placeholder="smtp.gmail.com"
          onChange={props.set("smtpHost")}
        />
        <Field
          label={t("sensors.smtp.port")}
          type="number"
          value={props.values.smtpPort}
          onChange={props.set("smtpPort")}
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={props.values.smtpSecure}
            onChange={(event) => props.setSecure(event.target.checked)}
          />
          {t("sensors.smtp.secure")}
        </label>
      </div>
    </details>
  );
}
