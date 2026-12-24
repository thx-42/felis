import {
  type PhoneLinkOpened,
  phoneLinkOpenedSchema,
  phoneLinkStateSchema,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { claimCode, formatCode, sendDecision } from "../auth/device-code.ts";
import { Box } from "../kit/bits.tsx";
import { Row } from "../kit/row.tsx";
import { api } from "../lib/api.ts";
import { Button } from "../ui/button.tsx";
import { QrCode } from "./gateway/qr-code.tsx";
import { PhoneRelay } from "./phone-relay.tsx";

const pollMs = 2000;

/** Opens in the phone app, even from the phone's own camera. */
function linkUrl({ code, relay }: PhoneLinkOpened): string {
  const query = new URLSearchParams({ origin: window.location.origin, code });
  if (relay !== null) {
    query.set("relay", relay.url);
    query.set("id", relay.id);
    query.set("key", relay.key);
  }
  return `felis://link?${query.toString()}`;
}

/** An address that means this very computer: no phone can go there. */
function isOnlyHere(): boolean {
  return ["localhost", "127.0.0.1"].includes(window.location.hostname);
}

/** The confirmation: the phone that answered the QR code, and its code. */
function Confirm({
  device,
  userCode,
  onDone,
}: {
  device: string;
  userCode: string;
  onDone: (linked: boolean) => void;
}) {
  const { t } = useTranslation("settings");
  const decide = useMutation({
    mutationFn: async (approve: boolean) => {
      // The code belongs to whoever claims it first: the owner, here.
      await claimCode(userCode);
      await sendDecision(userCode, approve);
      return approve;
    },
    onSuccess: onDone,
  });
  return (
    <>
      <div role="status">
        <Row
          title={t("phones.ask", { device })}
          text={t("phones.askDetail", { code: formatCode(userCode) })}
        />
      </div>
      {decide.isError ? (
        <p role="alert" className="m-err">
          {t("phones.failed")}
        </p>
      ) : null}
      <div className="m-two">
        <Button
          disabled={decide.isPending}
          onClick={() => decide.mutate(false)}
        >
          {t("phones.deny")}
        </Button>
        <Button
          variant="primary"
          disabled={decide.isPending}
          onClick={() => decide.mutate(true)}
        >
          {t("phones.approve")}
        </Button>
      </div>
    </>
  );
}

function OpenLink({
  link,
  onEnd,
}: {
  link: PhoneLinkOpened;
  onEnd: (message?: string) => void;
}) {
  const { t } = useTranslation("settings");
  const state = useQuery({
    queryKey: ["phone-link", link.code],
    queryFn: () => api(`/api/phone-links/${link.code}`, phoneLinkStateSchema),
    // Once a phone answered, only the owner's choice matters.
    refetchInterval: ({ state: { data, status } }) =>
      data?.claim || status === "error" ? false : pollMs,
    retry: false,
  });
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Below the fold on most screens: a cut QR code cannot be scanned.
    top.current?.scrollIntoView({ block: "center" });
  }, []);
  const claim = state.data?.claim;
  if (claim) {
    return (
      <Confirm
        {...claim}
        onDone={(linked) =>
          onEnd(
            linked ? t("phones.linked", { device: claim.device }) : undefined,
          )
        }
      />
    );
  }
  if (state.isError) {
    return (
      <>
        <p role="alert" className="m-err">
          {t("phones.expired")}
        </p>
        <Button onClick={() => onEnd()}>{t("phones.cancel")}</Button>
      </>
    );
  }
  return (
    <div ref={top} className="m-phlink">
      <QrCode value={linkUrl(link)} label={t("phones.qr")} />
      <p>{t("phones.scan")}</p>
      {link.relay === null && isOnlyHere() ? (
        <p role="alert" className="m-err">
          {t("phones.unreachable")}
        </p>
      ) : null}
      <Button size="sm" onClick={() => onEnd()}>
        {t("phones.cancel")}
      </Button>
    </div>
  );
}

/** Settings › Security: links the phone app by QR code (D-387). */
export function PhonesSection() {
  const { t } = useTranslation("settings");
  const queryClient = useQueryClient();
  const [link, setLink] = useState<PhoneLinkOpened>();
  const [message, setMessage] = useState<string>();
  const open = useMutation({
    mutationFn: () =>
      api("/api/phone-links", phoneLinkOpenedSchema, { method: "POST" }),
    onSuccess: setLink,
  });

  function end(text?: string) {
    setLink(undefined);
    setMessage(text);
    void queryClient.invalidateQueries({ queryKey: ["sessions"] });
  }

  return (
    <Box title={t("phones.title")}>
      {link === undefined ? (
        <>
          <div role={message ? "status" : undefined}>
            <Row
              title={message ?? t("phones.intro")}
              aside={
                <Button
                  size="sm"
                  disabled={open.isPending}
                  onClick={() => open.mutate()}
                >
                  {t("phones.link")}
                </Button>
              }
            />
          </div>
          {open.isError ? (
            <p role="alert" className="m-err">
              {t("phones.failed")}
            </p>
          ) : null}
        </>
      ) : (
        <OpenLink link={link} onEnd={end} />
      )}
      <PhoneRelay />
    </Box>
  );
}
