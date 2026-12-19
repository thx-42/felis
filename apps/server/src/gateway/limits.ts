import type { AccountLimit, Locale } from "@felis/shared";
import { translate } from "../i18n/i18n.ts";

export function limitsReply(locale: Locale, accounts: AccountLimit[]): string {
  if (!accounts.length)
    return translate(locale, "gateway:commands.noProviders");
  return accounts
    .map(({ name, windows, balance, unavailable }) => {
      const lines = windows.map(({ period, usedPercent }) =>
        translate(locale, "gateway:commands.used", {
          period: translate(locale, `gateway:commands.period.${period}`),
          percent: usedPercent,
        }),
      );
      if (balance)
        lines.push(
          translate(locale, "gateway:commands.left", {
            amount: `${balance.amount.toLocaleString(locale)} ${balance.currency}`,
          }),
        );
      if (unavailable || !lines.length)
        lines.push(translate(locale, "gateway:commands.noQuota"));
      return [
        translate(locale, "gateway:commands.account", { name }),
        ...lines,
      ].join("\n");
    })
    .join("\n\n");
}
