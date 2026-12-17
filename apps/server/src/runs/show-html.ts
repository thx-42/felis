import type { Locale } from "@felis/shared";
import { z } from "zod";
import { inlineScripts } from "../artifacts/page-check.ts";
import { checkScript } from "../artifacts/script-check.ts";
import { translate } from "../i18n/i18n.ts";
import { buildShowHtmlInput } from "./card-inputs.ts";

// Descriptions do not change validation: any locale's schema will do.
const showHtmlInput = buildShowHtmlInput("fr");

/**
 * The `<script>` of a `show_html` page that would not run at all. Only syntax
 * is checked: the frame allows `felis.send` and its CDN, which the artifact
 * rules for requests and storage do not describe.
 */
export function htmlScriptProblems(html: string, locale: Locale): string[] {
  const { inline, mapped } = inlineScripts(html);
  return inline.flatMap((script, index) =>
    checkScript({
      where: `<script> ${index + 1}`,
      code: script.code,
      module: script.module,
      mapped,
    })
      .filter((problem) => problem.key === "artifacts:check.syntax")
      .map((problem) => translate(locale, problem.key, problem.params)),
  );
}

/** Why a `show_html` call shows nothing, for the model to fix it. */
export function htmlRefused(
  input: unknown,
  locale: Locale,
): string | undefined {
  const parsed = showHtmlInput.safeParse(input);
  if (!parsed.success) {
    return translate(locale, "runs:tools.htmlRefused", {
      problem: z.prettifyError(parsed.error).slice(0, 2000),
    });
  }
  const problems = htmlScriptProblems(parsed.data.html, locale);
  if (problems.length === 0) return undefined;
  return translate(locale, "runs:tools.htmlRefused", {
    problem: problems.join("\n").slice(0, 2000),
  });
}
