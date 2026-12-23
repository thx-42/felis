import { type PhoneVoice, z } from "@felis/shared";

const aFunction = (value: unknown) => typeof value === "function";
const voiceFunctions = [
  "voice",
  "installVoice",
  "removeVoice",
  "onVoice",
  "transcribe",
  "read",
  "stopReading",
];

/** What the phone app's web view offers the page, as `window.felisMobile`. */
const felisMobileSchema = z.object({
  openSettings: z.custom<() => void>(aFunction),
  /** Absent from apps older than the voice. */
  voice: z
    .custom<PhoneVoice>(
      (value) =>
        typeof value === "object" &&
        value !== null &&
        voiceFunctions.every((name) => aFunction(Reflect.get(value, name))),
    )
    .optional(),
});

export type FelisMobile = z.infer<typeof felisMobileSchema>;

/** The phone app around this page, or nothing in a browser. */
export function felisMobile(): FelisMobile | undefined {
  const found: unknown = Reflect.get(globalThis, "felisMobile");
  const parsed = felisMobileSchema.safeParse(found);
  return parsed.success ? parsed.data : undefined;
}
