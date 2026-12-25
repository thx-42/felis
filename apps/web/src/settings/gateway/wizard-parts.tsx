import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { copyText } from "../../lib/clipboard.ts";
import { cn } from "../../lib/cn.ts";
import { Button } from "../../ui/button.tsx";
import { LineIcon } from "../../ui/line-icon.tsx";
import { PixLoader } from "../../ui/pix-loader.tsx";
import { glyphs } from "./glyphs.ts";
import type { WizardStep } from "./types.ts";

export function CopyButton({
  value,
  label,
  iconOnly = false,
  variant = "ghost",
}: {
  value: string;
  label?: string;
  iconOnly?: boolean;
  variant?: "ghost" | "secondary";
}) {
  const { t } = useTranslation("gateway");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();
  const accessible = label ?? t("wizard.copy");
  async function copy() {
    const result = await copyText(value);
    if (!result.ok) {
      setCopied(false);
      setError(result.error);
      return;
    }
    setError(undefined);
    setCopied(true);
  }
  if (iconOnly) {
    return (
      <>
        <Button
          variant="ghost"
          size="icon"
          aria-label={accessible}
          title={accessible}
          onClick={() => void copy()}
        >
          <LineIcon
            d={copied ? glyphs.check : glyphs.copy}
            className="size-4"
          />
        </Button>
        {error ? (
          <span role="alert" className="text-xs text-danger">
            {error}
          </span>
        ) : null}
      </>
    );
  }
  return (
    <>
      <Button variant={variant} size="sm" onClick={() => void copy()}>
        <LineIcon d={copied ? glyphs.check : glyphs.copy} className="size-4" />
        {copied ? t("wizard.copied") : accessible}
      </Button>
      {error ? (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      ) : null}
    </>
  );
}

export function CodeBlock({ code }: { code: string }) {
  return (
    <div className="flex items-center gap-[13px] rounded-sm border border-line-2 bg-raised px-[13px] py-[13px]">
      <span className="mono flex-1 text-[22px] tracking-[0.08em]">{code}</span>
      <CopyButton value={code} iconOnly />
    </div>
  );
}

export function Waiting({
  label,
  hint,
}: {
  label: string;
  hint?: string | undefined;
}) {
  return (
    <div className="flex flex-wrap items-center gap-[8px] text-[13px]">
      <PixLoader />
      <span className="shimmer">{label}</span>
      <span className="flex-1" />
      {hint === undefined ? null : <span className="t3">{hint}</span>}
    </div>
  );
}

export function VaultNote({ name }: { name?: string | undefined }) {
  const { t } = useTranslation("gateway");
  return (
    <span className="t3 inline-flex items-start gap-[5px] text-[13px]">
      <LineIcon d={glyphs.lock} className="mt-0.5 size-3.5 flex-none" />
      <span>
        {name ? t("wizard.vaultNote", { name }) : t("wizard.vaultNoteGeneric")}
      </span>
    </span>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  inputMode,
  mono = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: "text" | "tel";
  inputMode?: "text" | "tel";
  mono?: boolean;
}) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      <input
        className={cn("input", mono && "mono")}
        type={type}
        inputMode={inputMode}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export function SecretField({
  label,
  value,
  onChange,
  placeholder,
  vaultName,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  vaultName?: string | undefined;
}) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      <input
        type="password"
        className="input mono"
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
      <VaultNote name={vaultName} />
    </label>
  );
}

export function ExternalLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="btn btn-sm w-fit"
    >
      {children}
      <LineIcon d={glyphs.external} className="size-3.5" />
    </a>
  );
}

export function WarningBox({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-[8px] rounded-sm border border-line-2 px-[13px] py-[8px] text-[13px] text-ink-2">
      <LineIcon d={glyphs.warn} className="mt-0.5 size-4 flex-none text-warn" />
      <span>{children}</span>
    </div>
  );
}

export function SuccessNote({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-[8px] text-sm text-ok">
      <LineIcon d={glyphs.check} className="mt-0.5 size-4 flex-none" />
      <strong className="font-medium text-ink">{children}</strong>
    </div>
  );
}

export function StepList({
  steps,
  index,
}: {
  steps: readonly WizardStep[];
  index: number;
}) {
  return (
    <div className="flex flex-col gap-[5px]">
      {steps.map((step, position) => {
        const done = position < index;
        const now = position === index;
        return (
          <div
            key={step.id}
            className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-[13px] gap-y-[5px] py-[8px]"
          >
            <span
              className={cn(
                "grid size-[26px] place-items-center rounded-full border-[1.5px] text-[13px] font-semibold",
                done
                  ? "border-accent bg-accent text-accent-ink"
                  : now
                    ? "border-accent bg-accent-soft text-ink"
                    : "border-line-2 text-ink-3",
              )}
            >
              {done ? (
                <LineIcon
                  d={glyphs.check}
                  className="size-3.5 [stroke-width:2.6]"
                />
              ) : (
                position + 1
              )}
            </span>
            <h3
              className={cn(
                "pt-0.5 text-[15px] font-semibold",
                !now && "font-medium text-ink-2",
              )}
            >
              {step.title}
            </h3>
            {now ? (
              <div className="col-start-2 flex min-w-0 flex-col gap-[13px] pt-[5px] pb-2 text-sm">
                {step.content}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
