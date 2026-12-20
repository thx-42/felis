import {
  type MemberClaimPreview,
  memberClaimedSchema,
  memberClaimPreviewSchema,
  memberClaimSchema,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { errorText } from "./errors.ts";
import { networkName } from "./gateway/helpers.ts";
import { GroupHead } from "./kit.tsx";

function ClaimFound({
  found,
  busy,
  onConfirm,
  onReject,
}: {
  found: MemberClaimPreview;
  busy: boolean;
  onConfirm: () => void;
  onReject: () => void;
}) {
  const { t } = useTranslation("settings");
  const line = [
    found.workspaceName,
    found.roles.join(", "),
    found.networks.map(networkName).join(", "),
  ]
    .filter((part) => part !== "")
    .join(" · ");
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3 rounded-lg border border-line bg-surface px-3.5 py-3">
        <span
          aria-hidden="true"
          className="grid size-9 flex-none place-items-center rounded-full bg-raised font-semibold"
        >
          {found.name.trim().charAt(0).toLocaleUpperCase()}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <strong className="truncate text-sm font-semibold">
            {found.name}
          </strong>
          <span className="t3 truncate text-[13px]">{line}</span>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="accent" disabled={busy} onClick={onConfirm}>
          {t("claim.confirm")}
        </Button>
        <Button variant="ghost" onClick={onReject}>
          {t("claim.reject")}
        </Button>
      </div>
    </div>
  );
}

/** Six digits the agent gave on the messaging app: who it is, then link the account. */
export function AccountClaimSection() {
  const { t } = useTranslation("settings");
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
  const [claimed, setClaimed] = useState(false);
  const ready = code.length === 6 && !claimed;
  const preview = useQuery({
    queryKey: ["member-claim-preview", code],
    queryFn: () =>
      api("/api/member-claims/preview", memberClaimPreviewSchema, {
        method: "POST",
        body: memberClaimSchema.parse({ code }),
      }),
    enabled: ready,
    retry: false,
    // Each check counts toward the server's five tries: never check again by itself.
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const claim = useMutation({
    mutationFn: (value: string) =>
      api("/api/member-claims", memberClaimedSchema, {
        method: "POST",
        body: memberClaimSchema.parse({ code: value }),
      }),
    onSuccess: async () => {
      setClaimed(true);
      setCode("");
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
  const found = preview.data;
  function change(value: string) {
    setClaimed(false);
    setCode(value.replace(/\D/g, "").slice(0, 6));
  }
  return (
    <section className="flex min-w-0 flex-col">
      <GroupHead title={t("claim.title")} />
      <div className="card card-pad flex flex-col gap-3">
        <p className="t2 text-sm">{t("claim.hint")}</p>
        <Input
          inputMode="numeric"
          autoComplete="one-time-code"
          aria-label={t("claim.codeLabel")}
          maxLength={6}
          value={code}
          onChange={(event) => change(event.target.value)}
          className="mono max-w-[220px] text-center text-xl tracking-[0.3em]"
        />
        {code.length === 6 && preview.isPending ? (
          <p className="t3 text-sm">{t("claim.checking")}</p>
        ) : null}
        {preview.isError ? (
          <p role="alert" className="text-sm text-danger">
            {errorText(preview.error)}
          </p>
        ) : null}
        {found === undefined ? null : (
          <ClaimFound
            found={found}
            busy={claim.isPending}
            onConfirm={() => claim.mutate(code)}
            onReject={() => {
              claim.reset();
              change("");
            }}
          />
        )}
        {claim.isError ? (
          <p role="alert" className="text-sm text-danger">
            {errorText(claim.error)}
          </p>
        ) : null}
        {claimed ? (
          <p role="status" className="text-ok text-sm">
            {t("claim.done")}
          </p>
        ) : null}
      </div>
    </section>
  );
}
