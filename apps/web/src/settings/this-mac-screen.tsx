import type {
  FelisDesktop,
  MacPermission,
  ScreenSession,
  ThisMac,
} from "@felis/shared";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale, i18n } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { GroupHead } from "./kit.tsx";
import { RowIcon } from "./section.tsx";

type PermissionKind = keyof ThisMac["permissions"];

const permissionRows = [
  {
    kind: "microphone",
    label: "mac.permissions.microphone",
    hint: "mac.permissions.microphoneHint",
    icon: (
      <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3" />
    ),
  },
  {
    kind: "screen",
    label: "mac.permissions.screen",
    hint: "mac.permissions.screenHint",
    icon: <path d="M3 5h18v11H3zM8 20h8M12 16v4" />,
  },
  {
    kind: "accessibility",
    label: "mac.permissions.accessibility",
    hint: "mac.permissions.accessibilityHint",
    icon: <path d="M5 3l14 7-6 2-2 6z" />,
  },
] as const;

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

/** How a permission stands, as System Settings shows it. */
function PermissionState({
  permission,
  onOpen,
}: {
  permission: MacPermission;
  onOpen: () => void;
}) {
  const { t } = useTranslation("settings");
  if (permission === "granted") {
    return (
      <span className="flex items-center gap-1.5 text-ok text-sm">
        <CheckIcon />
        {t("mac.permissions.granted")}
      </span>
    );
  }
  if (permission === "restricted") {
    return (
      <span className="text-ink-3 text-sm">
        {t("mac.permissions.restricted")}
      </span>
    );
  }
  return (
    <Button size="sm" variant="accent" onClick={onOpen}>
      {t("mac.permissions.allow")}
    </Button>
  );
}

function PermissionRow({
  label,
  hint,
  icon,
  permission,
  onOpen,
}: {
  label: string;
  hint: string;
  icon: ReactNode;
  permission: MacPermission;
  onOpen: () => void;
}) {
  return (
    <li className="flex min-h-[54px] items-center gap-3 px-3.5 py-2.5">
      <RowIcon>{icon}</RowIcon>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold text-sm">{label}</span>
        <span className="text-ink-3 text-xs">{hint}</span>
      </div>
      <PermissionState permission={permission} onOpen={onOpen} />
    </li>
  );
}

/** The three macOS permissions felis asks for, with their state. */
function PermissionsSection({
  bridge,
  permissions,
}: {
  bridge: FelisDesktop;
  permissions: ThisMac["permissions"];
}) {
  const { t } = useTranslation("settings");
  const [error, setError] = useState<string | null>(null);
  const open = (kind: PermissionKind) => {
    setError(null);
    bridge
      .openPermission(kind)
      .catch(() => setError(t("mac.permissions.openFailed")));
  };
  return (
    <section className="flex flex-col">
      <GroupHead title={t("mac.permissions.title")} />
      {error === null ? null : (
        <p role="alert" className="mb-2 text-danger text-sm">
          {error}
        </p>
      )}
      <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {permissionRows.map((row) => (
          <PermissionRow
            key={row.kind}
            label={t(row.label)}
            hint={t(row.hint)}
            icon={row.icon}
            permission={permissions[row.kind]}
            onOpen={() => open(row.kind)}
          />
        ))}
      </ul>
    </section>
  );
}

function dayDifference(at: Date, now = new Date()): number {
  const start = new Date(at).setHours(0, 0, 0, 0);
  const today = new Date(now).setHours(0, 0, 0, 0);
  return Math.round((today - start) / 86_400_000);
}

function timeText(at: Date): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    hour: "2-digit",
    minute: "2-digit",
  }).format(at);
}

function dateText(at: Date): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    day: "numeric",
    month: "short",
  }).format(at);
}

/** "Today at 10:42", "Yesterday at 18:02", otherwise the day and time. */
function sessionMoment(session: ScreenSession): string {
  const started = new Date(session.startedAt);
  const days = dayDifference(started);
  const time = timeText(started);
  if (days === 0) return i18n.t("settings:mac.screen.today", { time });
  if (days === 1) return i18n.t("settings:mac.screen.yesterday", { time });
  return i18n.t("settings:mac.screen.date", {
    date: dateText(started),
    time,
  });
}

/** Whole minutes a session lasted; at least one when it lasted at all. */
function sessionMinutes(session: ScreenSession): number {
  const elapsed = session.endedAt - session.startedAt;
  if (elapsed <= 0) return 0;
  return Math.max(1, Math.round(elapsed / 60_000));
}

/** The session's moment, with its length unless it was refused. */
function sessionDetail(session: ScreenSession): string {
  const moment = sessionMoment(session);
  if (session.outcome === "refused") {
    return i18n.t("settings:mac.screen.momentOnly", { moment });
  }
  return i18n.t("settings:mac.screen.momentWithMinutes", {
    moment,
    minutes: sessionMinutes(session),
  });
}

function sessionTitle(session: ScreenSession): string {
  if (session.app === null) {
    return i18n.t("settings:mac.screen.wholeScreen", { agent: session.agent });
  }
  return i18n.t("settings:mac.screen.withApp", {
    agent: session.agent,
    app: session.app,
  });
}

function ScreenSessionRow({ session }: { session: ScreenSession }) {
  const { t } = useTranslation("settings");
  return (
    <li className="flex min-h-[54px] items-center gap-3 px-3.5 py-2.5">
      <RowIcon>
        <path d="M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 20c1.5-4 4.5-6 8-6s6.5 2 8 6" />
      </RowIcon>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-semibold text-sm">
          {sessionTitle(session)}
        </span>
        <span className="text-ink-3 text-xs">{sessionDetail(session)}</span>
      </div>
      <span
        className={cn(
          "text-sm",
          session.outcome === "refused" ? "text-danger" : "text-ink-3",
        )}
      >
        {t(`mac.screen.status.${session.outcome}`)}
      </span>
    </li>
  );
}

/** The consent rule and the recent times an agent saw this Mac's screen. */
function ScreenSessionsSection({ sessions }: { sessions: ScreenSession[] }) {
  const { t } = useTranslation("settings");
  return (
    <section className="flex flex-col">
      <GroupHead title={t("mac.screen.title")} />
      <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        <li className="flex min-h-[54px] items-center gap-3 px-3.5 py-2.5">
          <RowIcon>
            <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
          </RowIcon>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold text-sm">
              {t("mac.screen.consent")}
            </span>
            <span className="text-ink-3 text-xs">
              {t("mac.screen.consentHint")}
            </span>
          </div>
        </li>
        {sessions.length === 0 ? (
          <li className="t3 px-3.5 py-3 text-sm">{t("mac.screen.empty")}</li>
        ) : (
          sessions.map((session) => (
            <ScreenSessionRow
              key={`${session.agent}-${session.startedAt}`}
              session={session}
            />
          ))
        )}
      </ul>
    </section>
  );
}

/** macOS permissions and this Mac's screen sessions, under its folders. */
export function ThisMacScreen({
  mac,
  bridge,
}: {
  mac: ThisMac;
  bridge: FelisDesktop;
}) {
  return (
    <div className="flex flex-col gap-6">
      <PermissionsSection bridge={bridge} permissions={mac.permissions} />
      <ScreenSessionsSection sessions={mac.screenSessions} />
    </div>
  );
}
