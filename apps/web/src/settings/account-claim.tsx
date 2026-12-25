import {
  type MemberClaimPreview,
  memberClaimedSchema,
  memberClaimPreviewSchema,
  memberClaimSchema,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, IconTile } from "../kit/bits.tsx";
import { FieldRow, Row } from "../kit/row.tsx";
import { api } from "../lib/api.ts";
import { Button } from "../ui/button.tsx";
import { errorText } from "./errors.ts";
import { networkName } from "./gateway/helpers.ts";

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
    <>
      <Row lead={<IconTile name="ppl" />} title={found.name} text={line} />
      <div className="m-flx pb-[13px]">
        <Button size="sm" variant="accent" disabled={busy} onClick={onConfirm}>
          {t("claim.confirm")}
        </Button>
        <Button size="sm" variant="ghost" onClick={onReject}>
          {t("claim.reject")}
        </Button>
      </div>
    </>
  );
}

/** The code typed, who it belongs to, and linking them. */
function useClaim() {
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
  return { code, setCode, claimed, setClaimed, preview, claim };
}

/** Six digits the agent gave on the messaging app: who it is, then link the account. */
export function AccountClaimSection() {
  const { t } = useTranslation("settings");
  const { code, setCode, claimed, setClaimed, preview, claim } = useClaim();
  const found = preview.data;
  function change(value: string) {
    setClaimed(false);
    setCode(value.replace(/\D/g, "").slice(0, 6));
  }
  return (
    <Box title={t("claim.title")}>
      <FieldRow
        title={t("claim.codeLabel")}
        text={t("claim.hint")}
        htmlFor="claim-code"
      >
        <input
          id="claim-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(event) => change(event.target.value)}
          className="m-mono m-code6"
        />
      </FieldRow>
      {code.length === 6 && preview.isPending ? (
        <p className="m-none">{t("claim.checking")}</p>
      ) : null}
      {preview.isError ? (
        <p role="alert" className="m-err">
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
        <p role="alert" className="m-err">
          {errorText(claim.error)}
        </p>
      ) : null}
      {claimed ? (
        <p role="status" className="m-none text-ok">
          {t("claim.done")}
        </p>
      ) : null}
    </Box>
  );
}
