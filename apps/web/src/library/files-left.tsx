import { ingestionSchema } from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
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
  const run = useMutation({
    mutationFn: () => api(`${url}/run`, ingestionSchema, { method: "POST" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  return { state, run };
}

/** Files are read by themselves; a button asks again for those left behind. */
export function FilesLeft({
  scope,
  reading,
}: {
  scope: LibraryScope;
  reading: boolean;
}) {
  const { t } = useTranslation("rooms");
  const { state, run } = useIngestion(scope, reading);
  if (!state.data) return null;
  const { waiting } = state.data;
  const failure = state.error ?? run.error;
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
    </>
  );
}
