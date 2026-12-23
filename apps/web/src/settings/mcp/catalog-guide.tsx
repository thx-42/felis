import { useState } from "react";
import { useTranslation } from "react-i18next";
import { copyText } from "../../lib/clipboard.ts";
import { Button } from "../../ui/button.tsx";

type Step = { key: string; href?: string };

const googleApis = [
  "gmail",
  "gmailmcp",
  "drive",
  "drivemcp",
  "calendar-json",
  "calendarmcp",
]
  .map((name) => `${name}.googleapis.com`)
  .join(",");

/** What to do on the service's side, in order, with the page of each step. */
const guides: Record<string, Step[]> = {
  github: [
    {
      key: "github.create",
      href: "https://github.com/settings/personal-access-tokens/new",
    },
    { key: "github.rights" },
    { key: "github.paste" },
  ],
  google: [
    {
      key: "google.apis",
      href: `https://console.cloud.google.com/flows/enableapi?apiid=${googleApis}`,
    },
    {
      key: "google.audience",
      href: "https://console.cloud.google.com/auth/audience",
    },
    {
      key: "google.client",
      href: "https://console.cloud.google.com/auth/clients/create",
    },
    { key: "google.paste" },
  ],
};

/** Client secrets are only configured here; the service asks for this URL. */
export function CallbackUrl() {
  const { t } = useTranslation("mcp");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string>();
  const url = `${window.location.origin}/api/mcp/oauth/callback`;
  const copy = async () => {
    const result = await copyText(url);
    if (!result.ok) {
      setCopied(false);
      setCopyError(result.error);
      return;
    }
    setCopyError(undefined);
    setCopied(true);
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-ink-3">{t("catalog.guide.callback")}</span>
        <code className="mono text-xs break-all">{url}</code>
        <Button type="button" variant="secondary" onClick={() => void copy()}>
          {copied ? t("catalog.guide.copied") : t("catalog.guide.copy")}
        </Button>
      </div>
      {copyError ? (
        <p role="alert" className="text-xs text-danger">
          {copyError}
        </p>
      ) : null}
    </>
  );
}

export function CatalogGuide({ official }: { official: string }) {
  const { t } = useTranslation("mcp");
  const steps = guides[official];
  if (!steps) return null;
  return (
    <div className="flex flex-col gap-2">
      <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm">
        {steps.map((step) => (
          <li key={step.key}>
            {t(`catalog.guide.${step.key}` as "catalog.guide.copy")}{" "}
            {step.href ? (
              <a
                href={step.href}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-accent underline"
              >
                {t("catalog.guide.open")}
              </a>
            ) : null}
          </li>
        ))}
      </ol>
      {official === "google" ? <CallbackUrl /> : null}
    </div>
  );
}
