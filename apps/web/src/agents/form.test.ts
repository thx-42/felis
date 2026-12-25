import { agentAppearanceSchema, updateAgentSchema } from "@felis/shared";
import { expect, test } from "vitest";
import { buildUpdateInput } from "./form.ts";

const appearance = agentAppearanceSchema.parse({ hue: 210, pattern: "patch" });

test("builds a PUT body that satisfies updateAgentSchema", () => {
  const body = buildUpdateInput({
    name: "  Miso  ",
    title: " Assistant voyages ",
    description: "  Un chat agent  ",
    provider: "deepseek",
    model: "deepseek-chat",
    effort: "",
    effortMax: "high",
    idleReview: "active",
    initiativeWhen: null,
    quietNights: false,
    memoryRoom: "medium" as const,
    statusShown: "auto" as const,
    statusNote: "",
    body: "Tu es Miso.",
    appearance,
  });

  expect(body.name).toBe("Miso");
  expect(body.title).toBe("Assistant voyages");
  expect(body.description).toBe("Un chat agent");
  expect(updateAgentSchema.safeParse(body).success).toBe(true);
});

test("rejects an empty name", () => {
  const body = buildUpdateInput({
    name: "   ",
    title: "",
    description: "",
    provider: "deepseek",
    model: "deepseek-chat",
    effort: "",
    effortMax: "high",
    idleReview: "active",
    initiativeWhen: null,
    quietNights: false,
    memoryRoom: "medium" as const,
    statusShown: "auto" as const,
    statusNote: "",
    body: "",
    appearance,
  });
  expect(updateAgentSchema.safeParse(body).success).toBe(false);
});

test("keeps the description to one line", () => {
  const body = buildUpdateInput({
    name: "Miso",
    title: "",
    description: "Une ligne\npuis une autre",
    provider: "deepseek",
    model: "deepseek-chat",
    effort: "",
    effortMax: "high",
    idleReview: "active",
    initiativeWhen: null,
    quietNights: false,
    memoryRoom: "medium" as const,
    statusShown: "auto" as const,
    statusNote: "",
    body: "",
    appearance,
  });
  expect(updateAgentSchema.safeParse(body).success).toBe(false);
});

test("sends the effort, and its cap only in auto", () => {
  const form = {
    name: "Miso",
    title: "",
    description: "",
    provider: "deepseek",
    model: "deepseek-chat",
    idleReview: "discreet" as const,
    initiativeWhen: null,
    quietNights: false,
    memoryRoom: "medium" as const,
    statusShown: "auto" as const,
    statusNote: "",
    body: "",
    appearance,
  };
  const auto = buildUpdateInput({
    ...form,
    effort: "auto",
    effortMax: "medium",
  });
  expect(auto).toMatchObject({ effort: "auto", effortMax: "medium" });
  const fixed = buildUpdateInput({ ...form, effort: "high", effortMax: "low" });
  expect(fixed.effort).toBe("high");
  expect(fixed).not.toHaveProperty("effortMax");
  const none = buildUpdateInput({ ...form, effort: "", effortMax: "low" });
  expect(none).not.toHaveProperty("effort");
  expect(updateAgentSchema.safeParse(auto).success).toBe(true);
});
