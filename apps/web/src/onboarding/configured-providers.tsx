import type { Provider } from "@felis/shared";
import type { ReactNode } from "react";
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
import { useModels } from "./queries.ts";

type Tone = "ok" | "wait" | "off";

function Brand({ preset }: { preset: Provider["preset"] }) {
  const { brand } = providerBrand(preset);
  return (
    <span aria-hidden="true" className="m-ic">
      {brand === null ? "{}" : <BrandLogo brand={brand} />}
    </span>
  );
}

function RowHead({
  provider,
  tone,
  state,
}: {
  provider: Provider;
  tone: Tone;
  state: string;
}) {
  const { t } = useTranslation("onboarding");
  const { label } = providerBrand(provider.preset);
  const named = [provider.preset, label].includes(provider.name);
  return (
    <>
      <Brand preset={provider.preset} />
      <span className="m-tx">
        <b>{named ? label : `${label} · ${provider.name}`}</b>
        <p>{state}</p>
      </span>
      {tone === "ok" ? (
        <span className="m-pc2 m-g">{t("providers.state.ready")}</span>
      ) : (
        <span
          aria-hidden="true"
          className={cn("m-dot", tone === "wait" && "bg-warn")}
        />
      )}
    </>
  );
}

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
  onOpen: (() => void) | undefined;
  children?: ReactNode;
}) {
  return (
    <li className="m-prow-item">
      {onOpen === undefined ? (
        <div className="m-row m-prow">
          <RowHead provider={provider} tone={tone} state={state} />
        </div>
      ) : (
        <button type="button" onClick={onOpen} className="m-row m-prow">
          <RowHead provider={provider} tone={tone} state={state} />
        </button>
      )}
      {children === undefined ? null : (
        <div className="m-prow-extra">{children}</div>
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
        <p role="alert" className="m-error">
          {data.message}
        </p>
      ) : null}
      {broken ? (
        <button
          type="button"
          className="m-bt m-sm"
          onClick={() => restart.mutate()}
        >
          {tSettings("providerCard.connect")}
        </button>
      ) : null}
      {failure ? (
        <p role="alert" className="m-error">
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
    <section aria-label={t("providers.existing")} className="m-psec">
      <h2 className="sr-only">{t("providers.existing")}</h2>
      <ul className="m-box m-plist">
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
