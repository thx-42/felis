import {
  type AgentAppearance,
  type CreateProvider,
  type CreateWorkspace,
  createProviderSchema,
  createWorkspaceSchema,
  type ProviderPreset,
} from "@felis/shared";
import { i18n } from "../i18n/i18n.ts";

/** Time zones offered by the picker, UTC first then alphabetical. */
export function timeZones(): string[] {
  return ["UTC", ...Intl.supportedValuesOf("timeZone")];
}

/** The browser's time zone, or UTC when it is not in the supported list. */
export function detectedTimeZone(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return timeZones().includes(zone) ? zone : "UTC";
}

/** Validates the workspace form with the shared schema before sending it. */
export function buildWorkspaceBody(input: {
  name: string;
  icon: string;
  cat?: AgentAppearance;
  locale: string;
  timezone: string;
  color?: string;
}): CreateWorkspace {
  const parsed = createWorkspaceSchema.safeParse({
    name: input.name,
    icon: input.icon,
    ...(input.cat && { cat: input.cat }),
    locale: input.locale,
    timezone: input.timezone,
    ...(input.color === undefined ? {} : { color: input.color }),
  });
  if (!parsed.success) {
    throw new Error(i18n.t("onboarding:form.invalidWorkspace"));
  }
  return parsed.data;
}

/** Validates a provider form; the key never leaves this request body. */
export function buildProviderBody(input: {
  preset: ProviderPreset;
  baseUrl: string;
  apiKey: string;
}): CreateProvider {
  const baseUrl = input.baseUrl.trim();
  const withBaseUrl = input.preset === "openai-compatible" && baseUrl !== "";
  const parsed = createProviderSchema.safeParse({
    preset: input.preset,
    apiKey: input.apiKey.trim(),
    ...(withBaseUrl ? { baseUrl } : {}),
  });
  if (!parsed.success) {
    const baseUrlIssue = parsed.error.issues.some(
      (issue) => issue.path[0] === "baseUrl",
    );
    throw new Error(
      i18n.t(
        baseUrlIssue
          ? "onboarding:form.invalidBaseUrl"
          : "onboarding:form.invalidApiKey",
      ),
    );
  }
  return parsed.data;
}
