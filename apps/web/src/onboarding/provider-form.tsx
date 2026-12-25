import {
  type ApiKeyPreset,
  type CreateProvider,
  type ProviderPreset,
  providerSchema,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, api } from "../lib/api.ts";
import { buildProviderBody } from "./form.ts";

function ProviderFields({
  preset,
  baseUrl,
  apiKey,
  onBaseUrl,
  onApiKey,
}: {
  preset: ProviderPreset;
  baseUrl: string;
  apiKey: string;
  onBaseUrl: (value: string) => void;
  onApiKey: (value: string) => void;
}) {
  const { t } = useTranslation("onboarding");
  return (
    <>
      {preset === "openai-compatible" ? (
        <label htmlFor="provider-base-url" className="m-field">
          <span className="m-lb">{t("providers.baseUrlLabel")}</span>
          <input
            id="provider-base-url"
            type="url"
            value={baseUrl}
            onChange={(event) => onBaseUrl(event.target.value)}
            placeholder={t("providers.baseUrlPlaceholder")}
            autoComplete="off"
            className="m-fld"
          />
        </label>
      ) : null}
      <label htmlFor="provider-key" className="m-field">
        <span className="m-lb">{t("providers.apiKeyLabel")}</span>
        <input
          id="provider-key"
          type="password"
          value={apiKey}
          onChange={(event) => onApiKey(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          maxLength={500}
          className="m-fld m-mono"
        />
      </label>
    </>
  );
}

/** An API key (and an address for a compatible service), tested when added. */
export function ProviderForm({
  workspaceId,
  preset,
  onAdded,
  submitVariant = "accent",
}: {
  workspaceId: string;
  preset: ApiKeyPreset;
  onAdded: (providerId: string) => void;
  /** The first run gives the single blue key to « Continuer ». */
  submitVariant?: "accent" | "secondary";
}) {
  const { t } = useTranslation("onboarding");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [error, setError] = useState<string>();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (body: CreateProvider) =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/providers`,
        providerSchema,
        { body },
      ),
    onSuccess: async (provider) => {
      setApiKey("");
      setError(undefined);
      await queryClient.invalidateQueries({
        queryKey: ["providers", workspaceId],
      });
      onAdded(provider.id);
    },
  });
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    try {
      await mutation.mutateAsync(
        buildProviderBody({ preset, baseUrl, apiKey }),
      );
    } catch (failure) {
      setError(
        failure instanceof ApiError
          ? failure.message
          : failure instanceof Error
            ? failure.message
            : t("providers.testFailed"),
      );
    }
  }

  return (
    <form onSubmit={submit} className="m-form">
      <div className="m-pan">
        <div className="flex flex-col gap-[13px]">
          <ProviderFields
            preset={preset}
            baseUrl={baseUrl}
            apiKey={apiKey}
            onBaseUrl={setBaseUrl}
            onApiKey={setApiKey}
          />
          {error === undefined ? null : (
            <p role="alert" className="m-error">
              {error}
            </p>
          )}
          <button
            type="submit"
            className={submitVariant === "accent" ? "m-bt m-go" : "m-bt"}
            disabled={mutation.isPending || apiKey.trim() === ""}
          >
            {mutation.isPending
              ? t("providers.testing")
              : t("providers.submit")}
          </button>
        </div>
      </div>
    </form>
  );
}
