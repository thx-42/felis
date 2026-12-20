import type {
  GoogleCalendarStart,
  GoogleGmailStart,
  SaveSensor,
} from "@felis/shared";

/** Gmail is never saved by hand: signing in to Google creates it. */
export type ManualKind = Exclude<SaveSensor["config"]["kind"], "gmail">;
export type GoogleService = "calendar" | "gmail";

export type Values = Record<
  | "name"
  | "host"
  | "user"
  | "password"
  | "url"
  | "calendar"
  | "clientId"
  | "clientSecret"
  | "smtpHost"
  | "smtpPort",
  string
> & { smtpSecure: boolean };
export type TextKey = Exclude<keyof Values, "smtpSecure">;

export function toSave(kind: ManualKind, v: Values): SaveSensor {
  const name = v.name.trim();
  if (kind === "webhook") return { name, config: { kind } };
  if (kind === "imap") {
    const smtpHost = v.smtpHost.trim();
    return {
      name,
      config: {
        kind,
        host: v.host,
        port: 993,
        secure: true,
        user: v.user,
        password: v.password,
        mailbox: "INBOX",
        everyMinutes: 5,
        ...(smtpHost
          ? {
              smtp: {
                host: smtpHost,
                port: Number(v.smtpPort.trim() || "465"),
                secure: v.smtpSecure,
              },
            }
          : {}),
      },
    };
  }
  return {
    name,
    config: {
      kind,
      url: v.url,
      user: v.user,
      password: v.password,
      everyMinutes: 15,
      ...(v.calendar.trim() ? { calendar: v.calendar.trim() } : {}),
    },
  };
}

export function toGoogle(
  v: Values,
  service: GoogleService,
): GoogleCalendarStart | GoogleGmailStart {
  const calendar = v.calendar.trim();
  return {
    name: v.name.trim(),
    user: v.user.trim(),
    clientId: v.clientId.trim(),
    clientSecret: v.clientSecret,
    ...(service === "calendar" && calendar ? { calendar } : {}),
  };
}
