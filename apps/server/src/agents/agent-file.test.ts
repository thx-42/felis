import { agentAppearanceSchema } from "@felis/shared";
import { expect, test } from "vitest";
import { AppError } from "../errors.ts";
import { buildAskInput } from "../runs/card-inputs.ts";
import { parseAgentFile, serializeAgentFile } from "./agent-file.ts";
import { createDefaultAgent } from "./default-agent.ts";
import { changedLook } from "./try-on.ts";

const documentedBody =
  "Tu es Minou, l'assistant du workspace.\nTu tutoies l'utilisateur.\n";
const documented = `---
handle: minou            # zone de pouvoir
provider: opencode-go    # zone de pouvoir
model: deepseek-v4.1-flash
name: Minou
description: Assistant généraliste du workspace
appearance: { hue: 24, pattern: stripes }
---
${documentedBody}`;

function parseError(content: string): AppError {
  try {
    parseAgentFile(content);
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  }
  throw new Error("parseAgentFile aurait dû lever une AppError");
}

test("reads the documented agent, ignores comments and round-trips", () => {
  const file = parseAgentFile(documented);
  expect(file).toEqual({
    header: {
      handle: "minou",
      provider: "opencode-go",
      model: "deepseek-v4.1-flash",
      name: "Minou",
      description: "Assistant généraliste du workspace",
      appearance: agentAppearanceSchema.parse({ hue: 24, pattern: "stripes" }),
    },
    body: documentedBody,
  });
  expect(parseAgentFile(serializeAgentFile(file))).toEqual(file);
});

test("accepts CRLF line endings", () => {
  const crlf = documented.replace(/\n/g, "\r\n");
  expect(parseAgentFile(crlf)).toEqual(parseAgentFile(documented));
});

test("keeps a later --- inside the body", () => {
  const body = "Avant\n\n---\n\nAprès";
  const file = parseAgentFile(documented.replace(documentedBody, body));
  expect(file.body).toBe(body);
});

test("rejects a file without a YAML header", () => {
  const error = parseError("Tu es Minou");
  expect(error.code).toBe("AGENT_FILE_INVALID");
  expect(error.message).toMatch(/en-tête YAML est absent/);
});

test("rejects an unclosed YAML header", () => {
  const error = parseError("---\nhandle: minou\ncorps sans fermeture");
  expect(error.code).toBe("AGENT_FILE_INVALID");
  expect(error.message).toMatch(/n'est pas fermé/);
});

test("rejects invalid YAML", () => {
  const error = parseError('---\nhandle: "minou\n---\ncorps');
  expect(error.code).toBe("AGENT_FILE_INVALID");
  expect(error.message).toMatch(/en-tête YAML est invalide/);
});

test("rejects an unresolved YAML alias", () => {
  const error = parseError(documented.replace("name: Minou", "name: *nobody"));
  expect(error.code).toBe("AGENT_FILE_INVALID");
});

test("rejects an unknown header field", () => {
  const error = parseError(
    documented.replace("name: Minou", "name: Minou\nowner: teo"),
  );
  expect(error.code).toBe("AGENT_FILE_INVALID");
  expect(error.message).toMatch(/owner/);
});

test("rejects a hue out of bounds", () => {
  const error = parseError(documented.replace("hue: 24", "hue: 400"));
  expect(error.code).toBe("AGENT_FILE_INVALID");
  expect(error.message).toMatch(/appearance\.hue/);
});

test("creates Minou, the default agent", () => {
  const file = createDefaultAgent({
    provider: "opencode-go",
    model: "deepseek-v4.1-flash",
  });
  expect(file.header).toEqual({
    handle: "minou",
    provider: "opencode-go",
    model: "deepseek-v4.1-flash",
    name: "Minou",
    description: "Assistant généraliste du workspace",
    appearance: agentAppearanceSchema.parse({ hue: 24, pattern: "stripes" }),
  });
  expect(file.body.startsWith("Tu es Minou")).toBe(true);
  expect(parseAgentFile(serializeAgentFile(file))).toEqual(file);
});

test("keeps a mascot and its accessories across partial changes and file reloads", () => {
  const file = parseAgentFile(documented);
  expect(file.header.appearance.style).toBe("classic");
  const look = {
    style: "minimal",
    head: "beanie",
    face: "headset",
    neck: "bandana",
  };
  const card = buildAskInput("fr").parse({
    question: "Choose",
    options: ["A"],
    multiple: false,
    appearance: look,
  });
  file.header.appearance = changedLook(file.header.appearance, card.appearance);
  const saved = parseAgentFile(serializeAgentFile(file));
  expect(changedLook(saved.header.appearance, { hue: 70 })).toMatchObject({
    ...look,
    hue: 70,
    pattern: "stripes",
  });
});
