import type { Provider } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { type Brand, BrandLogo } from "../models/brand-logo.tsx";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import { errorText } from "./errors.ts";
import { ClaudeSetup } from "./subscription-connection.tsx";
import { useConnectChatgpt } from "./subscription-queries.ts";

export type AddProviderKind = "key" | "chatgpt" | "claude";
type Kind = AddProviderKind;

const kinds: { id: Kind; brand: Brand | null }[] = [
  { id: "key", brand: null },
  { id: "chatgpt", brand: "openai" },
  { id: "claude", brand: "claude" },
];

function Codex({
  workspaceId,
  onDone,
}: {
  workspaceId: string;
  onDone: () => void;
}) {
  const { t } = useTranslation("settings");
  const connect = useConnectChatgpt(workspaceId);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">{t("addProvider.codex.hint")}</p>
      <div>
        <Button
          variant="accent"
          onClick={() => connect.mutate(undefined, { onSuccess: onDone })}
          disabled={connect.isPending}
        >
          {connect.isPending
            ? t("addProvider.codex.connecting")
            : t("addProvider.codex.connect")}
        </Button>
      </div>
      {connect.error === null ? null : (
        <p role="alert" className="text-sm text-danger">
          {errorText(connect.error)}
        </p>
      )}
    </div>
  );
}

/** "+ Add": a key, or one of the two subscriptions not yet there. */
export function AddProvider({
  workspaceId,
  providers,
  initialKind,
  onClose,
}: {
  workspaceId: string;
  providers: Provider[];
  initialKind?: AddProviderKind | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation("settings");
  const [kind, setKind] = useState<Kind>(initialKind ?? "key");
  const has = (preset: string) =>
    providers.some((entry) => entry.preset === preset);
  const open = kinds.filter((entry) => entry.id === "key" || !has(entry.id));
  return (
    <section className="card card-pad flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h3 className="h2">{t("addProvider.title")}</h3>
        <button
          type="button"
          className="icon-btn"
          aria-label={t("addProvider.close")}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </header>
      <div className="grid gap-2 sm:grid-cols-3">
        {open.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-pressed={kind === entry.id}
            onClick={() => setKind(entry.id)}
            className={cn(
              "row flex-col items-start gap-1 p-3 text-left",
              kind === entry.id && "on",
            )}
          >
            <span className="flex items-center gap-2 font-medium">
              {entry.brand === null ? null : <BrandLogo brand={entry.brand} />}
              {t(`addProvider.kinds.${entry.id}.title`)}
            </span>
            <span className="t3 text-xs">
              {t(`addProvider.kinds.${entry.id}.hint`)}
            </span>
          </button>
        ))}
      </div>
      {kind === "key" ? (
        <Link
          to="/welcome/$workspaceId/providers"
          params={{ workspaceId }}
          className="text-sm font-medium text-accent underline-offset-4 hover:underline"
        >
          {t("addProvider.addKey")}
        </Link>
      ) : kind === "chatgpt" ? (
        <Codex workspaceId={workspaceId} onDone={onClose} />
      ) : (
        <ClaudeSetup workspaceId={workspaceId} />
      )}
    </section>
  );
}
