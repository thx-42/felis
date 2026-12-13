import type { CreateProvider, CreateWorkspace } from "@felis/shared";
import { describe, expect, it } from "vitest";
import { initials } from "../ui/workspace-face.tsx";
import {
  buildProviderBody,
  buildWorkspaceBody,
  detectedTimeZone,
  timeZones,
} from "./form.ts";

describe("buildWorkspaceBody", () => {
  it("keeps a valid workspace body for the API", () => {
    const body: CreateWorkspace = buildWorkspaceBody({
      name: "  Maison ",
      icon: "M",
      locale: "fr",
      timezone: "Europe/Paris",
    });
    expect(body).toEqual({
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "Europe/Paris",
      color: "#7b93ff",
    });
  });

  it("rejects an unknown time zone with a French message", () => {
    expect(() =>
      buildWorkspaceBody({
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Mars/Olympus",
      }),
    ).toThrow(/fuseau horaire/);
  });
});

describe("buildProviderBody", () => {
  it("leaves the provider's name to the server", () => {
    const body: CreateProvider = buildProviderBody({
      preset: "deepseek",
      baseUrl: "https://ignored.example/v1",
      apiKey: " sk-test ",
    });
    expect(body).toEqual({
      preset: "deepseek",
      apiKey: "sk-test",
    });
  });

  it("requires a base URL only for openai-compatible", () => {
    expect(() =>
      buildProviderBody({
        preset: "openai-compatible",
        baseUrl: "",
        apiKey: "sk-test",
      }),
    ).toThrow(/adresse de base/);
    expect(
      buildProviderBody({
        preset: "openai-compatible",
        baseUrl: "https://api.example.fr/v1",
        apiKey: "sk-test",
      }),
    ).toMatchObject({ baseUrl: "https://api.example.fr/v1" });
  });

  it("rejects an empty key", () => {
    expect(() =>
      buildProviderBody({ preset: "opencode-go", baseUrl: "", apiKey: "  " }),
    ).toThrow(/clé API/);
  });
});

describe("face and time zone helpers", () => {
  it("takes at most two initials from the workspace name", () => {
    expect(initials("maison")).toBe("M");
    expect(initials("Atelier du soir")).toBe("AD");
    expect(initials("  ")).toBe("·");
    expect(timeZones()).toContain("UTC");
    expect(timeZones()).toContain(detectedTimeZone());
  });
});
