import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { authClient } from "../auth/client.ts";
import { i18n } from "../i18n/i18n.ts";
import { Box, Pill } from "../kit/bits.tsx";
import { Row } from "../kit/row.tsx";
import { Button } from "../ui/button.tsx";
import { errorText } from "./errors.ts";
import { Passkeys } from "./passkeys-section.tsx";
import { PasswordSettings, useSecurityState } from "./password-security.tsx";
import { PhonesSection } from "./phones-section.tsx";
import { authFailure, formatDate } from "./security-shared.ts";
import { describeSession } from "./session-label.ts";
import { TwoFactorSettings } from "./two-factor-settings.tsx";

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
    <Row
      title={describeSession(session.userAgent)}
      text={formatDate(session.createdAt)}
      aside={
        current ? (
          <Pill tone="good">{t("security.sessions.current")}</Pill>
        ) : (
          <Button size="sm" disabled={busy} onClick={onClose}>
            {t("security.sessions.close")}
          </Button>
        )
      }
    />
  );
}

/** The browsers and apps signed in with this account. */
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
  const wrong = query.isError ? errorText(query.error) : message;
  return (
    <Box title={t("security.sessions.title")}>
      {sessions.map((session) => (
        <SessionRow
          key={session.id}
          session={session}
          current={session.token === query.data?.currentToken}
          busy={revoke.isPending}
          onClose={() => void closeSession(session.token)}
        />
      ))}
      {wrong === undefined ? null : (
        <p role="alert" className="m-err">
          {wrong}
        </p>
      )}
    </Box>
  );
}

function SignInSecrets() {
  const state = useSecurityState();
  if (state.isError)
    return (
      <p role="alert" className="m-err">
        {errorText(state.error)}
      </p>
    );
  if (state.data === undefined) return null;
  return (
    <>
      <PasswordSettings />
      <TwoFactorSettings enabled={state.data.twoFactor} />
    </>
  );
}

/** How one signs in, where one is signed in, and the way out. */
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
    <>
      <Box title={t("security.signIn")}>
        <Passkeys />
        <SignInSecrets />
      </Box>
      <Sessions />
      <PhonesSection />
      {error === undefined ? null : (
        <p role="alert" className="m-err">
          {error}
        </p>
      )}
      <Button variant="danger" onClick={() => void signOut()}>
        {t("security.signOut")}
      </Button>
    </>
  );
}
