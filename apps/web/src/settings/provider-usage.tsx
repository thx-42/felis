import type { ProviderLimits, ProviderUsage } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { Button } from "../ui/button.tsx";
import { errorText } from "./errors.ts";
import { LimitField } from "./limit-field.tsx";
import { fieldText, parseAmount, parseWhole } from "./limits-model.ts";
import { useSetProviderLimits } from "./limits-queries.ts";

type Props = {
  workspaceId: string;
  usage: ProviderUsage;
  /** A subscription has no token prices (D-138). */
  subscription: boolean;
};

function Field(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("settings");
  return <LimitField {...props} placeholder={t("providerUsage.none")} />;
}

function LimitsFields({
  subscription,
  cap,
  price,
  input,
  output,
  onCap,
  onPrice,
  onInput,
  onOutput,
}: {
  subscription: boolean;
  cap: string;
  price: string;
  input: string;
  output: string;
  onCap: (value: string) => void;
  onPrice: (value: string) => void;
  onInput: (value: string) => void;
  onOutput: (value: string) => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <div
      className={`grid gap-3 ${subscription ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}
    >
      <Field label={t("providerUsage.capField")} value={cap} onChange={onCap} />
      {subscription ? (
        <Field
          label={t("providerUsage.monthlyPrice")}
          value={price}
          onChange={onPrice}
        />
      ) : (
        <>
          <Field
            label={t("providerUsage.inputPrice")}
            value={input}
            onChange={onInput}
          />
          <Field
            label={t("providerUsage.outputPrice")}
            value={output}
            onChange={onOutput}
          />
        </>
      )}
    </div>
  );
}

/** The cap, prices and subscription price of a provider, set by an owner. */
export function ProviderLimitsForm({
  onDone,
  ...props
}: Props & { onDone: () => void }) {
  const { t } = useTranslation("settings");
  const locale = currentLocale();
  const { usage, subscription } = props;
  const save = useSetProviderLimits(props.workspaceId, usage.providerId);
  const [cap, setCap] = useState(fieldText(usage.monthlyTokenCap, locale));
  const [input, setInput] = useState(
    fieldText(usage.inputPricePerMillion, locale),
  );
  const [output, setOutput] = useState(
    fieldText(usage.outputPricePerMillion, locale),
  );
  const [price, setPrice] = useState(
    fieldText(usage.monthlyPrice ?? null, locale),
  );
  const capParsed = parseWhole(cap);
  const inputParsed = subscription ? null : parseAmount(input);
  const outputParsed = subscription ? null : parseAmount(output);
  const priceParsed = subscription ? parseAmount(price) : undefined;
  const invalid =
    capParsed === undefined ||
    inputParsed === undefined ||
    outputParsed === undefined ||
    (subscription && priceParsed === undefined);
  const submit = () => {
    if (
      invalid ||
      capParsed === undefined ||
      inputParsed === undefined ||
      outputParsed === undefined
    )
      return;
    const limits: ProviderLimits = {
      monthlyTokenCap: capParsed,
      inputPricePerMillion: inputParsed,
      outputPricePerMillion: outputParsed,
      ...(subscription ? { monthlyPrice: priceParsed ?? null } : {}),
    };
    save.mutate(limits, { onSuccess: onDone });
  };
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <LimitsFields
        subscription={subscription}
        cap={cap}
        price={price}
        input={input}
        output={output}
        onCap={setCap}
        onPrice={setPrice}
        onInput={setInput}
        onOutput={setOutput}
      />
      {invalid ? (
        <p className="t3 text-xs">{t("providerUsage.invalid")}</p>
      ) : null}
      {save.isError ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(save.error)}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>
          {t("providerUsage.cancel")}
        </Button>
        <Button type="submit" size="sm" disabled={invalid || save.isPending}>
          {t("providerUsage.save")}
        </Button>
      </div>
    </form>
  );
}
