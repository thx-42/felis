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
import { errorText } from "./errors.ts";
import { RowIcon, Section } from "./section.tsx";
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

function SearchIcon() {
  return (
    <span className="inline-flex size-7 flex-none items-center justify-center rounded-sm bg-raised">
      <RowIcon>
        <circle cx="11" cy="11" r="6" />
        <path d="m20 20-4.5-4.5" />
      </RowIcon>
    </span>
  );
}

function Row({
  title,
  detail,
  onDelete,
  deleting,
}: {
  title: string;
  detail: string;
  onDelete?: (() => void) | undefined;
  deleting?: boolean | undefined;
}) {
  const { t } = useTranslation("settings");
  return (
    <div className="row flex min-h-14 items-center gap-3 px-3">
      <SearchIcon />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{title}</span>
        <span className="t3 truncate text-xs">{detail}</span>
      </span>
      {onDelete ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={deleting}
          onClick={onDelete}
        >
          {t("webSearch.delete")}
        </Button>
      ) : null}
    </div>
  );
}

function AddKeyDialog({
  workspaceId,
  taken,
  onClose,
}: {
  workspaceId: string;
  taken: readonly WebSearchProvider[];
  onClose: () => void;
}) {
  const { t } = useTranslation("settings");
  const add = useAddWebSearchKey(workspaceId);
  const free = webSearchProviders.filter((name) => !taken.includes(name));
  const [provider, setProvider] = useState<WebSearchProvider>(free[0] ?? "exa");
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
  const [adding, setAdding] = useState(false);
  const list: WebSearchKey[] = keys.data?.keys ?? [];
  const canAdd =
    keys.data?.canEdit === true && list.length < webSearchProviders.length;
  return (
    <Section
      title={t("webSearch.title")}
      action={
        canAdd ? (
          <Button size="sm" variant="ghost" onClick={() => setAdding(true)}>
            {t("webSearch.add")}
          </Button>
        ) : null
      }
    >
      <p className="t3 text-sm">{t("webSearch.intro")}</p>
      {keys.isError ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(keys.error)}
        </p>
      ) : null}
      <div className="card px-1 py-2">
        {list.map((key) => (
          <Row
            key={key.id}
            title={t(`webSearch.providers.${key.provider}`)}
            detail={t("webSearch.withKey")}
            onDelete={
              keys.data?.canEdit ? () => remove.mutate(key.id) : undefined
            }
            deleting={remove.isPending}
          />
        ))}
        <Row
          title={t("webSearch.freeTitle")}
          detail={t("webSearch.freeDetail")}
        />
      </div>
      {remove.isError ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(remove.error)}
        </p>
      ) : null}
      {adding ? (
        <AddKeyDialog
          workspaceId={workspaceId}
          taken={list.map((key) => key.provider)}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </Section>
  );
}
