import { expect, test } from "vitest";
import { cutAtNames } from "./with-faces.tsx";

test("a text is cut at the names it holds, never inside a word", () => {
  expect(cutAtNames("demande à Cookie de lire", ["Cookie"])).toEqual([
    "demande à ",
    "Cookie",
    " de lire",
  ]);
  expect(cutAtNames("les Cookies", ["Cookie"])).toEqual(["les Cookies"]);
  expect(cutAtNames("Minou Chef et Minou", ["Minou", "Minou Chef"])).toEqual([
    "",
    "Minou Chef",
    " et ",
    "Minou",
    "",
  ]);
});
