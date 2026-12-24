import {
  type RelaySettings,
  type RelayState,
  relayStateSchema,
  relayUrlSchema,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Switch } from "../kit/controls.tsx";
import { FieldRow, Row } from "../kit/row.tsx";
import { ApiError, api } from "../lib/api.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { errorText } from "./errors.ts";

const path = "/api/instance/relay";
const queryKey = ["instance-relay"];
const connectingPollMs = 2000;

/** Another relay than felis's own, for whoever runs one. */
function AddressForm({
  url,
  defaultUrl,
  busy,
  onSave,
}: Pick<RelayState, "url" | "defaultUrl"> & {
  busy: boolean;
  onSave: (url: string | null) => void;
}) {
  const { t } = useTranslation("settings");
  const id = useId();
  const [typed, setTyped] = useState(url ?? "");
  const address = relayUrlSchema.safeParse(typed);
  const empty = typed.trim() === "";
  const wrong = !empty && !address.success;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!wrong) onSave(empty || !address.success ? null : address.data);
  }
  return (
    <form onSubmit={submit}>
      <FieldRow
        htmlFor={id}
        title={t("phones.relay.address")}
        text={t("phones.relay.addressDetail")}
        tall
      >
        <Input
          id={id}
          value={typed}
          placeholder={defaultUrl ?? "wss://relay.example.com"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={wrong}
          onChange={(event) => setTyped(event.target.value)}
        />
      </FieldRow>
      {wrong ? (
        <p role="alert" className="m-err">
          {t("phones.relay.badAddress")}
        </p>
      ) : null}
      {typed === (url ?? "") ? null : (
        <Button
          type="submit"
          size="sm"
          variant="primary"
          disabled={wrong || busy}
        >
          {t("phones.relay.save")}
        </Button>
      )}
    </form>
  );
}

function useRelay() {
  const client = useQueryClient();
  const state = useQuery({
    queryKey,
    queryFn: () => api(path, relayStateSchema),
    refetchInterval: ({ state: { data } }) =>
      data?.status === "connecting" ? connectingPollMs : false,
    // Anybody but the administrator is refused: asking again changes nothing.
    retry: (count, error) => !(error instanceof ApiError) && count < 2,
  });
  const save = useMutation({
    mutationFn: (body: RelaySettings) =>
      api(path, relayStateSchema, { method: "PUT", body }),
    onSuccess: (next) => client.setQueryData(queryKey, next),
  });
  return { state: state.data, save };
}

/** How phones reach this felis from anywhere: its administrator's choice. */
export function PhoneRelay() {
  const { t } = useTranslation("settings");
  const { state, save } = useRelay();
  if (state === undefined) return null;
  const { enabled, url, defaultUrl, status } = state;
  return (
    <>
      <Row
        title={t("phones.relay.title")}
        text={t(`phones.relay.${status}`)}
        aside={
          <Switch
            label={t("phones.relay.title")}
            checked={enabled}
            disabled={save.isPending}
            onChange={(next) => save.mutate({ enabled: next, url })}
          />
        }
      />
      {enabled && status !== "direct" ? (
        <AddressForm
          key={url}
          url={url}
          defaultUrl={defaultUrl}
          busy={save.isPending}
          onSave={(next) => save.mutate({ enabled, url: next })}
        />
      ) : null}
      {save.isError ? (
        <p role="alert" className="m-err">
          {errorText(save.error)}
        </p>
      ) : null}
    </>
  );
}
