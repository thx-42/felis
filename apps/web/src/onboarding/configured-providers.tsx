import type { Provider } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { BrandLogo } from "../models/brand-logo.tsx";
import { providerBrand } from "../models/provider-brand.ts";
import { errorText } from "../settings/errors.ts";
import { PendingLogin } from "../settings/subscription-connection.tsx";
import {
  useRestartChatgptLogin,
  useSubscriptionStatus,
} from "../settings/subscription-queries.ts";
import { Button } from "../ui/button.tsx";
import { useModels } from "./queries.ts";

type Tone = "ok" | "wait" | "off";

function Row({
  provider,
  tone,
  state,
  onOpen,
  children,
}: {
  provider: Provider;
  tone: Tone;
  state: string;
  /** In the list: the row opens its card, which holds the details. */
  onOpen: (() => void) | undefined;
  children?: React.ReactNode;
}) {
  const { brand, label } = providerBrand(provider.preset);
  const named = [provider.preset, label].includes(provider.name);
  const head = (
    <>
      <span
        aria-hidden="true"
        className="mono grid size-9 flex-none place-items-center rounded-[9px] bg-raised text-base"
      >
        {brand === null ? "{}" : <BrandLogo brand={brand} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">
          {named ? label : `${label} · ${provider.name}`}
        </span>
        <span className="t3 block truncate text-xs">{state}</span>
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "size-2 flex-none rounded-full",
          tone === "ok" ? "bg-ok" : tone === "wait" ? "bg-warn" : "bg-line-2",
        )}
      />
    </>
  );
  return (
    <li className="flex flex-col gap-3 rounded-md border border-line bg-panel p-3">
      {onOpen === undefined ? (
        <>
          <div className="flex items-center gap-3">{head}</div>
          {children}
        </>
      ) : (
        <button
          type="button"
          onClick={onOpen}
          className="flex cursor-pointer items-center gap-3 text-left"
        >
          {head}
        </button>
      )}
    </li>
  );
}

/** A provider reached by a key, or Claude: usable as soon as it is saved. */
function SavedRow({
  provider,
  onOpen,
}: {
  provider: Provider;
  onOpen: (() => void) | undefined;
}) {
  const { t } = useTranslation("onboarding");
  const models = useModels(provider.id).data?.models;
  return (
    <Row
      provider={provider}
      onOpen={onOpen}
      tone="ok"
      state={
        models === undefined
          ? t("providers.state.connected")
          : t("providers.state.models", { count: models.length })
      }
    />
  );
}

/** ChatGPT: a code to type until it is signed in. */
function ChatgptRow({
  workspaceId,
  provider,
  onOpen,
}: {
  workspaceId: string;
  provider: Provider;
  onOpen: (() => void) | undefined;
}) {
  const { t } = useTranslation("onboarding");
  const { t: tSettings } = useTranslation("settings");
  const status = useSubscriptionStatus(provider.id);
  const restart = useRestartChatgptLogin(workspaceId, provider.id);
  const data = status.data;
  const failure = status.error ?? restart.error;
  const connected = data?.state === "connected";
  const broken = data?.state === "error" || data?.state === "disconnected";
  return (
    <Row
      provider={provider}
      onOpen={onOpen}
      tone={connected ? "ok" : broken ? "off" : "wait"}
      state={
        connected
          ? (data.email ?? t("providers.state.connected"))
          : broken
            ? t("providers.state.disconnected")
            : t("providers.state.waiting")
      }
    >
      {data?.state === "pending" ? <PendingLogin login={data.login} /> : null}
      {data?.state === "error" ? (
        <p role="alert" className="text-sm text-danger">
          {data.message}
        </p>
      ) : null}
      {broken ? (
        <Button size="sm" onClick={() => restart.mutate()}>
          {tSettings("providerCard.connect")}
        </Button>
      ) : null}
      {failure ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(failure)}
        </p>
      ) : null}
    </Row>
  );
}

export function ConfiguredProviders({
  workspaceId,
  providers,
  onOpen,
}: {
  workspaceId: string;
  providers: Provider[];
  onOpen?: (providerId: string) => void;
}) {
  const open = (id: string) => onOpen && (() => onOpen(id));
  const { t } = useTranslation("onboarding");
  if (providers.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="eyebrow">{t("providers.existing")}</h2>
      <ul className="flex flex-col gap-2">
        {providers.map((provider) =>
          provider.preset === "chatgpt" ? (
            <ChatgptRow
              key={provider.id}
              workspaceId={workspaceId}
              provider={provider}
              onOpen={open(provider.id)}
            />
          ) : (
            <SavedRow
              key={provider.id}
              provider={provider}
              onOpen={open(provider.id)}
            />
          ),
        )}
      </ul>
    </section>
  );
}
