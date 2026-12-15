import { defaultLocale } from "@felis/shared";
import { expect, test } from "vitest";
import { translate } from "../../i18n/i18n.ts";
import { verifyOptions } from "./access.ts";

test("verify passes felis's own minimal system prompt, not the SDK default", () => {
  const options = verifyOptions({
    configDir: "/tmp/felis-claude-test",
    token: "sk-ant-oat01-test",
    controller: new AbortController(),
  });
  expect(options.systemPrompt).toBe(
    translate(defaultLocale, "providers:prompts.accessCheck"),
  );
  expect(options.tools).toEqual([]);
  expect(options.settingSources).toEqual([]);
});
