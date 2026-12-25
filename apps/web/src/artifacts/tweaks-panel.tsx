import type { DesignToken, Tweak } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import type { DesignState } from "./design-queries.ts";
import { isHex, tokenGroups, tweakRead } from "./tweaks-model.ts";
import type { DesignOps } from "./use-design-ops.ts";
import { useLater } from "./use-later.ts";

type Send = (key: string, value: string, send: () => void) => void;

/** A colour: a swatch to pick with and its text. */
function ColorInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <span className="flex items-center gap-[5px]" style={{ width: 132 }}>
      {isHex(value) ? (
        <input
          type="color"
          aria-label={label}
          value={value}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
          className="size-6 flex-none rounded-full border-0 bg-transparent p-0"
        />
      ) : (
        <span
          aria-hidden="true"
          className="size-6 flex-none rounded-full border border-line-2"
          style={{ background: value }}
        />
      )}
      <input
        value={value}
        maxLength={80}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        className="m-inp min-w-0 flex-1"
      />
    </span>
  );
}

function TweakControl({
  tweak,
  value,
  onChange,
}: {
  tweak: Tweak;
  value: string;
  onChange: (value: string) => void;
}) {
  switch (tweak.type) {
    case "color":
      return (
        <ColorInput label={tweak.label} value={value} onChange={onChange} />
      );
    case "range":
      return (
        <span className="flex items-center gap-2" style={{ width: 132 }}>
          <input
            type="range"
            aria-label={tweak.label}
            min={tweak.min}
            max={tweak.max}
            step={tweak.step}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            className="min-w-0 flex-1"
            style={{ accentColor: "var(--accent)" }}
          />
          <span
            className="m-mono text-right text-xs"
            style={{ width: 44, color: "var(--ink-2)" }}
          >
            {value}
            {tweak.unit ?? ""}
          </span>
        </span>
      );
    case "enum":
      return (
        <span className="m-sgm flex">
          {tweak.options.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={value === option.value}
              className={cn(value === option.value && "m-on")}
              onClick={() => onChange(option.value)}
            >
              {option.label}
            </button>
          ))}
        </span>
      );
    case "toggle":
      return (
        <button
          type="button"
          role="switch"
          aria-checked={value === "on"}
          aria-label={tweak.label}
          className="m-sw"
          onClick={() => onChange(value === "on" ? "off" : "on")}
        />
      );
  }
}

function TokenRow({
  token,
  value,
  onChange,
}: {
  token: DesignToken;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="m-mkrow">
      <span className="truncate">{token.label}</span>
      {token.type === "color" ? (
        <ColorInput label={token.label} value={value} onChange={onChange} />
      ) : (
        <input
          value={value}
          maxLength={200}
          aria-label={token.label}
          onChange={(event) => onChange(event.target.value)}
          className="m-inp"
          style={{ width: 132 }}
        />
      )}
    </div>
  );
}

/** The settings the design exposes, then its tokens; each sent 300 ms after the last change. */
export function TweaksPanel({
  design,
  ops,
}: {
  design: DesignState;
  ops: DesignOps;
}) {
  const { t } = useTranslation("artifacts");
  const later = useLater(300);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const send: Send = (key, value, action) => {
    setDrafts((now) => ({ ...now, [key]: value }));
    later(key, () => {
      action();
      setDrafts((now) => {
        const { [key]: _sent, ...rest } = now;
        return rest;
      });
    });
  };
  const groups = tokenGroups(design.tokens);
  if (design.tweaks.length === 0 && groups.length === 0) {
    return <p className="m-panel-note">{t("design.tweaks.empty")}</p>;
  }
  return (
    <div className="m-mkprop">
      {design.tweaks.map((tweak) => (
        <div key={tweak.name} className="m-mkrow">
          <span className="truncate">{tweak.label}</span>
          <TweakControl
            tweak={tweak}
            value={
              drafts[`tweak:${tweak.name}`] ?? tweakRead(tweak, design.values)
            }
            onChange={(value) =>
              send(
                `tweak:${tweak.name}`,
                value,
                () => void ops.tweak(tweak.name, value),
              )
            }
          />
        </div>
      ))}
      {groups.map((group) => (
        <div key={group.type} className="m-mkprop">
          <small className="m-lb">{t(`design.tweaks.${group.type}`)}</small>
          {group.tokens.map((token) => (
            <TokenRow
              key={token.name}
              token={token}
              value={drafts[`token:${token.name}`] ?? token.value}
              onChange={(value) =>
                send(
                  `token:${token.name}`,
                  value,
                  () => void ops.token(token.name, value),
                )
              }
            />
          ))}
        </div>
      ))}
      {ops.error ? (
        <small role="alert" className="m-err-text">
          {t("design.failed", { detail: ops.error })}
        </small>
      ) : null}
    </div>
  );
}
