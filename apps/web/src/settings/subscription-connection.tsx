import type { ChatgptLogin } from "@felis/shared";
import { type ComponentProps, type FormEvent, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { copyText } from "../lib/clipboard.ts";
import { BrandLogo } from "../models/brand-logo.tsx";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { errorText } from "./errors.ts";
import { useConnectClaude } from "./subscription-queries.ts";

/** A link whose text comes from the translation. */
function VerificationLink({ children, ...props }: ComponentProps<"a">) {
  return (
    <a target="_blank" rel="noopener noreferrer" {...props}>
      {children}
    </a>
  );
}

/** A ChatGPT device-code login waiting for the person (D-041). */
export function PendingLogin({ login }: { login: ChatgptLogin }) {
  const { t } = useTranslation("settings");
  const [copyMessage, setCopyMessage] = useState<{
    text: string;
    error: boolean;
  }>();

  async function copy() {
    const result = await copyText(login.userCode);
    setCopyMessage(
      result.ok
        ? { text: t("pendingLogin.copied"), error: false }
        : { text: result.error, error: true },
    );
  }

  return (
    <div className="flex flex-col gap-[13px]">
      <p className="text-sm">
        <Trans
          t={t}
          i18nKey="pendingLogin.stepOpen"
          values={{ url: login.verificationUrl }}
          components={{
            link: (
              <VerificationLink
                href={login.verificationUrl}
                className="break-all font-semibold text-accent underline-offset-4 hover:underline"
              />
            ),
          }}
        />
      </p>
      <p className="text-sm">{t("pendingLogin.stepCode")}</p>
      <div className="mono rounded-md border border-line-2 bg-raised p-[13px] text-center text-2xl tracking-widest whitespace-nowrap">
        {login.userCode}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => void copy()}>
          {t("pendingLogin.copy")}
        </Button>
        <Button
          size="sm"
          onClick={() =>
            window.open(login.verificationUrl, "_blank", "noopener,noreferrer")
          }
        >
          {t("pendingLogin.openPage")}
        </Button>
      </div>
      {copyMessage === undefined ? null : (
        <p
          role={copyMessage.error ? "alert" : undefined}
          className={copyMessage.error ? "text-xs text-danger" : "t3 text-xs"}
        >
          {copyMessage.text}
        </p>
      )}
      <p className="t3 flex items-center gap-2 text-sm">
        <BrandLogo brand="openai" />
        {t("pendingLogin.waiting")}
      </p>
      <p className="card px-[13px] py-2 text-sm">{t("pendingLogin.privacy")}</p>
    </div>
  );
}

function AnthropicWarning() {
  const { t } = useTranslation("settings");
  return (
    <p className="card px-[13px] py-2 text-sm">
      <span className="font-medium text-warn">
        {t("claudeSetup.warningTitle")}
      </span>
      <br />
      <BrandLogo brand="anthropic" /> {t("claudeSetup.warningBody")}
    </p>
  );
}

type ClaudeProps = {
  workspaceId: string;
  onConnected?: (providerId: string) => void;
};

function ClaudeForm({ workspaceId, onConnected }: ClaudeProps) {
  const { t } = useTranslation("settings");
  const [token, setToken] = useState("");
  const connect = useConnectClaude(workspaceId);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The new account may take this form away before the answer: a promise
    // still tells, a mutate callback would not. The error shows below.
    connect.mutateAsync(token).then(
      (provider) => {
        setToken("");
        onConnected?.(provider.id);
      },
      () => undefined,
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-[13px]">
      <div className="field">
        <label htmlFor="claude-token" className="label">
          {t("claudeSetup.tokenLabel")}
        </label>
        <Input
          id="claude-token"
          type="password"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          placeholder={t("claudeSetup.tokenPlaceholder")}
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <div>
        <Button
          type="submit"
          variant="accent"
          disabled={connect.isPending || token.trim() === ""}
        >
          {connect.isPending
            ? t("claudeSetup.verifying")
            : t("claudeSetup.verify")}
        </Button>
      </div>
      {connect.error === null ? null : (
        <p role="alert" className="m-err">
          {errorText(connect.error)}
        </p>
      )}
    </form>
  );
}

/** How to connect Claude: the warning, the command, the token (D-040). */
export function ClaudeSetup(props: ClaudeProps) {
  const { t } = useTranslation("settings");
  return (
    <div className="flex flex-col gap-[13px]">
      <AnthropicWarning />
      <p className="text-sm">{t("claudeSetup.stepTerminal")}</p>
      <pre className="overflow-x-auto mono rounded-sm bg-raised px-[13px] py-2 text-xs">
        claude setup-token
      </pre>
      <p className="text-sm">{t("claudeSetup.stepToken")}</p>
      <ClaudeForm {...props} />
    </div>
  );
}
