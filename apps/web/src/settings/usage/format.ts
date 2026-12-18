import { currentLocale } from "../../i18n/i18n.ts";

/** "48,2 M", "812 k", "640": tokens, short. */
export function tokensText(value: number): string {
  return new Intl.NumberFormat(currentLocale(), {
    notation: "compact",
    maximumFractionDigits: value >= 1e6 ? 1 : 0,
  }).format(value);
}

/** Dollars: cents under a hundred, whole above. */
export function moneyText(value: number): string {
  const format = (amount: number) =>
    new Intl.NumberFormat(currentLocale(), {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: amount < 100 ? 2 : 0,
      minimumFractionDigits: amount < 100 ? 2 : 0,
    }).format(amount);
  // A few cents' worth must not read as free.
  return value > 0 && value < 0.01 ? `< ${format(0.01)}` : format(value);
}

/** The colour of the n-th provider in the charts; past four, they share grey. */
export function seriesColor(index: number): string {
  return index < 4 ? `var(--series-${index + 1})` : "var(--series-other)";
}

/** A date at the start of a bucket: "18 déc." for a day, "déc." for a month. */
/** A bucket's day or month, read on the workspace's clock like the report. */
export function bucketText(
  start: string,
  monthly: boolean,
  timeZone: string,
): string {
  return new Date(start).toLocaleDateString(
    currentLocale(),
    monthly
      ? { month: "short", timeZone }
      : { day: "numeric", month: "short", timeZone },
  );
}
