import { z } from "@felis/shared";

/** What the phone app's web view offers the page, as `window.felisMobile`. */
const felisMobileSchema = z.object({
  openSettings: z.custom<() => void>((value) => typeof value === "function"),
});

export type FelisMobile = z.infer<typeof felisMobileSchema>;

/** The phone app around this page, or nothing in a browser. */
export function felisMobile(): FelisMobile | undefined {
  const found: unknown = Reflect.get(globalThis, "felisMobile");
  const parsed = felisMobileSchema.safeParse(found);
  return parsed.success ? parsed.data : undefined;
}
