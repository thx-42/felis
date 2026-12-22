import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { authClient } from "../auth/client.ts";
import { i18n } from "../i18n/i18n.ts";
import { Button } from "../ui/button.tsx";
import { errorText } from "./errors.ts";
import { GroupHead } from "./kit.tsx";
import { Passkeys } from "./passkeys-section.tsx";
import { PasswordSettings, useSecurityState } from "./password-security.tsx";
import { PhonesSection } from "./phones-section.tsx";
import { RowIcon } from "./section.tsx";
import { authFailure, formatDate } from "./security-shared.ts";
import { describeSession } from "./session-label.ts";
import { TwoFactorSettings } from "./two-factor-settings.tsx";

const securityGrid =
  "grid grid-cols-1 gap-x-6 gap-y-7 sm:grid-cols-2 xl:grid-cols-6";

async function loadSessions() {
  const [list, current] = await Promise.all([
    authClient.listSessions(),
    authClient.getSession(),
  ]);
  if (list.error) {
    throw authFailure(
      list.error,
      i18n.t("settings:security.sessions.loadFailed"),
    );
  }
  return { sessions: list.data, currentToken: current.data?.session.token };
}

type Session = Awaited<ReturnType<typeof loadSessions>>["sessions"][number];

function SessionRow({
  session,
  current,
  busy,
  onClose,
}: {
  session: Session;
  current: boolean;
  busy: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <li className="flex min-h-[54px] items-center gap-3 px-3.5 py-2.5">
      <RowIcon>
        {current ? (
          <>
            <rect x="5" y="5" width="14" height="10" rx="1.5" />
            <path d="M3 19h18" />
          </>
        ) : (
          <>
            <rect x="3" y="4" width="18" height="12" rx="1.5" />
            <path d="M8 20h8M12 16v4" />
          </>
        )}
      </RowIcon>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate font-medium">
            {describeSession(session.userAgent)}
          </span>
          {current ? (
            <span className="chip accent h-5 text-[11px]">
              {t("security.sessions.current")}
            </span>
          ) : null}
        </div>
        <div className="t3 text-[13px]">{formatDate(session.createdAt)}</div>
      </div>
      {current ? null : (
        <Button variant="ghost" size="sm" disabled={busy} onClick={onClose}>
          {t("security.sessions.close")}
        </Button>
      )}
    </li>
  );
}

function SessionList({
  sessions,
  currentToken,
  busy,
  onClose,
}: {
  sessions: Session[];
  currentToken: string | undefined;
  busy: boolean;
  onClose: (token: string) => void;
}) {
  return (
    <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
      {sessions.map((session) => (
        <SessionRow
          key={session.id}
          session={session}
          current={session.token === currentToken}
          busy={busy}
          onClose={() => onClose(session.token)}
        />
      ))}
    </ul>
  );
}

function Sessions() {
  const { t } = useTranslation("settings");
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["sessions"], queryFn: loadSessions });
  const [message, setMessage] = useState<string>();
  const revoke = useMutation({
    mutationFn: async (token: string) => {
      const result = await authClient.revokeSession({ token });
      if (result.error) {
        throw authFailure(result.error, t("security.sessions.revokeFailed"));
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sessions"] }),
  });

  async function closeSession(token: string) {
    setMessage(undefined);
    try {
      await revoke.mutateAsync(token);
    } catch (failure) {
      setMessage(errorText(failure));
    }
  }

  const sessions = query.data?.sessions ?? [];
  return (
    <section className="flex min-w-0 flex-col sm:col-span-2 xl:col-span-3">
      <GroupHead
        title={t("security.sessions.title")}
        meta={query.data === undefined ? undefined : sessions.length}
      />
      {query.isError ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(query.error)}
        </p>
      ) : null}
      {sessions.length === 0 ? null : (
        <SessionList
          sessions={sessions}
          currentToken={query.data?.currentToken}
          busy={revoke.isPending}
          onClose={(token) => void closeSession(token)}
        />
      )}
      {message === undefined ? null : (
        <p role="alert" className="mt-2 text-sm text-danger">
          {message}
        </p>
      )}
    </section>
  );
}

function SignInSecrets() {
  const state = useSecurityState();
  if (state.isError) {
    return (
      <p role="alert" className="col-span-full text-sm text-danger">
        {errorText(state.error)}
      </p>
    );
  }
  if (state.data === undefined) return null;
  return (
    <>
      <PasswordSettings />
      <TwoFactorSettings enabled={state.data.twoFactor} />
    </>
  );
}

export function SecuritySection() {
  const { t } = useTranslation("settings");
  const navigate = useNavigate();
  const [error, setError] = useState<string>();

  async function signOut() {
    const result = await authClient.signOut();
    if (result.error) {
      setError(authFailure(result.error, t("security.signOutFailed")).message);
      return;
    }
    await navigate({ to: "/login" });
  }

  return (
    <div className="flex flex-col gap-7">
      <div className={securityGrid}>
        <SignInSecrets />
        <Passkeys />
        <Sessions />
        <PhonesSection />
      </div>
      {error === undefined ? null : (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div>
        <Button variant="danger" onClick={() => void signOut()}>
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.7}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9" />
          </svg>
          {t("security.signOut")}
        </Button>
      </div>
    </div>
  );
}
