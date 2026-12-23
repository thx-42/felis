import { MessageProcessor } from "@a2ui/web_core";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import { a2uiMessages, type UiCard, uiProblems } from "@felis/shared";
import { createInstance } from "i18next";
import { expect, test } from "vitest";
import { resources } from "../i18n/resources.ts";
import { carelessCard } from "./careless.ts";
import { exampleCard, exampleIds } from "./examples.ts";

const i18n = createInstance();
await i18n.init({ lng: "fr", resources, fallbackLng: "fr" });

/** Throws when the renderer would refuse the card. */
function draw(card: UiCard) {
  const processor = new MessageProcessor([basicCatalog], async () => undefined);
  const surface = { surfaceId: "example", catalogId: basicCatalog.id };
  processor.processMessages(a2uiMessages(card, surface));
  processor.dispose();
}

test.each(Object.keys(resources))(
  "in %s, every example follows the rules, and the careless one does not",
  (locale) => {
    const t = i18n.getFixedT(locale, "interfaces");
    for (const id of exampleIds) {
      const card = exampleCard(id, t, locale);
      expect(uiProblems(card), id).toEqual([]);
      draw(card);
    }
    draw(carelessCard(t));
    const broken = uiProblems(carelessCard(t)).map(({ rule }) => rule);
    expect(new Set(broken)).toEqual(
      new Set(["primary", "narrow", "few", "real"]),
    );
  },
);
