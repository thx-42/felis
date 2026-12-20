import { type Intake, intakeSchema, intakeViewSchema } from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.ts";
import { base } from "../library/queries.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";

const intakeKey = (workspaceId: string) => ["library", workspaceId, "intake"];

export function useIntake(workspaceId: string) {
  return useQuery({
    queryKey: intakeKey(workspaceId),
    refetchInterval: 60000,
    queryFn: () => api(`${base(workspaceId)}/intake`, intakeViewSchema),
  });
}

export function useSaveIntake(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (config: Intake) =>
      api(`${base(workspaceId)}/intake`, intakeViewSchema, {
        method: "PUT",
        body: intakeSchema.parse(config),
      }),
    onSuccess: (view) => {
      client.setQueryData(intakeKey(workspaceId), view);
      return client.invalidateQueries({
        queryKey: ["library", workspaceId, "dossiers"],
      });
    },
  });
}

export function RetryIntake({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("manage");
  const client = useQueryClient();
  const retry = useMutation({
    mutationFn: () =>
      api(`${base(workspaceId)}/intake/retry`, intakeViewSchema, {
        method: "POST",
      }),
    onSuccess: (view) => client.setQueryData(intakeKey(workspaceId), view),
  });
  return (
    <div>
      <Button
        size="sm"
        variant="ghost"
        disabled={retry.isPending}
        onClick={() => retry.mutate()}
      >
        {t("general.ingest.intake.retry")}
      </Button>
      {retry.error ? <span role="alert">{errorText(retry.error)}</span> : null}
    </div>
  );
}
