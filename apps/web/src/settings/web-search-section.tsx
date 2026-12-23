import {
  type WebSearchKey,
  type WebSearchProvider,
  webSearchProviders,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog, fieldClass } from "../app-views/form-dialog.tsx";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { errorText } from "./errors.ts";
import { AddTile, Badge, GroupHead } from "./kit.tsx";
import {
  useAddWebSearchKey,
  useDeleteWebSearchKey,
  useWebSearchKeys,
} from "./web-search-queries.ts";

/** Where a human gets a key for each service. */
const keyPages: Record<WebSearchProvider, string> = {
  exa: "https://dashboard.exa.ai/api-keys",
  tavily: "https://app.tavily.com/home",
  firecrawl: "https://www.firecrawl.dev/app/api-keys",
  parallel: "https://platform.parallel.ai/",
  tinyfish: "https://agent.tinyfish.ai/",
};

const providerColors: Record<WebSearchProvider, string> = {
  exa: "var(--series-1)",
  tavily: "var(--series-4)",
  firecrawl: "var(--series-2)",
  parallel: "var(--series-3)",
  tinyfish: "var(--series-other)",
};

const trashIcon = "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3";

function GripIcon({ muted = false }: { muted?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn("flex-none text-ink-3", muted && "opacity-30")}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />
      </svg>
    </span>
  );
}

function Row({
  title,
  color,
  detail,
  onDelete,
  deleting,
}: {
  title: string;
  color: string;
  detail: string;
  onDelete?: (() => void) | undefined;
  deleting?: boolean | undefined;
}) {
  const { t } = useTranslation("settings");
  return (
    <div className="flex min-h-[54px] items-center gap-3 border-line border-t px-3.5 py-2.5 first:border-t-0">
      <GripIcon muted={onDelete === undefined} />
      <Badge color={color} size={30}>
        {title.charAt(0).toUpperCase()}
      </Badge>
      <span className="flex min-w-0 flex-1 flex-col">
        <b className="truncate font-medium">{title}</b>
        <span className="t3 truncate text-[13px]">{detail}</span>
      </span>
      {onDelete === undefined ? null : (
        <Button
          size="icon"
          variant="ghost"
          disabled={deleting}
          aria-label={t("webSearch.deleteNamed", { name: title })}
          title={t("webSearch.delete")}
          onClick={onDelete}
        >
          <LineIcon d={trashIcon} className="size-4" />
        </Button>
      )}
    </div>
  );
}

function AddKeyDialog({
  workspaceId,
  taken,
  initial,
  onClose,
}: {
  workspaceId: string;
  taken: readonly WebSearchProvider[];
  initial?: WebSearchProvider | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation("settings");
  const add = useAddWebSearchKey(workspaceId);
  const free = webSearchProviders.filter((name) => !taken.includes(name));
  const [provider, setProvider] = useState<WebSearchProvider>(
    initial ?? free[0] ?? "exa",
  );
  const [apiKey, setApiKey] = useState("");
  return (
    <FormDialog
      wide
      title={t("webSearch.addTitle")}
      submitLabel={t("webSearch.addSubmit")}
      canSubmit={apiKey.trim().length >= 8}
      state={add}
      onSubmit={() =>
        add.mutate({ provider, apiKey: apiKey.trim() }, { onSuccess: onClose })
      }
      onClose={onClose}
    >
      <div className="flex flex-col gap-3.5">
        <div className="seg self-start">
          {free.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={name === provider}
              className={cn(name === provider && "on")}
              onClick={() => {
                add.reset();
                setProvider(name);
              }}
            >
              {t(`webSearch.providers.${name}`)}
            </button>
          ))}
        </div>
        <label className="field">
          <span className="label">{t("webSearch.apiKey")}</span>
          <input
            type="password"
            value={apiKey}
            autoComplete="off"
            maxLength={500}
            onChange={(event) => {
              add.reset();
              setApiKey(event.target.value);
            }}
            className={fieldClass}
          />
        </label>
        <a
          href={keyPages[provider]}
          target="_blank"
          rel="noreferrer"
          className="t3 text-sm underline"
        >
          {t("webSearch.getKey", {
            provider: t(`webSearch.providers.${provider}`),
          })}
        </a>
      </div>
    </FormDialog>
  );
}

/** The services agents search the web through, in the order they try them (D-275). */
export function WebSearchSection({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("settings");
  const keys = useWebSearchKeys(workspaceId);
  const remove = useDeleteWebSearchKey(workspaceId);
  const [adding, setAdding] = useState<WebSearchProvider | null>(null);
  const list: WebSearchKey[] = keys.data?.keys ?? [];
  const canAdd =
    keys.data?.canEdit === true && list.length < webSearchProviders.length;
  const free = webSearchProviders.filter(
    (name) => !list.some((key) => key.provider === name),
  );
  return (
    <>
      <p className="t3 max-w-[760px] text-sm">{t("webSearch.intro")}</p>
      {keys.isError ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(keys.error)}
        </p>
      ) : null}
      <div className="flex max-w-[760px] flex-col overflow-hidden rounded-lg border border-line bg-surface">
        {list.map((key) => (
          <Row
            key={key.id}
            title={t(`webSearch.providers.${key.provider}`)}
            color={providerColors[key.provider]}
            detail={t("webSearch.withKey")}
            onDelete={
              keys.data?.canEdit
                ? () => {
                    const name = t(`webSearch.providers.${key.provider}`);
                    if (
                      window.confirm(t("webSearch.deleteConfirm", { name }))
                    ) {
                      remove.mutate(key.id);
                    }
                  }
                : undefined
            }
            deleting={remove.isPending}
          />
        ))}
        <Row
          title={t("webSearch.freeTitle")}
          color="var(--series-other)"
          detail={t("webSearch.freeDetail")}
        />
      </div>
      {remove.isError ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(remove.error)}
        </p>
      ) : null}
      {canAdd && free.length > 0 ? (
        <section className="flex flex-col gap-3">
          <GroupHead title={t("webSearch.add")} />
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {free.map((name) => {
              const label = t(`webSearch.providers.${name}`);
              return (
                <AddTile
                  key={name}
                  face={
                    <Badge color={providerColors[name]} size={32}>
                      {label.charAt(0).toUpperCase()}
                    </Badge>
                  }
                  title={label}
                  hint={t("webSearch.obtain")}
                  onAdd={() => setAdding(name)}
                />
              );
            })}
          </div>
        </section>
      ) : null}
      {adding === null ? null : (
        <AddKeyDialog
          key={adding}
          workspaceId={workspaceId}
          taken={list.map((key) => key.provider)}
          initial={adding}
          onClose={() => setAdding(null)}
        />
      )}
    </>
  );
}
