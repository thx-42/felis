import {
  type PhoneLinkOpened,
  phoneLinkOpenedSchema,
  phoneLinkStateSchema,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { claimCode, formatCode, sendDecision } from "../auth/device-code.ts";
import { api } from "../lib/api.ts";
import { Button } from "../ui/button.tsx";
import { QrCode } from "./gateway/qr-code.tsx";
import { GroupHead } from "./kit.tsx";

const pollMs = 2000;

/** Opens in the phone app, even from the phone's own camera. */
function linkUrl(code: string): string {
  const query = new URLSearchParams({ origin: window.location.origin, code });
  return `felis://link?${query.toString()}`;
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
    <div className="flex flex-col gap-3">
      <div role="status">
        <p className="font-medium">{t("phones.ask", { device })}</p>
        <p className="t2 text-sm">
          {t("phones.askDetail", { code: formatCode(userCode) })}
        </p>
      </div>
      {decide.isError ? (
        <p role="alert" className="text-sm text-danger">
          {t("phones.failed")}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button
          variant="secondary"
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
    </div>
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
      <div className="flex flex-col gap-3">
        <p role="alert" className="text-sm">
          {t("phones.expired")}
        </p>
        <Button variant="secondary" onClick={() => onEnd()}>
          {t("phones.cancel")}
        </Button>
      </div>
    );
  }
  return (
    <div ref={top} className="flex flex-wrap items-center gap-5">
      <QrCode value={linkUrl(link.code)} label={t("phones.qr")} />
      <div className="flex min-w-[180px] flex-1 flex-col items-start gap-3">
        <p className="text-sm">{t("phones.scan")}</p>
        <Button variant="ghost" size="sm" onClick={() => onEnd()}>
          {t("phones.cancel")}
        </Button>
      </div>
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
    <section className="flex min-w-0 flex-col sm:col-span-2 xl:col-span-3">
      <GroupHead title={t("phones.title")} />
      <div className="card card-pad flex flex-col gap-3">
        {link === undefined ? (
          <>
            <p className="t2 text-sm" role={message ? "status" : undefined}>
              {message ?? t("phones.intro")}
            </p>
            {open.isError ? (
              <p role="alert" className="text-sm text-danger">
                {t("phones.failed")}
              </p>
            ) : null}
            <Button
              variant="secondary"
              className="self-start"
              disabled={open.isPending}
              onClick={() => open.mutate()}
            >
              {t("phones.link")}
            </Button>
          </>
        ) : (
          <OpenLink link={link} onEnd={end} />
        )}
      </div>
    </section>
  );
}
