import {
  type IngestionMode,
  ingestionModeSchema,
  ingestionModes,
  ingestionSchema,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Row } from "../kit/row.tsx";
import { api } from "../lib/api.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { Select } from "../ui/select.tsx";
import { base, type LibraryScope, scopeKey } from "./queries.ts";

/** Under the documents' key: an upload or a release refreshes it too. */
function useIngestion(scope: LibraryScope, reading: boolean) {
  const queryClient = useQueryClient();
  const key = ["library", ...scopeKey(scope), "documents"] as const;
  const url = `${base(scope)}/ingestion`;
  const state = useQuery({
    queryKey: [...key, "ingestion"],
    queryFn: () => api(url, ingestionSchema),
    refetchInterval: reading ? 3_000 : false,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  const setMode = useMutation({
    mutationFn: (mode: IngestionMode) =>
      api(url, ingestionSchema, { method: "PUT", body: { mode } }),
    onSettled: refresh,
  });
  const run = useMutation({
    mutationFn: () => api(`${url}/run`, ingestionSchema, { method: "POST" }),
    onSettled: refresh,
  });
  return { state, setMode, run };
}

/** When new files are classified, and a button for those still waiting. */
export function IngestionControls({
  scope,
  reading,
}: {
  scope: LibraryScope;
  reading: boolean;
}) {
  const { t } = useTranslation("rooms");
  const { state, setMode, run } = useIngestion(scope, reading);
  if (!state.data) return null;
  const { mode, waiting, canChange } = state.data;
  const failure = state.error ?? setMode.error ?? run.error;
  return (
    <>
      {failure ? <p role="alert">{errorText(failure)}</p> : null}
      {waiting > 0 ? (
        <div className="m-pan m-flx">
          <span className="m-gr">
            {t("library.files.ingestion.waiting", { count: waiting })}
          </span>
          <Button
            variant="secondary"
            disabled={run.isPending}
            onClick={() => run.mutate()}
          >
            {t("library.files.ingestion.run")}
          </Button>
        </div>
      ) : null}
      {canChange ? (
        <Row
          title={t("library.files.ingestion.label")}
          aside={
            <Select
              className="w-44"
              label={t("library.files.ingestion.label")}
              value={mode}
              options={ingestionModes.map((id) => ({
                id,
                label: t(`library.files.ingestion.${id}`),
              }))}
              disabled={setMode.isPending}
              onChange={(id) => setMode.mutate(ingestionModeSchema.parse(id))}
            />
          }
        />
      ) : null}
    </>
  );
}
