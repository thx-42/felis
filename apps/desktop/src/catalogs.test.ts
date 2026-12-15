import { catalogDifferences, locales } from "@felis/shared";
import { expect, test } from "vitest";
import { resources } from "./i18n.ts";

test.each(locales.filter((locale) => locale !== "fr"))(
  "the %s catalogs match the French keys and placeholders",
  (locale) => {
    expect(catalogDifferences(resources.fr, resources[locale], locale)).toEqual(
      [],
    );
  },
);
